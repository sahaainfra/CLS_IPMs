import {maySeeMaterial} from "./materialAccess.js";
import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  damagedBin,
  issueFlag as flag,
  returnConditions,
  returnCreate,
  returnEntity,
  returnPhotos,
  returnsPath,
  returnType,
  storesHome,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { cardLink, cardScope } from "../proc/cards.js";
import { atomic, instant, store, today } from "../updates/store.js";
import {
  confirmReceipt,
  mayKeep,
  person,
  resendCode,
  sendCode,
} from "./acknowledge.js";
import { costMoves } from "./costMoves.js";
import {
  issueScope,
  oneReturn,
  openToReturn,
  photosOf,
  receiverOf,
  returnLines,
  returnScope,
} from "./issueRead.js";
import { attachPhotos } from "./issues.js";
import { post, share } from "./posting.js";
import { nextNumber, quantity } from "./service.js";
import { giveBackUses } from "./uses.js";
// Material that comes back to the store. It comes back at the rate it went out,
// after a Storekeeper who did not write the note has seen it.
const whole = (n) => Number.isSafeInteger(n) && n > 0;
// The value of a part of a line. The last part takes what is left of it, so
// that no paise stay behind.
const worthOf = (line, before, milli) =>
  share(line.value_paise, before + milli, line.quantity_milli) -
  share(line.value_paise, before, line.quantity_milli);
