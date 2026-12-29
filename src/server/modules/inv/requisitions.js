import { can } from "../../platform/authz/index.js";
import { cash } from "../../../shared/rupees.js";
import { emit, on } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  gateWords,
  indentsPath,
  ordersPath,
} from "../../../shared/procurement.js";
import {
  issueCreate,
  issueFlag,
  reqAllocate,
  reqChips,
  reqCreate,
  reqFlag as flag,
  requisitionsPath,
  reqStates,
  reqType,
  reserveDays,
  storesHome,
  transfersPath,
} from "../../../shared/stores.js";
import { gate } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { approvedMaterials } from "../plan/material.js";
import { cardLink, cardScope } from "../proc/cards.js";
import { createIndent } from "../proc/indents.js";
import { budgetInForce } from "../proc/service.js";
import { atomic, offset, store, today } from "../updates/store.js";
import { limitsOf, mustBeDecided } from "./protocol.js";
import { coverOf } from "./cover.js";
import { placeOf } from "./grns.js";
import { averageRate, stockOf, unitOf, valueOf } from "./posting.js";
import { chooseProject, invScope, nextNumber, quantity } from "./service.js";
import { storesOf } from "./stores.js";
import { stoppedStock } from "./uses.js";
// What a site asks the store for. The budget and the plan of the month decide
// who has to agree; then the Storekeeper keeps free stock aside for the work.
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const whole = (n) => Number.isSafeInteger(n) && n > 0;
export const reqLines = (s, id) =>
  s.all(
    "SELECT * FROM inv_requisition_lines WHERE company_id=? AND requisition_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
const reservationOf = (s, lineId) =>
  s.one(
    "SELECT * FROM inv_reservations WHERE company_id=? AND requisition_line_id=? AND deleted_at IS NULL",
    s.c,
    lineId,
  );
// Stock that is kept aside in a store, for any requisition but one.
export const reservedStock = (s, storeId, itemId, exceptLine = "") =>
  s.one(
    "SELECT coalesce(sum(quantity_milli),0) AS n FROM inv_reservations WHERE company_id=? AND store_id=? AND item_id=? AND requisition_line_id<>? AND deleted_at IS NULL",
    s.c,
    storeId,
    itemId,
    exceptLine,
  ).n;
export function freeStock(s, storeId, itemId, day, exceptLine = "") {
  const stockMilli = stockOf(s, storeId, itemId)?.quantity_milli ?? 0,
    held = stoppedStock(s, storeId, itemId, day),
    reservedMilli = reservedStock(s, storeId, itemId, exceptLine);
  return {
    stockMilli,
    heldMilli: held.milli,
    heldWords: held.words,
    reservedMilli,
    freeMilli: Math.max(0, stockMilli - held.milli - reservedMilli),
  };
}
// The budget's answer to keeping a quantity aside for a piece of work. `before`
// is what earlier lines of the same requisition take from the same line.
export function askWork(g, { wbsCode, item, milli, unit }, stage, before = 0) {
  const place = placeOf(g, item, wbsCode),
    answer = gate(
      g,
      {
        stage,
        wbsCode,
        item: place.resource,
        quantityMilli: milli + before,
        unit,
      },
      false,
      false,
    ),
    blocked = answer.blocked || !answer.found;
  return {
    place,
    answer,
    blocked,
    result: blocked
      ? "Blocked"
      : answer.budgetUnit
        ? "Warning"
        : answer.decision,
    words: gateWords(answer, { item: item.name, unit }, { milli: before }),
  };
}
const monthName = (month) =>
  new Date(month + "-01T00:00Z").toLocaleDateString("en-IN", {
    month: "long",
    timeZone: "UTC",
  });
// Whether the approved material plan of the month has this quantity, after what
// earlier requisitions of the month asked for.
export function inPlan(
  g,
  { item, wbsCode, resource, unit, milli, needBy, rowid = null },
) {
  const month = needBy.slice(0, 7),
    name = monthName(month),
    plan = approvedMaterials(g, month);
  if (!plan)
    return { inPlan: false, planWords: `No approved plan for ${name}` };
  const lines = plan.lines.filter(
    (l) =>
      l.wbsCode === wbsCode &&
      [resource, item.name].some(
        (n) => n.toLowerCase() === l.item.toLowerCase(),
      ),
  );
  if (!lines.length)
    return { inPlan: false, planWords: `Not in the ${name} plan` };
  const planned = sum(lines, "quantityMilli"),
    before = g.s.one(
      `SELECT coalesce(sum(CASE WHEN r.state='CLOSED' THEN l.issued_milli ELSE l.quantity_milli END),0) AS n FROM inv_requisition_lines l
       JOIN inv_requisitions r ON r.id=l.requisition_id WHERE l.company_id=? AND l.project_id=? AND l.wbs_code=? AND l.item_id=? AND substr(r.need_by,1,7)=?
       AND r.state NOT IN ('REJECTED','WITHDRAWN','CANCELLED') AND r.deleted_at IS NULL AND l.deleted_at IS NULL AND (? IS NULL OR l.rowid<?)`,
      g.s.c,
      g.projectId,
      wbsCode,
      item.id,
      month,
      rowid,
      rowid,
    ).n;
  return lines[0].unit === unit && before + milli > planned
    ? {
        inPlan: false,
        planWords: `More than the ${name} plan: ${quantity(planned)} ${unit} planned, ${quantity(before + milli)} ${unit} asked`,
      }
    : { inPlan: true, planWords: `In the ${name} plan` };
}
const rowidOf = (s, id) =>
  s.one("SELECT rowid AS n FROM inv_requisition_lines WHERE id=?", id).n;
// Every line of a requisition with the budget's and the plan's answer to what
// is not kept aside yet. Lines share what the budget has left, in their order.
function assess(g, req, lines = reqLines(g.s, req.id)) {
  const taken = new Map();
  return lines.map((l) => {
    const item = g.s.find("mdm_items", l.item_id),
      key = l.wbs_code + "|" + l.item_id,
      milli = Math.max(0, l.quantity_milli - l.allocated_milli),
      before = taken.get(key) ?? 0;
    taken.set(key, before + milli);
    const asked = askWork(
        g,
        { wbsCode: l.wbs_code, item, milli: milli || 1, unit: l.unit },
        "ALLOC",
        before,
      ),
      { now } = asked.place,
      // Where the budget counts in another unit its rate does not fit either.
      rate =
        now?.unit === l.unit
          ? now.rate_paise
          : now
            ? storeRate(g, req.store_id, item.id)
            : 0;
    return {
      ...l,
      ...asked,
      item,
      restMilli: milli,
      amountPaise: valueOf(l.quantity_milli, rate),
      ...inPlan(g, {
        item,
        wbsCode: l.wbs_code,
        resource: asked.place.resource,
        unit: l.unit,
        milli: l.quantity_milli,
        needBy: req.need_by,
        rowid: rowidOf(g.s, l.id),
      }),
    };
  });
}
function storeRate(g, storeId, itemId) {
  const own = stockOf(g.s, storeId, itemId);
  return own ? averageRate(own.value_paise, own.quantity_milli) : 0;
}
// Keeps the answers with the lines, so that a list and a card need not ask.
function keep(g, req, rows) {
  for (const l of rows) {
    const next = {
      budget_line_id: l.place.budget_line_id,
      cost_code: l.place.cost_code,
      gate_result: l.result,
      gate_words: l.words,
    };
    if (Object.entries(next).some(([k, v]) => l[k] !== v))
      g.s.save(
        "inv_requisition_lines",
        next,
        g.s.find("inv_requisition_lines", l.id),
      );
  }
  const amount_paise = sum(rows, "amountPaise");
  if (amount_paise !== req.amount_paise)
    g.s.save(
      "inv_requisitions",
      { amount_paise },
      g.s.find("inv_requisitions", req.id),
    );
  return amount_paise;
}
function change(s, id, fields) {
  s.save("inv_requisitions", fields, s.find("inv_requisitions", id));
  tellDesk(s, id, fields.state);
}
// A requisition that came from a work item says every step to the desk.
function tellDesk(s, id, step) {
  const req = s.find("inv_requisitions", id);
  if (req.source_work_item_id)
    emit(s.deps, { companyId: s.c, userId: s.me }, "inv.requisition.moved", {
      projectId: req.project_id,
      docId: req.id,
      docNo: req.reference,
      workItemId: req.source_work_item_id,
      step,
    });
}
// "₹5 lakh", or the whole amount when it is not a round one.
const short = (paise) =>
  paise % 10000000 ? cash(paise) : "₹" + paise / 10000000 + " lakh";
const mostOf = (g) => limitsOf(g.s, g.projectId, reqType).PM;
const exceptional = (g, rows, amount) =>
  amount >= mostOf(g) || rows.some((l) => !l.inPlan || l.result !== "Allowed");
// The next step of a requisition that is not decided: it waits for the budget,
// goes to its approvers, or is free to allocate.
function settle(deps, req, key) {
  const s = store(deps, { companyId: req.company_id, userId: req.raised_by }),
    actor = s.person(req.raised_by);
  if (!actor) return;
  const g = { deps, actor, s: store(deps, actor), projectId: req.project_id },
    rows = assess(g, req),
    amount = keep(g, req, rows);
  if (rows.some((l) => l.blocked)) {
    if (req.state !== "BLOCKED") change(g.s, req.id, { state: "BLOCKED" });
    return;
  }
  const waits = exceptional(g, rows, amount);
  change(g.s, req.id, { state: waits ? "SUBMITTED" : "APPROVED" });
  if (waits)
    workflow(deps).submit(
      actor,
      {
        docType: reqType,
        docId: req.id,
        docNo: req.reference,
        projectId: req.project_id,
        amount,
      },
      key,
    );
}
// ---------- making ----------
// Any work of the project. The budget says whether it has the material there.
const checkWork = (g, wbsCode) =>
  check(
    valid(wbsCode) &&
      g.s.one(
        "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        wbsCode,
      ),
    422,
    "Choose a WBS code of this project",
  );
// `source` is for the work desk alone (site/requisitions.js): the work item that
// asks. A call of the page never sets it.
export function createRequisition(deps, actor, b, key, source = null) {
  const g = invScope(deps, actor, b?.projectId, reqCreate, flag),
    { s } = g;
  const place = s.find("inv_stores", String(b.storeId ?? ""));
  check(place?.project_id === g.projectId, 422, "Choose a store");
  check(place.state === "ACTIVE", 422, place.name + " is closed");
  check(
    date(b.needBy) && b.needBy >= today(deps),
    422,
    "Check the need-by date",
  );
  const purpose = String(b.purpose ?? "").trim();
  check(
    purpose.length >= 3 && purpose.length <= 200,
    422,
    "Say what the material is for",
  );
  check(
    Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 50,
    422,
    "Add a line",
  );
  const lines = b.lines.map((l) => {
    checkWork(g, l?.wbsCode);
    const item = s.find("mdm_items", String(l.itemId ?? ""));
    check(
      item?.project_id === g.projectId && item.in_use,
      422,
      "Choose an item",
    );
    const unit = unitOf(s, item.id);
    check(valid(unit), 422, item.name + " has no stock unit yet");
    check(whole(l.quantityMilli), 422, "Enter a quantity");
    // Ready concrete has its own way with its inspections, whoever asks.
    check(
      !s.one(
        "SELECT 1 FROM site_quantity_lines WHERE company_id=? AND item_id=? AND kind='CONCRETE' AND deleted_at IS NULL",
        s.c,
        item.id,
      ),
      422,
      "Ready concrete does not come from Stores",
    );
    if (l.budgetLineId)
      check(
        placeOf(g, item, l.wbsCode).budget_line_id === l.budgetLineId,
        409,
        "The budget line has changed. Choose the item again",
      );
    return { ...l, item, unit };
  });
  check(
    new Set(lines.map((l) => l.wbsCode + "|" + l.item.id)).size ===
      lines.length,
    422,
    "The same item is there twice for one work",
  );
  return atomic(deps.db, () => {
    const id = s.save("inv_requisitions", {
      project_id: g.projectId,
      reference: nextNumber(g, "SRQ", key),
      store_id: place.id,
      raised_by: s.me,
      need_by: b.needBy,
      purpose,
      source_work_item_id: source?.workItemId ?? null,
    });
    lines.forEach((l, position) =>
      s.save("inv_requisition_lines", {
        project_id: g.projectId,
        requisition_id: id,
        position,
        wbs_code: l.wbsCode,
        item_id: l.item.id,
        unit: l.unit,
        quantity_milli: l.quantityMilli,
      }),
    );
    tellDesk(s, id, "RAISED");
    settle(deps, s.find("inv_requisitions", id), key + ":submit");
    return oneRequisition(deps, actor, id);
  });
}
// A requisition with the right asked for. Another project's answers 403.
export function reqScope(deps, actor, id, right = storesHome) {
  check(actor?.userId, 401, "Sign in required");
  const req = store(deps, actor).one(
    "SELECT * FROM inv_requisitions WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(req, 404, "Requisition unavailable");
  return { g: invScope(deps, actor, req.project_id, right, flag), req };
}
const lineOf = (g, req, lineId) => {
  const line = reqLines(g.s, req.id).find((l) => l.id === lineId);
  check(line, 404, "Line unavailable");
  return line;
};
// ---------- keeping stock aside ----------
export function allocate(deps, actor, id, b) {
  const { g, req } = reqScope(deps, actor, id, reqAllocate),
    { s } = g;
  mustBeDecided(g, reqType, req.id);
  check(
    req.state === "APPROVED",
    409,
    req.state === "BLOCKED"
      ? "The budget stops this requisition"
      : req.state === "SUBMITTED"
        ? "This requisition waits for its approval"
        : "This requisition is " + reqStates[req.state].toLowerCase(),
  );
  check(Array.isArray(b?.lines) && b.lines.length, 422, "Enter a quantity");
  check(
    new Set(b.lines.map((l) => l?.lineId)).size === b.lines.length,
    422,
    "A line is there twice",
  );
  return atomic(deps.db, () => {
    for (const { lineId, quantityMilli } of b.lines) {
      const line = lineOf(g, req, lineId),
        item = s.find("mdm_items", line.item_id),
        rest = line.quantity_milli - line.allocated_milli;
      check(whole(quantityMilli), 422, "Enter a quantity");
      check(
        quantityMilli <= rest,
        422,
        item.name +
          ": only " +
          quantity(rest) +
          " " +
          line.unit +
          " is left to allocate",
      );
      // The budget may have moved since the requisition was made.
      const asked = askWork(
        g,
        {
          wbsCode: line.wbs_code,
          item,
          milli: quantityMilli,
          unit: line.unit,
        },
        "ALLOC",
      );
      check(!asked.blocked, 422, asked.words);
      const free = freeStock(s, req.store_id, item.id, today(deps));
      check(
        quantityMilli <= free.freeMilli,
        422,
        [
          `${item.name}: only ${quantity(free.freeMilli)} ${line.unit} is free. In stock ${quantity(free.stockMilli)}, on hold ${quantity(free.heldMilli)}, reserved ${quantity(free.reservedMilli)}`,
          ...free.heldWords,
        ].join(". "),
      );
      const old = reservationOf(s, line.id);
      s.save(
        "inv_reservations",
        {
          quantity_milli: (old?.quantity_milli ?? 0) + quantityMilli,
          ...(!old && {
            project_id: g.projectId,
            store_id: req.store_id,
            item_id: item.id,
            requisition_line_id: line.id,
          }),
        },
        old,
      );
      s.save(
        "inv_requisition_lines",
        { allocated_milli: line.allocated_milli + quantityMilli },
        line,
      );
    }
    tellDesk(s, req.id, "ALLOCATED");
    return oneRequisition(deps, actor, id);
  });
}
// Stock that was kept aside leaves the store for its work.
export function useReserved(g, line, milli) {
  const { s } = g,
    held = reservationOf(s, line.id);
  s.save(
    "inv_reservations",
    { quantity_milli: held.quantity_milli - milli },
    held,
  );
  s.save(
    "inv_requisition_lines",
    { issued_milli: line.issued_milli + milli },
    line,
  );
  if (
    reqLines(s, line.requisition_id).every(
      (l) => l.issued_milli >= l.quantity_milli,
    )
  )
    change(s, line.requisition_id, { state: "ISSUED" });
}
// Gives what is kept aside for a line back to the store.
function giveBack(s, line) {
  const held = reservationOf(s, line.id);
  if (!held?.quantity_milli) return 0;
  s.save("inv_reservations", { quantity_milli: 0 }, held);
  s.save(
    "inv_requisition_lines",
    { allocated_milli: line.allocated_milli - held.quantity_milli },
    line,
  );
  return held.quantity_milli;
}
export function releaseReserved(deps, actor, id, lineId) {
  const { g, req } = reqScope(deps, actor, id, reqAllocate),
    line = lineOf(g, req, lineId);
  return atomic(deps.db, () => {
    check(giveBack(g.s, line), 409, "Nothing is reserved for this line");
    return oneRequisition(deps, actor, id);
  });
}
const mayCancel = (g, req) =>
  (req.raised_by === g.s.me &&
    can(g.actor, reqCreate, { projectId: g.projectId }) &&
    ["BLOCKED", "SUBMITTED", "RETURNED", "APPROVED"].includes(req.state)) ||
  (req.state === "APPROVED" &&
    can(g.actor, reqAllocate, { projectId: g.projectId }));
export function cancelRequisition(deps, actor, id, key) {
  const { g, req } = reqScope(deps, actor, id);
  check(
    mayCancel(g, req),
    ["BLOCKED", "SUBMITTED", "RETURNED", "APPROVED"].includes(req.state)
      ? 403
      : 409,
    "This requisition cannot be cancelled",
  );
  return atomic(deps.db, () => {
    if (["SUBMITTED", "RETURNED"].includes(req.state)) {
      const f = workflow(deps),
        { instanceId } = f.protocol(actor, { docType: reqType, docId: req.id });
      f.transition(actor, instanceId, "withdraw", {}, key + ":withdraw");
    }
    for (const line of reqLines(g.s, req.id)) giveBack(g.s, line);
    // What went out stays with the requisition; only the rest is given up.
    change(g.s, req.id, {
      state: reqLines(g.s, req.id).some((l) => l.issued_milli)
        ? "CLOSED"
        : "CANCELLED",
    });
    return oneRequisition(deps, actor, id);
  });
}
const mayAsk = (g) =>
  [reqCreate, reqAllocate].some((right) =>
    can(g.actor, right, { projectId: g.projectId }),
  );
// A draft indent for the buyer of the project. Nobody has agreed to it yet.
export function askProcurement(deps, actor, id, lineId, key) {
  const { g, req } = reqScope(deps, actor, id),
    { s } = g;
  check(mayAsk(g), 403, "Stores access denied");
  mustBeDecided(g, reqType, req.id);
  check(req.state === "APPROVED", 409, "This requisition is not approved");
  const line = lineOf(g, req, lineId),
    item = s.find("mdm_items", line.item_id),
    now = placeOf(g, item, line.wbs_code).now;
  const { missingMilli } = shortOf(g, req, line);
  check(missingMilli > 0, 409, "This line is covered already");
  check(
    !now || now.unit === line.unit,
    422,
    `Procurement buys this in ${now?.unit}. Ask with a purchase indent`,
  );
  const buyer = s.person(
    (s.role("PROCIC", g.projectId) ?? s.role("PROCMGR", g.projectId))?.id,
  );
  check(buyer, 409, "This project has no Procurement In-charge");
  return atomic(deps.db, () => {
    const indent = createIndent(
      deps,
      buyer,
      {
        projectId: g.projectId,
        needBy: req.need_by < today(deps) ? today(deps) : req.need_by,
        purpose: (
          req.reference +
          " · " +
          actor.name +
          " · " +
          req.purpose
        ).slice(0, 200),
        lines: [
          {
            wbsCode: line.wbs_code,
            itemCode: item.code,
            quantityMilli: missingMilli,
            unit: line.unit,
          },
        ],
      },
      key + ":indent",
    );
    return {
      indent: { id: indent.id, reference: indent.reference, with: buyer.name },
      requisition: oneRequisition(deps, actor, id),
    };
  });
}
// ---------- the budget moved ----------
export function recheckBlocked(deps, companyId, projectId, key) {
  const s = store(deps, { companyId });
  for (const req of s.all(
    "SELECT * FROM inv_requisitions WHERE company_id=? AND project_id=? AND state='BLOCKED' AND deleted_at IS NULL ORDER BY reference",
    s.c,
    projectId,
  ))
    settle(deps, req, key + ":" + req.id);
}
on("core.revision.approved", (payload, actor, deps) => {
  if (
    payload.entityType === "bud.budget" &&
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId)
  )
    recheckBlocked(
      deps,
      actor.companyId,
      payload.projectId,
      "budget:" + payload.revisionId,
    );
});
// ---------- approval ----------
const exceptionWords = (rows, amount, most) =>
  [
    amount >= most && short(most) + " or more",
    ...rows.map((l) => !l.inPlan && l.planWords),
    ...rows.map((l) => l.result !== "Allowed" && l.words),
  ].filter(Boolean);
export const requisitionResolver = (deps) => ({
  chain: reqType,
  submitContext: () => ({ exception: true }),
  resubmitContext(actor, d) {
    const s = store(deps, actor),
      req = s.find("inv_requisitions", d.doc_id),
      g = { deps, actor, s, projectId: req.project_id },
      rows = assess(g, req);
    keep(g, req, rows);
    const stopped = rows.find((l) => l.blocked);
    check(!stopped, 422, stopped?.words);
    return { exception: true };
  },
  card(d) {
    const { s } = cardScope(deps, d),
      req = s.find("inv_requisitions", d.doc_id),
      told = reqLines(s, req.id).find((l) => l.gate_result !== "Allowed");
    return {
      amountPaise: req.amount_paise,
      gateResult: told?.gate_result ?? "Allowed",
      gateWords: (told ?? reqLines(s, req.id)[0])?.gate_words ?? null,
      note: req.purpose,
      link: cardLink(requisitionsPath, d),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_requisitions", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, storesHome, { projectId }),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      req = s.find("inv_requisitions", d.doc_id);
    return {
      requisition: [
        req.reference,
        req.need_by,
        reqLines(s, req.id).map((l) => [
          l.item_id,
          l.wbs_code,
          l.quantity_milli,
        ]),
      ],
    };
  },
  // Whatever was agreed before, a line that the budget stops is not approved.
  beforeAction(actor, d, _task, action) {
    if (action !== "approve") return;
    const s = store(deps, actor),
      req = s.find("inv_requisitions", d.doc_id),
      stopped = assess({ deps, actor, s, projectId: req.project_id }, req).find(
        (l) => l.blocked,
      );
    check(!stopped, 422, stopped?.words);
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      req = s.find("inv_requisitions", d.doc_id);
    if (req.state !== d.status) change(s, req.id, { state: d.status });
  },
});
// ---------- reading ----------
// What the store lacks for the rest of a line, and what will bring it.
function shortOf(g, req, line) {
  const free = freeStock(g.s, req.store_id, line.item_id, today(g.deps)),
    rest = line.quantity_milli - line.allocated_milli,
    shortMilli = Math.max(0, rest - free.freeMilli),
    { cover, uncoveredMilli } = coverOf(g, {
      itemId: line.item_id,
      wbsCode: line.wbs_code,
      restMilli: shortMilli,
    });
  return { free, shortMilli, cover, missingMilli: uncoveredMilli };
}
// A paper in the cover opens for a person who may read it.
const paperPath = {
  ORDER: [ordersPath, "proc.order.view"],
  INDENT: [indentsPath, "proc.indent.view"],
  TRANSFER: [transfersPath, storesHome],
};
const withPath = (g, cover) =>
  cover.map((c) => {
    const [path, right] = paperPath[c.kind];
    return {
      ...c,
      path: can(g.actor, right, { projectId: g.projectId }) ? path : null,
    };
  });
export const labelOf = (state, quantityMilli, allocatedMilli, issuedMilli) =>
  state !== "APPROVED"
    ? reqStates[state]
    : issuedMilli
      ? "Partly issued"
      : !allocatedMilli
        ? "To allocate"
        : allocatedMilli < quantityMilli
          ? "Partly allocated"
          : "Allocated";
export const budgetPerson = (g) =>
  (g.s.role("PCE", g.projectId) ?? g.s.role("PCMGR", g.projectId))?.name;
const askRevision = (g, l) => ({
  reasonType: l.answer.reasonType,
  wbsCode: l.wbs_code,
  item: l.place.resource,
  budgetId: l.answer.budgetId,
  open: l.answer.open && {
    id: l.answer.open.id,
    revision: l.answer.open.revision,
  },
  canAmend: l.answer.canAmend && !!l.answer.budgetId,
  // Who can do it, for a person who cannot.
  ask: budgetPerson(g),
});
export function oneRequisition(deps, actor, id) {
  const { g, req } = reqScope(deps, actor, id),
    { s } = g,
    may = (right) => can(actor, right, { projectId: g.projectId }),
    place = s.find("inv_stores", req.store_id),
    open = ["BLOCKED", "SUBMITTED", "RETURNED", "APPROVED"].includes(req.state),
    rows = assess(g, req),
    lines = rows.map((l) => {
      const reserved = reservationOf(s, l.id)?.quantity_milli ?? 0,
        short = open
          ? shortOf(g, req, l)
          : { free: null, shortMilli: 0, cover: [], missingMilli: 0 },
        // What is kept aside passed the budget already.
        live = open && l.restMilli > 0;
      return {
        id: l.id,
        wbsCode: l.wbs_code,
        wbsName: s.one(
          "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          g.projectId,
          l.wbs_code,
        )?.name,
        costCode: l.cost_code,
        itemId: l.item_id,
        item: l.item.name,
        itemCode: l.item.code,
        unit: l.unit,
        quantityMilli: l.quantity_milli,
        allocatedMilli: l.allocated_milli,
        reservedMilli: reserved,
        issuedMilli: l.issued_milli,
        restMilli: l.restMilli,
        gateResult: live ? l.result : l.gate_result,
        gateWords: live ? l.words : l.gate_words,
        revision: live && l.blocked ? askRevision(g, l) : null,
        inPlan: l.inPlan,
        planWords: l.planWords,
        stock: short.free,
        shortMilli: short.shortMilli,
        cover: withPath(g, short.cover),
        missingMilli: short.missingMilli,
        canAsk: req.state === "APPROVED" && short.missingMilli > 0 && mayAsk(g),
        canRelease: reserved > 0 && may(reqAllocate),
      };
    }),
    total = sum(lines, "quantityMilli"),
    sent = s.one(
      "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      reqType,
      req.id,
    ),
    protocol = sent
      ? workflow(deps).protocol(actor, { docType: reqType, docId: req.id })
      : null,
    amount = sum(rows, "amountPaise");
  return {
    id: req.id,
    reference: req.reference,
    project: req.project_id,
    store: { id: place.id, code: place.code, name: place.name },
    raisedBy: s.person(req.raised_by)?.name ?? null,
    raisedOn: today({ clock: () => Date.parse(req.created_at) }),
    needBy: req.need_by,
    purpose: req.purpose,
    amountPaise: req.amount_paise,
    state: req.state,
    label:
      req.state === "BLOCKED" &&
      lines.every(
        (l) =>
          l.gateResult !== "Blocked" ||
          l.gateWords.startsWith("Waiting for a revision"),
      )
        ? "Waiting for a revision"
        : labelOf(
            req.state,
            total,
            sum(lines, "allocatedMilli"),
            sum(lines, "issuedMilli"),
          ),
    // Why it needs an approval, or why it does not.
    approval: sent
      ? exceptionWords(rows, amount, mostOf(g))
      : req.state === "APPROVED"
        ? ["In the plan, within budget and below ₹5 lakh"]
        : [],
    sent: !!sent,
    waitingWith: protocol?.waitingWith ?? null,
    canAllocate:
      req.state === "APPROVED" &&
      may(reqAllocate) &&
      lines.some((l) => l.restMilli > 0 && l.stock.freeMilli > 0),
    canIssue:
      req.state === "APPROVED" &&
      may(issueCreate) &&
      isEnabled(deps.db, issueFlag, deps.config.mode, actor.companyId) &&
      lines.some((l) => l.reservedMilli > 0),
    canCancel: mayCancel(g, req),
    lines,
  };
}
// The register pages in the database. Each requisition has one chip.
const chipSql = `CASE WHEN r.state='BLOCKED' THEN 'Blocked by budget' WHEN r.state IN ('SUBMITTED','RETURNED','DRAFT') THEN 'Waiting approval'
  WHEN r.state='APPROVED' AND q.allocated=0 THEN 'To allocate' WHEN r.state='APPROVED' AND q.allocated<q.asked THEN 'Partly allocated'
  WHEN r.state IN ('APPROVED','ISSUED','CLOSED') THEN 'Done' ELSE '' END`,
  totals = `SELECT requisition_id,count(*) AS n,sum(quantity_milli) AS asked,sum(allocated_milli) AS allocated,sum(issued_milli) AS issued,
  count(DISTINCT unit) AS units,min(unit) AS unit FROM inv_requisition_lines WHERE company_id=? AND deleted_at IS NULL GROUP BY requisition_id`;
export const pageOf = ({ page = 1, size = 50 } = {}) => {
  const n = Number(page),
    m = Number(size);
  check(
    Number.isInteger(n) && n > 0 && Number.isInteger(m) && m > 0 && m <= 100,
    422,
    "Check the page",
  );
  return { page: n, size: m, skip: (n - 1) * m };
};
export function listRequisitions(deps, actor, query = {}) {
  const { projectId = "all", status = "" } = query,
    { projects } = chooseProject(deps, actor, projectId, storesHome),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    ),
    paging = pageOf(query);
  check(chosen.length, 403, "Stores access denied");
  check(!status || reqChips.includes(status), 422, "Check the status");
  for (const { code } of chosen) invScope(deps, actor, code, storesHome, flag);
  const s = store(deps, actor),
    codes = chosen.map((p) => p.code),
    from = `FROM inv_requisitions r JOIN (${totals}) q ON q.requisition_id=r.id
      JOIN iam_users u ON u.id=r.raised_by JOIN inv_stores t ON t.id=r.store_id WHERE r.company_id=? AND r.project_id IN (${codes.map(() => "?")}) AND r.deleted_at IS NULL`,
    counts = Object.fromEntries(
      s
        .all(
          `SELECT ${chipSql} AS chip,count(*) AS n ${from} GROUP BY chip`,
          s.c,
          s.c,
          ...codes,
        )
        .map((r) => [r.chip, r.n]),
    ),
    total = status
      ? (counts[status] ?? 0)
      : Object.values(counts).reduce((n, x) => n + x, 0);
  const rows = s
    .all(
      `SELECT r.*,q.*,${chipSql} AS chip,u.name AS by_name,t.name AS store,
       (SELECT i.name FROM inv_requisition_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.requisition_id=r.id AND l.deleted_at IS NULL ORDER BY l.position LIMIT 1) AS item,
       (SELECT l.gate_words FROM inv_requisition_lines l WHERE l.requisition_id=r.id AND l.deleted_at IS NULL ORDER BY CASE l.gate_result WHEN 'Blocked' THEN 0 WHEN 'Warning' THEN 1 ELSE 2 END,l.position LIMIT 1) AS words
       ${from} ${status ? `AND ${chipSql}=?` : ""} ORDER BY r.reference DESC LIMIT ? OFFSET ?`,
      s.c,
      s.c,
      ...codes,
      ...(status ? [status] : []),
      paging.size,
      paging.skip,
    )
    .map((r) => ({
      id: r.id,
      reference: r.reference,
      project: r.project_id,
      item: r.item + (r.n > 1 ? " + " + (r.n - 1) : ""),
      raisedBy: r.by_name,
      store: r.store,
      needBy: r.need_by,
      purpose: r.purpose,
      quantityMilli: r.units === 1 ? r.asked : null,
      allocatedMilli: r.units === 1 ? r.allocated : null,
      unit: r.units === 1 ? r.unit : null,
      amountPaise: r.amount_paise,
      gateWords: r.words,
      state: r.state,
      chip: r.chip,
      label: labelOf(r.state, r.asked, r.allocated, r.issued),
    }));
  return {
    projects,
    canCreate: chosen
      .filter((p) => can(actor, reqCreate, { projectId: p.code }))
      .map((p) => p.code),
    counts,
    rows,
    page: { page: paging.page, size: paging.size, total },
  };
}
// The choices of the form: the stores, the works of the project and the items.
export function searchRequisition(
  deps,
  actor,
  { projectId, kind, wbsCode = "", q = "" },
) {
  const g = invScope(deps, actor, projectId, reqCreate, flag),
    { s } = g;
  check(typeof q === "string" && q.length <= 80, 422, "Shorten the search");
  const like = "%" + q.trim().replace(/[%_\\]/g, "\\$&") + "%";
  if (kind === "store")
    return storesOf(g)
      .filter((x) => x.state === "ACTIVE")
      .map((x) => ({ id: x.id, code: x.code, name: x.name, kind: x.kind }));
  if (kind === "wbs")
    return s.all(
      `SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL
       AND (code LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\') ORDER BY code LIMIT 20`,
      s.c,
      g.projectId,
      like,
      like,
    );
  check(kind === "item", 422, "Choose what to search");
  const { lines } = budgetInForce(g),
    budgeted = new Map(
      lines.filter((l) => l.wbs_code === wbsCode).map((l) => [l.item_id, l]),
    );
  return s
    .all(
      `SELECT i.id,i.code,i.name,p.stock_unit AS unit FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id
       WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND i.deleted_at IS NULL AND p.stock_unit IS NOT NULL
       AND (i.code LIKE ? ESCAPE '\\' OR i.name LIKE ? ESCAPE '\\') ORDER BY i.name,i.code LIMIT 100`,
      s.c,
      g.projectId,
      like,
      like,
    )
    .map((i) => {
      const { now, budget_line_id, resource } = placeOf(g, i, wbsCode);
      return {
        ...i,
        budgetLineId: budget_line_id,
        budgetItem: resource,
        inBudget: budgeted.has(i.id) || !!now,
      };
    })
    .sort((a, b) => Number(b.inBudget) - Number(a.inBudget))
    .slice(0, 20);
}
// Stock, plan and cover of one line that is being typed.
export function requisitionStock(
  deps,
  actor,
  { projectId, storeId, itemId, wbsCode, quantityMilli, needBy },
) {
  const g = invScope(deps, actor, projectId, reqCreate, flag),
    { s } = g,
    place = s.find("inv_stores", String(storeId ?? "")),
    item = s.find("mdm_items", String(itemId ?? "")),
    milli = Number(quantityMilli);
  check(
    place?.project_id === g.projectId && item?.project_id === g.projectId,
    422,
    "Check store and item",
  );
  checkWork(g, wbsCode);
  check(whole(milli), 422, "Enter a quantity");
  const unit = unitOf(s, item.id),
    short = shortOf(
      g,
      { store_id: place.id },
      {
        item_id: item.id,
        wbs_code: wbsCode,
        quantity_milli: milli,
        allocated_milli: 0,
      },
    );
  const asked = askWork(g, { wbsCode, item, milli, unit }, "ALLOC");
  return {
    unit,
    store: place.name,
    // Who can change the budget, for a line that it stops.
    ask: asked.blocked ? budgetPerson(g) : null,
    stock: short.free,
    shortMilli: short.shortMilli,
    cover: withPath(g, short.cover),
    missingMilli: short.missingMilli,
    ...(date(needBy) &&
      inPlan(g, {
        item,
        wbsCode,
        resource: placeOf(g, item, wbsCode).resource,
        unit,
        milli,
        needBy,
      })),
  };
}
// Stock kept aside for more than a week after the day it was needed.
export const lateReservations = (g) =>
  g.s
    .all(
      `SELECT r.id,r.reference,r.need_by,l.id AS line_id,i.name AS item,v.quantity_milli AS milli,l.unit FROM inv_reservations v
       JOIN inv_requisition_lines l ON l.id=v.requisition_line_id JOIN inv_requisitions r ON r.id=l.requisition_id JOIN mdm_items i ON i.id=v.item_id
       WHERE v.company_id=? AND v.project_id=? AND v.quantity_milli>0 AND r.need_by<? AND v.deleted_at IS NULL ORDER BY r.need_by,r.reference`,
      g.s.c,
      g.projectId,
      offset(today(g.deps), -reserveDays),
    )
    .map((r) => ({
      ...r,
      detail:
        r.item + " · " + quantity(r.milli) + " " + r.unit + " · " + r.reference,
    }));
