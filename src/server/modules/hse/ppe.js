// PPE to workers: one entry of Safety makes the issue slip of Stores and a row for
// each piece and worker. The worker confirms with the card or a signature. What the
// work order recovers, and what is lost or damaged, goes to the next bill of the
// subcontractor (ppeRecovery.js).
import { costView, ppeFlag, safetyCode, safetyHeads, workerView } from "../../../shared/hse.js";
import { ackWays, ppeIssueRight, ppeLists, ppeWord } from "../../../shared/hsePpe.js";
import { issueType } from "../../../shared/stores.js";
import { budgetInForce } from "../proc/service.js";
import { listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { issueForSafety, openStores, slipConfirmed } from "../inv/safetyIssue.js";
import { share } from "../inv/posting.js";
import { limitsOf } from "../inv/protocol.js";
import { pageOf } from "../inv/requisitions.js";
import { may, offlineFacts, photosOf, sameVersion, wbsOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { heldBy, itemView, kitStates, ppeItems, soonOf, withoutKit } from "./ppeKits.js";
import { recoverIssue, recoverPiece, recoveryState, termOf } from "./ppeRecovery.js";
import { firmName, hseProjects, hseRecord, hseScope, indiaDay, linkPaper, linkPhotos, oneOf, partyOf } from "./service.js";
export const pieces = "hse_ppe_issues";
const slips = "inv_issue_slips";
// ---------- the page of the issue ----------
const most = 1500;
// The live orders of the subcontractors whose workers are here, with what each says
// about PPE and the work that takes the cost.
const ordersHere = (g) =>
  g.s
    .all(
      `SELECT o.*,(SELECT i.wbs_code FROM ctr_work_order_items i WHERE i.work_order_id=o.id AND i.wbs_code IS NOT NULL AND i.deleted_at IS NULL ORDER BY i.rowid LIMIT 1) first_wbs
       FROM ctr_work_orders o WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY o.reference`,
      g.s.c,
      g.projectId,
    )
    .map((o) => ({
      id: o.id,
      reference: o.reference,
      subcontractorId: o.subcontractor_id,
      term: termOf(o),
      wbsCode: o.first_wbs,
    }));
export function startIssue(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, ppeIssueRight, ppeFlag),
    stores = openStores(g),
    rows = g.s.all(
      "SELECT * FROM hse_workers WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code LIMIT ?",
      g.s.c,
      g.projectId,
      most,
    ),
    kits = kitStates(g, rows);
  return {
    day: g.day,
    stores,
    items: ppeItems(g).map(itemView(g, stores)),
    orders: ordersHere(g),
    firms: [...new Set(rows.map((w) => w.subcontractor_id).filter(Boolean))].map((id) => ({ id, name: firmName(g, id) })),
    works: g.s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code LIMIT 500",
      g.s.c,
      g.projectId,
    ),
    workers: rows.map((w) => ({
      id: w.id,
      code: w.code,
      name: w.name,
      trade: w.trade,
      subcontractorId: w.subcontractor_id,
      ...kits.get(w.id),
    })),
  };
}
// ---------- the issue ----------
function crewOf(g, list) {
  const asked = listOf(list, "Name the workers", 100);
  check(asked.length, 422, "Name the workers");
  const rows = asked.map((x) => {
    const w =
      (valid(x?.workerId) && g.s.find("hse_workers", x.workerId)) ||
      (typeof x?.code === "string" &&
        g.s.one(
          "SELECT * FROM hse_workers WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          g.s.c,
          g.projectId,
          x.code.trim().toUpperCase(),
        ));
    check(w && w.project_id === g.projectId, 422, "This card is not known at this site");
    check(w.state === "ACTIVE", 422, w.code + ": this worker does not work here now");
    return { w, asked: x };
  });
  check(new Set(rows.map((x) => x.w.id)).size === rows.length, 422, "A worker is there twice");
  check(new Set(rows.map((x) => x.w.subcontractor_id)).size === 1, 422, "One slip is for the workers of one firm");
  return rows;
}
// The order that the PPE belongs to. A firm with one live order needs no choice.
function orderFor(g, firmId, id) {
  if (!firmId) {
    check(!id, 422, "Our own workers have no work order");
    return { firm: null, order: null };
  }
  const live = ordersHere(g).filter((o) => o.subcontractorId === firmId),
    one = id ?? (live.length === 1 ? live[0].id : null);
  check(live.length, 422, "This subcontractor has no work order in force");
  check(one && live.some((o) => o.id === one), 422, "Choose the work order");
  return { ...partyOf(g, { workOrderId: one, subcontractorId: firmId }), wbsCode: live.find((o) => o.id === one).wbsCode };
}
// The line of the safety budget for PPE. Without it the slip says so and the cost
// carries the code alone, where the company has it.
function costOf(g) {
  const resource = safetyHeads["HSE-PPE"],
    line = budgetInForce(g).lines.find((l) => l.cost_code === safetyCode && l.resource === resource),
    known = g.s.one("SELECT 1 FROM fin_cost_codes WHERE company_id=? AND code=? AND deleted_at IS NULL", g.s.c, safetyCode);
  return {
    resource,
    budgetLineId: line?.id ?? null,
    costCode: line || known ? safetyCode : null,
    wbsCode: line?.wbs_code ?? null,
  };
}
export function issuePpe(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, ppeIssueRight, ppeFlag),
    late = offlineFacts(g, b.offline),
    at = late.entered_offline ? late.made_at : instant(deps),
    day = indiaDay(at),
    crew = crewOf(g, b.workers),
    { firm, order, wbsCode: orderWbs } = orderFor(g, crew[0].w.subcontractor_id, b.workOrderId ?? null),
    kinds = new Map(ppeItems(g).map((x) => [x.id, x])),
    signed = photosOf(g, b.photoIds),
    held = heldBy(g, crew.map((x) => x.w.id)),
    cost = costOf(g),
    wbs = wbsOf(g, b.wbsCode) ?? orderWbs ?? cost.wbsCode;
  check(wbs, 422, "Choose the work");
  const rows = crew.flatMap(({ w, asked }) => {
    const list = listOf(asked.items, "Choose the equipment", 20),
      how = asked.ack ? oneOf(asked.ack, ackWays, "The worker confirms by card or signature") : null,
      file = how === "SIGN" ? signed[asked.signature] : null;
    check(list.length, 422, w.code + ": choose the equipment");
    check(how !== "SIGN" || file, 422, w.code + ": the worker signs first");
    const own = list.map((x) => {
      const item = kinds.get(x?.ppeItemId),
        old = item && held.get(w.id).get(item.ppe),
        reason = textOf(x?.reason, "The reason is too long", { most: 300 });
      check(item, 422, "Choose the equipment");
      // Before its day a second piece needs a reason; without a day too.
      check(
        !old || (old.due_on && old.due_on <= day) || reason,
        422,
        `${w.code}: ${item.ppe} is not due yet. Give a reason`,
      );
      return { w, item, old, reason, how, file };
    });
    check(new Set(own.map((x) => x.item.ppe)).size === own.length, 422, w.code + ": the same equipment is there twice");
    return own;
  });
  return atomic(deps.db, () => {
    const lines = [...Map.groupBy(rows, (x) => x.item.item_id).entries()].map(([itemId, list]) => ({
        item: g.s.find("mdm_items", itemId),
        milli: list.length * 1000,
        list,
      })),
      slip = issueForSafety(
        g,
        {
          storeId: b.storeId,
          lines,
          firm,
          order,
          wbsCode: wbs,
          at,
          cost,
          receiver: crew.length === 1 ? (crew[0].w.name ?? crew[0].w.code) : crew.length + " workers",
          note: textOf(b.note, "The text is too long", { most: 300 }),
        },
        key,
      ),
      term = order && termOf(g.s.find("ctr_work_orders", order.id));
    // The term of the order is the agreement of the managers to give material free.
    check(
      !order || term || slip.amount_paise < limitsOf(g.s, g.projectId, issueType).PM,
      422,
      "The work order says nothing about PPE. For this value the order needs the term first",
    );
    for (const { item, list } of lines) {
      const line = g.s.one("SELECT * FROM inv_issues WHERE slip_id=? AND item_id=? AND deleted_at IS NULL", slip.id, item.id);
      list.forEach((x, i) => {
        // The last piece takes what is left, so that the pieces make the line.
        const value = share(line.value_paise, i + 1, list.length) - share(line.value_paise, i, list.length);
        if (x.old)
          g.s.save(
            pieces,
            { state: "RETURNED", closed_on: day, close_reason: "Replaced on " + slip.reference },
            g.s.find(pieces, x.old.id),
          );
        const id = g.s.save(pieces, {
          project_id: g.projectId,
          worker_id: x.w.id,
          ppe_item_id: x.item.id,
          ppe: x.item.ppe,
          slip_id: slip.id,
          issue_line_id: line.id,
          subcontractor_id: firm?.id ?? null,
          work_order_id: order?.id ?? null,
          term,
          day,
          due_on: x.item.replace_days ? offset(day, x.item.replace_days) : null,
          value_paise: value,
          early_reason: x.reason,
          ...(x.how && { acknowledged_at: at, acknowledged_how: x.how, signature_file_id: x.file }),
          ...late,
        });
        if (x.file && x === rows.find((y) => y.file === x.file)) linkPaper(g, pieces, id, x.file, "SIGNATURE");
      });
      if (order) recoverIssue(g, { order, line, slip, term });
    }
    if (rows.every((x) => x.how)) slipConfirmed(g, slip, slip.receiver_name);
    return slipPage(g, slip.id);
  });
}
// ---------- one slip ----------
function slipPage(g, id) {
  const slip = g.s.find(slips, id),
    rows = g.s.all(
      `SELECT x.*,w.code,w.name,w.trade,p.size,i.name item FROM hse_ppe_issues x JOIN hse_workers w ON w.id=x.worker_id JOIN hse_ppe_items p ON p.id=x.ppe_item_id
         JOIN mdm_items i ON i.id=p.item_id WHERE x.company_id=? AND x.slip_id=? AND x.deleted_at IS NULL ORDER BY w.code,x.ppe`,
      g.s.c,
      id,
    ),
    order = slip.work_order_id && g.s.find("ctr_work_orders", slip.work_order_id);
  return {
    id,
    projectId: slip.project_id,
    reference: slip.reference,
    day: slip.day,
    store: g.s.find("inv_stores", slip.store_id).name,
    party: firmName(g, order?.subcontractor_id),
    workOrder: order?.reference ?? null,
    term: rows[0]?.term ?? null,
    count: rows.length,
    amountPaise: may(g, costView) ? slip.amount_paise : null,
    notInBudget: !g.s.one("SELECT 1 FROM inv_issues WHERE slip_id=? AND budget_line_id IS NOT NULL", id),
    confirmed: rows.every((x) => x.acknowledged_at),
    workers: [...Map.groupBy(rows, (x) => x.worker_id).values()].map((list) => ({
      id: list[0].worker_id,
      code: list[0].code,
      name: list[0].name,
      trade: list[0].trade,
      confirmedAt: list[0].acknowledged_at,
      how: list[0].acknowledged_how,
      items: list.map((x) => ({ id: x.id, ppe: x.ppe, item: x.item, size: x.size, dueOn: x.due_on, reason: x.early_reason })),
    })),
    can: { issue: may(g, ppeIssueRight) },
  };
}
const slipOf = (deps, r, right) => {
  const { row, ...g } = hseRecord(deps, r.actor, slips, r.params?.id, right, ppeFlag);
  check(row.purpose === "PPE", 404, "Record not found");
  return { g, slip: row };
};
export const getSlip = (deps, r) => {
  const { g, slip } = slipOf(deps, r, workerView);
  return slipPage(g, slip.id);
};
// A worker who was not there confirms later.
export function confirmPpe(deps, r) {
  const { g, slip } = slipOf(deps, r, ppeIssueRight),
    b = r.body ?? {},
    late = offlineFacts(g, b.offline),
    how = oneOf(b.how, ackWays, "The worker confirms by card or signature"),
    [file] = photosOf(g, b.photoIds),
    rows = g.s.all(
      `SELECT x.* FROM hse_ppe_issues x JOIN hse_workers w ON w.id=x.worker_id WHERE x.company_id=? AND x.slip_id=? AND (w.id=? OR w.code=?) AND x.deleted_at IS NULL`,
      g.s.c,
      slip.id,
      String(b.workerId ?? ""),
      String(b.code ?? "").trim().toUpperCase(),
    );
  check(rows.length, 422, "This worker is not on the slip");
  check(how !== "SIGN" || file, 422, "The worker signs first");
  return atomic(deps.db, () => {
    const open = rows.filter((x) => !x.acknowledged_at);
    for (const x of open)
      g.s.save(
        pieces,
        {
          acknowledged_at: late.entered_offline ? late.made_at : instant(deps),
          acknowledged_how: how,
          signature_file_id: how === "SIGN" ? file : null,
        },
        x,
      );
    if (open.length && how === "SIGN") linkPaper(g, pieces, open[0].id, file, "SIGNATURE");
    if (!g.s.one("SELECT 1 FROM hse_ppe_issues WHERE slip_id=? AND acknowledged_at IS NULL AND deleted_at IS NULL", slip.id))
      slipConfirmed(g, g.s.find(slips, slip.id), slip.receiver_name);
    return slipPage(g, slip.id);
  });
}
// ---------- it comes back, or it does not ----------
export function closePiece(deps, r) {
  const { row, ...g } = hseRecord(deps, r.actor, pieces, r.params?.id, ppeIssueRight, ppeFlag),
    b = r.body ?? {},
    state = oneOf(b.state, { RETURNED: 1, DAMAGED: 1, LOST: 1 }, "Choose what happened"),
    photos = photosOf(g, b.photoIds),
    reason = textOf(b.reason, "Give a reason", { needed: state !== "RETURNED", most: 300 });
  sameVersion(row, b, () => pieceView(g)(rowOf(g, row.id)));
  check(row.state === "GIVEN", 409, "This piece is closed already");
  check(state === "RETURNED" || photos.length, 422, "Add a photo");
  return atomic(deps.db, () => {
    g.s.save(
      pieces,
      { state, closed_on: g.day, close_reason: reason, photo_ids_json: JSON.stringify(photos) },
      row,
    );
    linkPhotos(g, pieces, row.id, photos);
    if (state !== "RETURNED") recoverPiece(g, g.s.find(pieces, row.id));
    return pieceView(g)(rowOf(g, row.id));
  });
}
// ---------- the register ----------
const register = `SELECT x.*,w.code,w.name worker,w.trade,p.size,i.name item,h.reference slip,o.reference order_ref,c.name party,r.id recovery_id,r.kind recovery_kind
  FROM hse_ppe_issues x JOIN hse_workers w ON w.id=x.worker_id JOIN hse_ppe_items p ON p.id=x.ppe_item_id JOIN mdm_items i ON i.id=p.item_id
    JOIN inv_issue_slips h ON h.id=x.slip_id LEFT JOIN ctr_work_orders o ON o.id=x.work_order_id
    LEFT JOIN ctr_subcontractors f ON f.id=x.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
    LEFT JOIN hse_ppe_recoveries r ON r.deleted_at IS NULL AND (r.ppe_issue_id=x.id OR (r.kind='ISSUED' AND r.issue_line_id=x.issue_line_id))
  WHERE x.company_id=? AND x.deleted_at IS NULL`;