function readLines(g, b) {
  const { s } = g,
    asked = Array.isArray(b.lines) ? b.lines : [b];
  check(asked.length && asked.length <= 50, 422, "Add a line");
  check(
    new Set(asked.map((l) => l?.issueLineId)).size === asked.length,
    422,
    "A line is there twice",
  );
  const rows = asked.map((l) => {
    const line = s.find("inv_issues", String(l?.issueLineId ?? "")),
      milli = l?.quantityMilli ?? l?.qty;
    check(line?.slip_id, 422, "Choose a line of an issue");
    check(whole(milli), 422, "Enter a quantity");
    check(
      Object.hasOwn(returnConditions, l.condition),
      422,
      "Choose the condition",
    );
    const item = s.find("mdm_items", line.item_id),
      open = openToReturn(s, line);
    check(
      milli <= open,
      422,
      `${item.name}: only ${quantity(open)} ${line.unit} can come back`,
    );
    return { line, item, milli, condition: l.condition };
  });
  check(
    new Set(rows.map((r) => r.line.slip_id)).size === 1 &&
      new Set(rows.map((r) => r.line.inv_store_id)).size === 1,
    422,
    "One note holds lines of one issue and one store",
  );
  return rows;
}
export function createReturn(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  const first = store(deps, actor).find(
    "inv_issues",
    String((Array.isArray(b?.lines) ? b.lines[0] : b)?.issueLineId ?? ""),
  );
  check(first?.slip_id, 422, "Choose a line of an issue");
  const { g, slip } = issueScope(deps, actor, first.slip_id, returnCreate),
    { s } = g,
    linked=s.one("SELECT f.partner_id,k.receiver_name FROM ctr_material_links k JOIN ctr_work_orders o ON o.id=k.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id WHERE k.company_id=? AND k.slip_id=? AND k.deleted_at IS NULL AND k.acknowledged_at IS NOT NULL",s.c,slip.id),
    subcon = slip.kind === "SUBCON" || !!linked;
  check(slip.state === "POSTED", 409, "The material is not handed over yet");
  check(
    !subcon || mayKeep(g),
    403,
    "The Storekeeper receives what a subcontractor gives back",
  );
  const reason = String(b.reason ?? "").trim();
  check(
    reason.length >= 3 && reason.length <= 300,
    422,
    "Say why it comes back",
  );
  const back = subcon
    ? person(b.returnedBy ?? { name: linked?.receiver_name||slip.receiver_name })
    : null;
  const rows = readLines(g, b);
  return atomic(deps.db, () => {
    const worth = rows.map((r) =>
        worthOf(
          r.line,
          r.line.quantity_milli - openToReturn(s, r.line),
          r.milli,
        ),
      ),
      total = worth.reduce((n, x) => n + x, 0),
      id = s.save("inv_returns", {
        project_id: g.projectId,
        reference: nextNumber(g, "MRT", key),
        store_id: rows[0].line.inv_store_id,
        slip_id: slip.id,
        subcontractor_id: linked?.partner_id||slip.subcontractor_id,
        receiver_name: back?.name ?? null,
        day: today(deps),
        reason,
        amount_paise: total,
        damaged_paise: worth.reduce(
          (n, x, i) => n + (rows[i].condition === "GOOD" ? 0 : x),
          0,
        ),
        state: "SUBMITTED",
      });
    rows.forEach((r, position) =>
      s.save("inv_return_lines", {
        project_id: g.projectId,
        return_id: id,
        position,
        issue_line_id: r.line.id,
        item_id: r.item.id,
        unit: r.line.unit,
        quantity_milli: r.milli,
        condition: r.condition,
        rate_paise: r.line.rate_paise,
        value_paise: worth[position],
      }),
    );
    attachPhotos(g, returnEntity, id, returnPhotos, b.photos, key);
    check(
      !subcon ||
        photosOf(g, id, returnEntity).some((p) => p.purpose === "RETURNED"),
      422,
      "Add a photo of what came back",
    );
    workflow(deps).submit(
      actor,
      {
        docType: returnType,
        docId: id,
        docNo: s.find("inv_returns", id).reference,
        projectId: g.projectId,
        amount: total,
      },
      key + ":submit",
    );
    // The code goes out now: the person stands at the store.
    if (back?.mobile) sendCode(g, "inv_returns", id, back.mobile);
    return oneReturn(deps, actor, id);
  });
}
// The bin for what may not go out again, or for scrap. Every store gets its own
// at the first need.
export function binOf(g, storeId, code = damagedBin, name = "Damaged") {
  const { s } = g,
    old = s.one(
      "SELECT id FROM inv_bins WHERE company_id=? AND store_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      storeId,
      code,
    );
  return (
    old?.id ??
    s.save("inv_bins", {
      project_id: g.projectId,
      store_id: storeId,
      code,
      name,
    })
  );
}
function postReturn(g, id) {
  const { s, deps, actor } = g,
    row = s.find("inv_returns", id),
    slip = s.find("inv_issue_slips", row.slip_id),
    day = today(deps),
    moves = [],
    sent = [];
  for (const l of returnLines(s, id)) {
    const line = s.find("inv_issues", l.issue_line_id),
      item = s.find("mdm_items", l.item_id),
      good = l.condition === "GOOD",
      valuePaise = worthOf(line, line.returned_milli, l.quantity_milli);
    check(
      line.returned_milli + l.quantity_milli <= line.quantity_milli,
      422,
      item.name + ": more would come back than was issued",
    );
    post(g, {
      docType: returnType,
      docId: id,
      docNo: row.reference,
      movedOn: day,
      lines: [
        {
          lineId: l.id,
          storeId: line.inv_store_id,
          itemId: l.item_id,
          inMilli: l.quantity_milli,
          damaged: !good,
          valuePaise,
          wbsCode: line.wbs_code,
          budgetLineId: line.budget_line_id,
          costCode: line.cost_code,
        },
      ],
    });
    const uses = giveBackUses(g, line.id, l.quantity_milli, good);
    s.save(
      "inv_return_lines",
      {
        value_paise: valuePaise,
        bin_id: good ? null : binOf(g, line.inv_store_id),
      },
      l,
    );
    s.save(
      "inv_issues",
      { returned_milli: line.returned_milli + l.quantity_milli },
      line,
    );
    moves.push(
      ...costMoves(
        s,
        { ...line, id: l.id, resource: item.name },
        uses,
        l.quantity_milli,
        valuePaise,
        true,
      ),
    );
    sent.push({
      id: l.id,
      issueLineId: line.id,
      itemId: l.item_id,
      wbsCode: line.wbs_code,
      budgetLineId: line.budget_line_id,
      costCode: line.cost_code,
      unit: l.unit,
      quantityMilli: l.quantity_milli,
      amountPaise: valuePaise,
      condition: l.condition,
      recoveryPaise: line.recovery_paise,
    });
  }
  const total = sent.reduce((n, l) => n + l.amountPaise, 0);
  s.save(
    "inv_returns",
    {
      state: "POSTED",
      posted_on: day,
      posted_at: instant(deps),
      amount_paise: total,
    },
    s.find("inv_returns", id),
  );
  const event = emit(deps, actor, "inv.return.posted", {
    projectId: g.projectId,
    docNo: row.reference,
    docId: id,
    issueNo: slip.reference,
    kind: slip.kind,
    plantId: slip.plant_id,
    machineId: slip.machine_id,
    amountPaise: total,
    lines: sent,
    moves,
    ...(row.subcontractor_id && {
      subcontractorId: row.subcontractor_id,
      workOrderId: slip.work_order_id||s.one("SELECT work_order_id FROM ctr_material_links WHERE company_id=? AND slip_id=? AND acknowledged_at IS NOT NULL AND deleted_at IS NULL",s.c,slip.id)?.work_order_id,
      issueLineIds: sent.map((l) => l.issueLineId),
      documentIds: photosOf(g, id, returnEntity).map((p) => p.id),
    }),
  });
  if (total)
    queuePosting(deps, actor, {
      eventId: event,
      module: "inv",
      eventName: "inv.return.posted",
      docType: returnType,
      docId: id,
      docNo: row.reference,
      projectId: g.projectId,
      amountPaise: total,
      postingDate: day,
    });
}
// ---------- who gave it back ----------
export function acknowledgeReturn(deps, actor, id, b, key) {
  const { g, row } = returnScope(deps, actor, id);
  check(row.subcontractor_id, 409, "This return needs no signature");
  check(
    !["REJECTED", "WITHDRAWN"].includes(row.state),
    409,
    "This return is closed",
  );
  return atomic(deps.db, () => {
    const said = confirmReceipt(g, "inv_returns", row, b, (fileId) =>
      attachPhotos(
        g,
        returnEntity,
        row.id,
        returnPhotos,
        [{ fileId, purpose: "SIGNED_SLIP" }],
        key,
      ),
    );
    return { ...said, return: oneReturn(deps, actor, row.id) };
  });
}
export function newReturnCode(deps, actor, id, b) {
  const { g, row } = returnScope(deps, actor, id);
  resendCode(g, "inv_returns", row, b);
  return oneReturn(deps, actor, row.id);
}
export const returnFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    row = valid(id) && s.find("inv_returns", id);
  if (!row) return null;
  const { project_id: projectId } = row;
  return {
    projectId,
    canView: can(actor, storesHome, { projectId }) || maySeeMaterial(deps,actor,projectId,{returnId:id}),
    canAttach: can(actor, returnCreate, { projectId }),
  };
};
// ---------- the check ----------
export const returnResolver = (deps) => ({
  chain: returnType,
  submitContext: (actor, projectId, docId) => ({
    damagedPaise: store(deps, actor).find("inv_returns", docId).damaged_paise,
  }),
  card(d) {
    const { s } = cardScope(deps, d),
      row = s.find("inv_returns", d.doc_id);
    return {
      vendor: receiverOf(s, s.find("inv_issue_slips", row.slip_id)).name,
      amountPaise: row.amount_paise,
      note: row.reason,
      link: cardLink(returnsPath, d),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_returns", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    (can(a, storesHome, { projectId }) || maySeeMaterial(deps,a,projectId,{returnId:id})),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      row = s.find("inv_returns", d.doc_id);
    return {
      return: [
        row.reference,
        returnLines(s, row.id).map((l) => [
          l.issue_line_id,
          l.quantity_milli,
          l.condition,
        ]),
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      row = s.find("inv_returns", d.doc_id);
    if (row.state === "POSTED") return;
    if (d.status === "APPROVED")
      postReturn({ deps, actor, s, projectId: row.project_id }, row.id);
    else if (row.state !== d.status)
      s.save("inv_returns", { state: d.status }, row);
  },
});