const rowOf = (g, id) => g.s.one(register + " AND x.id=?", g.s.c, id);
const pieceView = (g) => (x) => ({
  id: x.id,
  version: x.version,
  projectId: x.project_id,
  code: x.code,
  worker: x.worker,
  trade: x.trade,
  party: x.party,
  ppe: x.ppe,
  item: x.item,
  size: x.size,
  slip: x.slip,
  slipId: x.slip_id,
  day: x.day,
  dueOn: x.due_on,
  state: x.state,
  word: ppeWord({ state: x.state, dueOn: x.due_on }, g.day, soonOf(g)),
  closedOn: x.closed_on,
  reason: x.close_reason ?? x.early_reason,
  confirmed: !!x.acknowledged_at,
  workOrder: x.order_ref,
  term: x.term,
  recovery: x.recovery_id ? recoveryState(g, x.recovery_id) : null,
  valuePaise: may({ ...g, projectId: x.project_id }, costView) ? x.value_paise : null,
  canClose: x.state === "GIVEN" && may({ ...g, projectId: x.project_id }, ppeIssueRight),
});
const lists = {
  all: "1",
  due: "state='GIVEN' AND due_on BETWEEN ? AND ?",
  overdue: "state='GIVEN' AND due_on<?",
  closed: "state IN ('LOST','DAMAGED')",
  recovery: "recovery_id IS NOT NULL",
};
export function ppeRegister(deps, { actor, query: q = {} }) {
  const projects = hseProjects(deps, actor, q.projectId, workerView, ppeFlag),
    first = hseScope(deps, actor, projects[0].code, workerView, ppeFlag),
    g = { ...first, projectId: null },
    list = q.list || "all",
    text = String(q.q ?? "").trim().slice(0, 80),
    party = q.subcontractorId === "OWN" || valid(q.subcontractorId) ? q.subcontractorId : "",
    { size, skip } = pageOf({ page: q.page, size: q.size }),
    soon = soonOf(g),
    asked = { all: [], due: [g.day, soon], overdue: [g.day], closed: [], recovery: [] };
  check(Object.hasOwn(ppeLists, list), 422, "Choose a list");
  const codes = JSON.stringify(projects.map((p) => p.code)),
    from = `FROM (${register} AND x.project_id IN (SELECT value FROM json_each(?)) AND (?='' OR coalesce(x.subcontractor_id,'OWN')=?)
      AND (?='' OR instr(upper(w.code||' '||coalesce(w.name,'')||' '||x.ppe||' '||h.reference),upper(?))>0))`,
    args = [g.s.c, codes, party, party, text, text],
    count = (key) => g.s.one(`SELECT count(*) n ${from} WHERE ${lists[key]}`, ...args, ...asked[key]).n,
    counts = Object.fromEntries(Object.keys(lists).map((key) => [key, count(key)])),
    rows = g.s.all(
      `SELECT * ${from} WHERE ${lists[list]} ORDER BY ${list === "all" ? "day DESC,slip DESC,code,ppe" : "coalesce(due_on,day),code,ppe"} LIMIT ? OFFSET ?`,
      ...args,
      ...asked[list],
      size,
      skip,
    );
  return {
    day: g.day,
    list,
    counts,
    total: counts[list],
    size,
    rows: rows.map(pieceView(g)),
    parties: g.s.all(
      `SELECT DISTINCT f.id,c.name FROM hse_ppe_issues x JOIN ctr_subcontractors f ON f.id=x.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE x.company_id=? AND x.project_id IN (SELECT value FROM json_each(?)) AND x.deleted_at IS NULL ORDER BY c.name`,
      g.s.c,
      codes,
    ),
    projects: projects.map((p) => projectFigures({ ...g, projectId: p.code }, p)),
  };
}
// The month by party and item, what is due, and who works here today without the kit.
export function projectFigures(g, p) {
  const month = g.s.all(
      `SELECT x.subcontractor_id,c.name party,x.ppe,count(*) n,sum(x.value_paise) paise FROM hse_ppe_issues x
         LEFT JOIN ctr_subcontractors f ON f.id=x.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE x.company_id=? AND x.project_id=? AND substr(x.day,1,7)=? AND x.deleted_at IS NULL GROUP BY x.subcontractor_id,x.ppe ORDER BY c.name,x.ppe`,
      g.s.c,
      g.projectId,
      g.day.slice(0, 7),
    ),
    money = may(g, costView),
    due = g.s.one(
      "SELECT coalesce(sum(due_on>=?),0) due,coalesce(sum(due_on<?),0) overdue FROM hse_ppe_issues WHERE company_id=? AND project_id=? AND state='GIVEN' AND due_on<=? AND deleted_at IS NULL",
      g.day,
      g.day,
      g.s.c,
      g.projectId,
      soonOf(g),
    ),
    short = withoutKit(g);
  return {
    code: p.code,
    name: p.name,
    issued: month.reduce((n, x) => n + x.n, 0),
    amountPaise: money ? month.reduce((n, x) => n + x.paise, 0) : null,
    month: month.map((x) => ({ party: x.party, ppe: x.ppe, count: x.n, amountPaise: money ? x.paise : null })),
    ...due,
    withoutKit: { count: short.length, rows: short.slice(0, 50).map((w) => ({ code: w.code, trade: w.trade, party: firmName(g, w.subcontractor_id), missing: w.missing })) },
    can: { issue: may(g, ppeIssueRight) },
  };
}
export const routes = [
  ["get", "/hse/ppe-issues/start", ppeIssueRight, startIssue],
  ["post", "/hse/ppe-issues", ppeIssueRight, issuePpe, 201],
  ["get", "/hse/ppe-issues/:id", workerView, getSlip],
  ["post", "/hse/ppe-issues/:id/confirm", ppeIssueRight, confirmPpe],
  ["get", "/hse/ppe-register", workerView, ppeRegister],
  ["post", "/hse/ppe-register/:id/close", ppeIssueRight, closePiece],
];
