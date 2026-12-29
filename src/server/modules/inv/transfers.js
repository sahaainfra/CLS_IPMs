import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  arrivalEntity,
  costDays,
  costsBorneBy,
  costSources,
  damagedBin,
  issueCreate,
  storesHome,
  transferCosts,
  transferCreate,
  transferEntity,
  transferFlag as flag,
  transfersPath,
  transferStates,
  transferType,
} from "../../../shared/stores.js";
import { entries } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { cardLink, cardScope } from "../proc/cards.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { mustBeDecided } from "./protocol.js";
import { sameUnit } from "./grns.js";
import { attachPhotos, averageOf, stopWords } from "./issues.js";
import { photosOf } from "./issueRead.js";
import {
  averageRate,
  costMove,
  post,
  raiseDamaged,
  revalue,
  unitOf,
  valueOf,
} from "./posting.js";
import { askWork, freeStock } from "./requisitions.js";
import { gstOf, setting } from "./transferGst.js";
import {
  costIn,
  costOut,
  costsOf,
  homeOf,
  landedParts,
  spreadCosts,
  transferLines,
} from "./transferCost.js";
import { holds, oneTransfer, transferScope } from "./transferRead.js";
import { nextNumber, quantity } from "./service.js";
// Material that goes from one store to another. Inside a project it moves at
// once. Between two projects both Project Managers and Finance agree first; the
// truck is then on the road between its dispatch and its receipt.
const whole = (n) => Number.isSafeInteger(n) && n > 0;
const amount = (n) => Number.isSafeInteger(n) && n >= 0;
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
export function text(v, max, words = "") {
  const t = typeof v === "string" ? v.trim() : "";
  check(t.length <= max, 422, "The text is too long");
  check(t || !words, 422, words);
  return t || null;
}
const storeOf = (s, id, words) => {
  const place = s.find("inv_stores", String(id ?? ""));
  check(place, 422, words);
  check(place.state === "ACTIVE", 422, place.name + " is closed");
  return place;
};
// ---------- request or offer ----------
// Who may make it. Inside a project the Storekeeper moves the stock at once.
// Between projects the receiving site asks, or the sending Storekeeper offers.
function sideOf(actor, from, to) {
  const may = (right, projectId) => can(actor, right, { projectId });
  if (from.project_id === to.project_id) {
    check(
      may(transferCreate, from.project_id) && may(issueCreate, from.project_id),
      403,
      "The Storekeeper moves stock between the stores of a project",
    );
    return { projectId: from.project_id, offered: 0 };
  }
  if (may(transferCreate, to.project_id))
    return { projectId: to.project_id, offered: 0 };
  check(
    may(transferCreate, from.project_id) && may(issueCreate, from.project_id),
    403,
    "Stores access denied",
  );
  return { projectId: from.project_id, offered: 1 };
}
const freeWords = (item, free, unit) =>
  [
    `${item.name}: only ${quantity(free.freeMilli)} ${unit} is free. In stock ${quantity(free.stockMilli)}, on hold ${quantity(free.heldMilli)}, reserved ${quantity(free.reservedMilli)}`,
    ...free.heldWords,
  ].join(". ");
function readLines(deps, s, from, to, asked) {
  const between = from.project_id !== to.project_id;
  check(
    Array.isArray(asked) && asked.length && asked.length <= 50,
    422,
    "Add a line",
  );
  const rows = asked.map((l) => {
    const item = s.find("mdm_items", String(l?.itemId ?? "")),
      milli = l?.quantityMilli ?? l?.qty;
    check(item?.project_id === from.project_id, 422, "Choose an item");
    const unit = unitOf(s, item.id);
    check(valid(unit), 422, item.name + " has no stock unit yet");
    check(whole(milli), 422, "Enter a quantity");
    const toItem = between
      ? s.find("mdm_items", String(l.toItemId ?? ""))
      : item;
    check(
      toItem?.project_id === to.project_id,
      422,
      item.name + ": choose the item of the receiving project",
    );
    check(
      sameUnit(unitOf(s, toItem.id), unit),
      422,
      `${item.name} is kept in ${unit} and ${toItem.name} in ${unitOf(s, toItem.id) || "no unit"}`,
    );
    check(
      !between || valid(l.toWbsCode),
      422,
      "Choose a WBS code of the receiving project",
    );
    return { item, toItem, unit, milli, toWbsCode: l.toWbsCode || null };
  });
  check(
    new Set(rows.map((r) => r.item.id + "|" + r.toWbsCode)).size ===
      rows.length,
    422,
    "The same item is there twice",
  );
  const taken = new Map();
  for (const r of rows) {
    const before = taken.get(r.item.id) ?? 0,
      free = freeStock(s, from.id, r.item.id, today(deps));
    taken.set(r.item.id, before + r.milli);
    check(
      before + r.milli <= free.freeMilli,
      422,
      freeWords(r.item, free, r.unit),
    );
  }
  return rows;
}
// The receiving line of the budget has to take the material.
function askLines(g, rows) {
  const taken = new Map();
  return rows.map((r) => {
    const key = r.toWbsCode + "|" + r.toItem.id,
      before = taken.get(key) ?? 0,
      asked = askWork(
        g,
        {
          wbsCode: r.toWbsCode,
          item: r.toItem,
          milli: r.milli,
          unit: r.unit,
        },
        "ALLOC",
        before,
      );
    taken.set(key, before + r.milli);
    check(!asked.blocked, 422, stopWords(g, r.toItem, asked));
    return { ...r, asked };
  });
}
export function createTransfer(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  const s = store(deps, actor),
    from = storeOf(s, b?.fromStoreId, "Choose the sending store"),
    to = storeOf(s, b?.toStoreId, "Choose the receiving store"),
    between = from.project_id !== to.project_id;
  check(from.id !== to.id, 422, "Choose two different stores");
  check(
    (from.kind === "FUEL") === (to.kind === "FUEL"),
    422,
    "Fuel goes from tank to tank",
  );
  const { projectId, offered } = sideOf(actor, from, to),
    g = { deps, actor, s, projectId },
    reason = text(b.reason, 300, "Say why it is needed");
  check(
    b.needBy ? date(b.needBy) && b.needBy >= today(deps) : !between,
    422,
    "Check the need-by date",
  );
  let rows = readLines(deps, s, from, to, b.lines);
  if (between) rows = askLines({ ...g, projectId: to.project_id }, rows);
  return atomic(deps.db, () => {
    const worth = rows.map((r) =>
        valueOf(r.milli, averageOf(s, { storeId: from.id, item: r.item })),
      ),
      total = worth.reduce((n, x) => n + x, 0),
      id = s.save("inv_transfers", {
        project_id: from.project_id,
        to_project_id: to.project_id,
        reference: nextNumber(g, "STO", key),
        from_store_id: from.id,
        to_store_id: to.id,
        need_by: b.needBy || null,
        reason,
        requested_by: s.me,
        offered,
        costs_borne_by:
          setting(s, to.project_id, costsBorneBy) === "SENDING"
            ? "SENDING"
            : "RECEIVING",
        amount_paise: total,
        state: between ? "SUBMITTED" : "APPROVED",
      });
    rows.forEach((r, position) => {
      const home = homeOf({ ...g, projectId: from.project_id }, r.item);
      s.save("inv_transfer_lines", {
        project_id: from.project_id,
        transfer_id: id,
        position,
        item_id: r.item.id,
        to_item_id: r.toItem.id,
        unit: r.unit,
        quantity_milli: r.milli,
        value_paise: worth[position],
        rate_paise: averageRate(worth[position], r.milli),
        wbs_code: home.wbs_code,
        budget_line_id: home.budget_line_id,
        cost_code: home.cost_code,
        to_wbs_code: r.toWbsCode,
        ...(r.asked && {
          to_budget_line_id: r.asked.place.budget_line_id,
          to_cost_code: r.asked.place.cost_code,
          gate_result: r.asked.result,
          gate_words: r.asked.words,
        }),
      });
    });
    if (between)
      workflow(deps).submit(
        actor,
        {
          docType: transferType,
          docId: id,
          docNo: s.find("inv_transfers", id).reference,
          projectId,
          amount: total,
        },
        key + ":submit",
      );
    else moveInside(g, id);
    return oneTransfer(deps, actor, id);
  });
}
// One project, one move: out of one store and into the other at its average.
function moveInside(g, id) {
  const { s, deps } = g,
    now = instant(deps),
    day = today(deps),
    lines = transferLines(s, id).map((l) => ({ l, milli: l.quantity_milli }));
  const total = sendOut(g, s.find("inv_transfers", id), lines, day);
  for (const l of transferLines(s, id))
    takeIn(g, s.find("inv_transfers", id), l, {
      good: l.dispatched_milli,
      damaged: 0,
      short: 0,
      landed: l.value_paise,
    });
  s.save(
    "inv_transfers",
    {
      state: "RECEIVED",
      amount_paise: total,
      dispatched_on: day,
      dispatched_at: now,
      dispatched_by: s.me,
      received_on: day,
      received_at: now,
      received_by: s.me,
    },
    s.find("inv_transfers", id),
  );
}
// ---------- dispatch ----------
function sendOut(g, t, rows, day) {
  const { s } = g;
  let total = 0;
  for (const { l, milli } of rows) {
    const item = s.find("mdm_items", l.item_id),
      free = freeStock(s, t.from_store_id, l.item_id, today(g.deps));
    check(milli <= free.freeMilli, 422, freeWords(item, free, l.unit));
    const [done] = post(
      { ...g, projectId: t.project_id },
      {
        docType: transferType,
        docId: t.id,
        docNo: t.reference,
        movedOn: day,
        lines: [
          {
            lineId: l.id,
            storeId: t.from_store_id,
            itemId: l.item_id,
            outMilli: milli,
          },
        ],
      },
    );
    total += done.valuePaise;
    // The bags keep their age: the oldest lot of the load speaks for it.
    const made = s.one(
      "SELECT min(t.made_on) AS on_day FROM inv_stock_uses u JOIN inv_lots t ON t.id=u.lot_id WHERE u.company_id=? AND u.doc_type=? AND u.line_id=? AND u.deleted_at IS NULL",
      s.c,
      transferType,
      l.id,
    ).on_day;
    s.save(
      "inv_transfer_lines",
      {
        dispatched_milli: milli,
        value_paise: done.valuePaise,
        rate_paise: done.ratePaise,
        landed_paise: done.valuePaise,
        made_on: made,
      },
      l,
    );
  }
  return total;
}
export function dispatchTransfer(deps, actor, id, b, key) {
  const { s, t, from, to } = transferScope(deps, actor, id),
    g = { deps, actor, s, projectId: t.project_id };
  check(
    [transferCreate, issueCreate].every((right) =>
      can(actor, right, { projectId: t.project_id }),
    ),
    403,
    "Only the Storekeeper of " + from.name + " can dispatch",
  );
  mustBeDecided({ deps, actor }, transferType, t.id);
  check(
    t.state === "APPROVED",
    409,
    "This transfer is " + transferStates[t.state].toLowerCase(),
  );
  const at = b?.dispatchedAt
    ? new Date(b.dispatchedAt)
    : new Date(instant(deps));
  check(
    !Number.isNaN(at.getTime()) && at.toISOString() <= instant(deps),
    422,
    "Check the time of the dispatch",
  );
  const phone = String(b.driverPhone ?? "").replace(/\s/g, "");
  check(
    !phone || /^\d{10}$/.test(phone),
    422,
    "Enter a mobile number of 10 digits",
  );
  const asked = new Map(
      (Array.isArray(b.lines) ? b.lines : []).map((l) => [
        l?.lineId,
        l?.quantityMilli ?? l?.qty,
      ]),
    ),
    lines = transferLines(s, t.id);
  check(
    [...asked.keys()].every((k) => lines.some((l) => l.id === k)),
    422,
    "Check the lines",
  );
  const rows = lines.map((l) => {
    const milli = asked.has(l.id) ? asked.get(l.id) : l.quantity_milli;
    check(
      amount(milli) && milli <= l.quantity_milli,
      422,
      `Not more than ${quantity(l.quantity_milli)} ${l.unit} is approved`,
    );
    return { l, milli };
  });
  check(
    rows.some((r) => r.milli),
    422,
    "Enter a quantity",
  );
  const day = today({ clock: () => at.getTime() });
  return atomic(deps.db, () => {
    const total = sendOut(
        g,
        t,
        rows.filter((r) => r.milli),
        day,
      ),
      gst = gstOf(s, t, transferLines(s, t.id), day),
      eway = text(b.ewayBillNo, 20);
    check(
      !gst.eway || eway,
      422,
      "Enter the e-way bill number: the value is ₹" +
        (gst.ewayFrom / 100).toLocaleString("en-IN") +
        " or more",
    );
    check(!eway || /^\d{12}$/.test(eway), 422, "An e-way bill has 12 digits");
    s.save(
      "inv_transfers",
      {
        state: "DISPATCHED",
        amount_paise: total,
        igst_paise: gst.igstPaise,
        challan_no: text(b.challanNo, 40) ?? challanNumber(from, t),
        vehicle_no: text(b.vehicleNo, 20, "Enter the vehicle number"),
        driver_name: text(b.driverName, 80, "Enter the name of the driver"),
        driver_phone: phone || null,
        eway_bill_no: eway,
        dispatched_on: day,
        dispatched_at: at.toISOString(),
        dispatched_by: s.me,
      },
      s.find("inv_transfers", t.id),
    );
    attachPhotos(
      g,
      transferEntity,
      t.id,
      { DISPATCH: "Dispatch" },
      b.photos,
      key,
    );
    check(
      photosOf(g, t.id, transferEntity).length,
      422,
      "Add a photo of the loaded truck",
    );
    const sent = emit(deps, actor, "inv.transfer.dispatched", {
      projectId: t.project_id,
      docNo: t.reference,
      docId: t.id,
      toProjectId: t.to_project_id,
      amountPaise: total,
      lines: transferLines(s, t.id).map((l) => ({
        id: l.id,
        itemId: l.item_id,
        unit: l.unit,
        quantityMilli: l.dispatched_milli,
        amountPaise: l.value_paise,
      })),
    });
    // Stock of another project is money between two projects, in the books once.
    // Between two registrations it is a supply too: its tax stands beside it, and
    // Finance makes the stock transfer invoice from it.
    if (t.project_id !== t.to_project_id && total)
      queuePosting(deps, actor, {
        eventId: sent,
        module: "inv",
        eventName: "inv.transfer.dispatched",
        docType: transferType,
        docId: t.id,
        docNo: t.reference,
        projectId: t.project_id,
        amountPaise: total,
        postingDate: day,
        ...(gst.supply && {
          party: `Own registration ${gst.to.gstin} (${to.name})`,
          taxSplit: gst.taxSplit,
        }),
      });
    return oneTransfer(deps, actor, t.id);
  });
}
// NH44-MS and STO-0001 make NH44/STO/0001.
export const challanNumber = (from, t) =>
  from.code.split("-")[0] + "/" + t.reference.replace("-", "/");
// ---------- receipt ----------
// Good material enters at the landed rate; damaged goes to the Damaged bin at
// the same rate; short stays "Lost in transit" until it is settled.
function takeIn(g, t, l, { good, damaged, short, landed, note = null }) {
  const { s } = g,
    here = { ...g, projectId: t.to_project_id };
  s.save(
    "inv_transfer_lines",
    {
      received_milli: good,
      damaged_milli: damaged,
      short_milli: short,
      landed_paise: landed,
      note,
    },
    l,
  );
  const row = s.find("inv_transfer_lines", l.id),
    parts = landedParts(row),
    enter = (lineId, inMilli, valuePaise, spoilt) =>
      inMilli &&
      post(here, {
        docType: transferType,
        docId: t.id,
        docNo: t.reference,
        movedOn: today(g.deps),
        lines: [
          {
            lineId,
            storeId: t.to_store_id,
            itemId: l.to_item_id,
            inMilli,
            valuePaise,
            damaged: spoilt,
            wbsCode: l.to_wbs_code,
            budgetLineId: l.to_budget_line_id,
            costCode: l.to_cost_code,
          },
        ],
      });
  enter(l.id, good, parts.good, false);
  enter(l.id + ":damaged", damaged, parts.damaged, true);
  if (good && l.made_on)
    s.save("inv_lots", {
      project_id: t.to_project_id,
      store_id: t.to_store_id,
      item_id: l.to_item_id,
      made_on: l.made_on,
      source_type: transferType,
      source_id: l.id,
      received_milli: good,
      quantity_milli: good,
      quality_state: qualityOf(s, l),
    });
  return row;
}
// Material without its test report keeps that word at the other store.
export const qualityOf = (s, l) =>
  s.one(
    `SELECT 1 FROM inv_stock_uses u JOIN inv_grn_lines r ON r.id=u.grn_line_id
     WHERE u.company_id=? AND u.doc_type=? AND u.line_id=? AND r.quality_state='NO_REPORT' AND u.deleted_at IS NULL LIMIT 1`,
    s.c,
    transferType,
    l.id,
  )
    ? "NO_REPORT"
    : "NO_TEST";
// Each cost with its paper. An order has to be an approved one of the project
// that bears the costs; its commitment ends by as much as is taken here.
function readCosts(g, t, asked) {
  const { s } = g,
    projectId = t.costs_borne_by === "SENDING" ? t.project_id : t.to_project_id;
  check(
    asked === undefined || (Array.isArray(asked) && asked.length <= 20),
    422,
    "Check the transfer costs",
  );
  return (asked ?? []).map((c) => {
    check(
      Object.hasOwn(transferCosts, c?.kind),
      422,
      "Choose what the cost is for",
    );
    check(
      whole(c.amountPaise),
      422,
      "Enter the amount of " + transferCosts[c.kind],
    );
    check(
      Object.hasOwn(costSources, c.sourceType),
      422,
      "Choose the paper of " + transferCosts[c.kind],
    );
    const said = text(
      c.sourceId,
      60,
      "Enter the number of the paper of " + transferCosts[c.kind],
    );
    let line = null;
    if (c.sourceType !== "VOUCHER") {
      line = s.one(
        `SELECT l.id,l.event_id,o.reference FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id
         WHERE l.company_id=? AND o.project_id=? AND o.type=? AND o.state IN ('APPROVED','ISSUED') AND (l.id=? OR o.reference=?)
         AND l.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY l.position LIMIT 1`,
        s.c,
        projectId,
        c.sourceType,
        said,
        said,
      );
      check(
        line,
        422,
        `${said} is not an approved ${costSources[c.sourceType].toLowerCase()} of ${projectId}`,
      );
    }
    return {
      projectId,
      kind: c.kind,
      amountPaise: c.amountPaise,
      sourceType: c.sourceType,
      sourceRef: line?.reference ?? said,
      line,
    };
  });
}
function keepCosts(g, t, costs) {
  const releases = [];
  for (const c of costs) {
    const id = g.s.save("inv_transfer_costs", {
      project_id: c.projectId,
      transfer_id: t.id,
      kind: c.kind,
      amount_paise: c.amountPaise,
      source_type: c.sourceType,
      source_ref: c.sourceRef,
      order_line_id: c.line?.id ?? null,
      entered_on: today(g.deps),
    });
    const parent =
        c.line &&
        entries({ ...g, projectId: c.projectId }).find(
          (e) => e.event_id === c.line.event_id && e.kind === "COMMITTED",
        ),
      taken = releases
        .filter((r) => r.consumes === c.line?.event_id)
        .reduce((n, r) => n + r.amountPaise, 0),
      paise = parent ? Math.min(parent.open - taken, c.amountPaise) : 0;
    if (paise > 0)
      releases.push({
        projectId: c.projectId,
        eventId: id + ":order",
        consumes: c.line.event_id,
        amountPaise: paise,
        quantityMilli: 0,
      });
  }
  return releases;
}
// Books costs on the line of the project that bears them.
const costEntry = (s, t, l, item, eventId, amountPaise) =>
  costIn(
    s,
    ...(t.costs_borne_by === "SENDING"
      ? [t.project_id, l]
      : [t.to_project_id, receivingPlace(l)]),
    item,
    l.unit,
    { eventId, amountPaise, quantityMilli: 0 },
  );
const receivingPlace = (l) => ({
  wbs_code: l.to_wbs_code,
  budget_line_id: l.to_budget_line_id,
  cost_code: l.to_cost_code,
});
const receiverOnly = (actor, t, to) =>
  check(
    [transferCreate, issueCreate].every((right) =>
      can(actor, right, { projectId: t.to_project_id }),
    ),
    403,
    "Only the Storekeeper of " + to.name + " can receive",
  );
export function receiveTransfer(deps, actor, id, b, key) {
  const { s, t, to } = transferScope(deps, actor, id),
    g = { deps, actor, s, projectId: t.to_project_id };
  receiverOnly(actor, t, to);
  check(
    t.state === "DISPATCHED",
    409,
    "This transfer is " + transferStates[t.state].toLowerCase(),
  );
  const lines = transferLines(s, t.id).filter((l) => l.dispatched_milli);
  check(
    Array.isArray(b?.lines) &&
      b.lines.length === lines.length &&
      new Set(b.lines.map((x) => x?.lineId)).size === lines.length,
    422,
    "Enter every line",
  );
  const rows = lines.map((l) => {
    const x = b.lines.find((r) => r.lineId === l.id),
      item = s.find("mdm_items", l.to_item_id);
    check(x, 422, "Enter every line");
    const good = x.goodMilli ?? x.goodQty,
      damaged = x.damagedMilli ?? x.damagedQty ?? 0,
      short = x.shortMilli ?? x.shortQty ?? 0;
    check([good, damaged, short].every(amount), 422, "Enter a quantity");
    check(
      good + damaged + short === l.dispatched_milli,
      422,
      `${item.name}: good, damaged and short together must be ${quantity(l.dispatched_milli)} ${l.unit}`,
    );
    const note = text(x.note, 300);
    check(
      note || !(damaged + short),
      422,
      item.name + ": say what is damaged or short",
    );
    return { l, item, good, damaged, short, note };
  });
  const costs = readCosts(g, t, b.costs);
  return atomic(deps.db, () => {
    const releases = keepCosts(g, t, costs),
      total = sum(costs, "amountPaise"),
      each = spreadCosts(total, lines),
      borne = t.costs_borne_by === "RECEIVING",
      moves = [];
    rows.forEach((r, i) => {
      const cost = each[i],
        landed = r.l.value_paise + (borne ? cost : 0),
        row = takeIn(g, t, r.l, { ...r, landed }),
        parts = landedParts(row),
        here = r.good + r.damaged,
        // What came in, less the costs that came with it. The value of what was
        // lost stays out of both projects until it is settled.
        booked = borne
          ? landedParts({ ...row, landed_paise: cost })
          : { good: 0, damaged: 0 },
        costPart = booked.good + booked.damaged;
      moves.push(...costOut(s, t, row));
      if (here)
        moves.push(
          costIn(s, t.to_project_id, receivingPlace(row), r.item, row.unit, {
            eventId: row.id + ":value",
            amountPaise: parts.good + parts.damaged - costPart,
            quantityMilli: here,
          }),
        );
      const paid = borne ? costPart : cost;
      if (paid)
        moves.push(costEntry(s, t, row, r.item, row.id + ":costs", paid));
      if (r.damaged) damagedBinOf(g, t.to_store_id);
    });
    s.save(
      "inv_transfers",
      {
        state: "RECEIVED",
        cost_paise: total,
        received_on: today(deps),
        received_at: instant(deps),
        received_by: s.me,
      },
      t,
    );
    attachPhotos(g, arrivalEntity, t.id, { ARRIVAL: "Arrival" }, b.photos, key);
    check(
      photosOf(g, t.id, arrivalEntity).length,
      422,
      "Add a photo of the material",
    );
    emit(deps, actor, "inv.transfer.received", {
      projectId: t.to_project_id,
      docNo: t.reference,
      docId: t.id,
      fromProjectId: t.project_id,
      moves,
      releases,
    });
    return oneTransfer(deps, actor, t.id);
  });
}
function damagedBinOf(g, storeId) {
  const { s } = g;
  if (
    !s.one(
      "SELECT 1 FROM inv_bins WHERE company_id=? AND store_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      storeId,
      damagedBin,
    )
  )
    s.save("inv_bins", {
      project_id: g.projectId,
      store_id: storeId,
      code: damagedBin,
      name: "Damaged",
    });
}
// The Site Engineer who gets the material looks at what the Storekeeper wrote.
export function checkTransfer(deps, actor, id) {
  const { s, t } = transferScope(deps, actor, id);
  check(
    holds(actor, "SE", t.to_project_id),
    403,
    "The Site Engineer of the receiving project checks it",
  );
  check(
    t.state === "RECEIVED" && t.project_id !== t.to_project_id,
    409,
    "There is no receipt to check",
  );
  check(t.received_by !== s.me, 403, "Another person has to check it");
  if (!t.checked_at)
    atomic(deps.db, () =>
      s.save(
        "inv_transfers",
        { checked_by: s.me, checked_at: instant(deps) },
        t,
      ),
    );
  return oneTransfer(deps, actor, t.id);
}
// ---------- costs that come later ----------
// The stock still in the store takes its share of a late cost; the share of
// what was issued goes to the lines of the budget it was issued to.
export function addTransferCosts(deps, actor, id, b) {
  const { s, t, to } = transferScope(deps, actor, id),
    g = { deps, actor, s, projectId: t.to_project_id },
    day = today(deps);
  receiverOnly(actor, t, to);
  check(
    t.state === "RECEIVED" && t.project_id !== t.to_project_id,
    409,
    "Transfer costs come with the receipt or after it",
  );
  check(
    day <= offset(t.received_on, costDays),
    409,
    `Transfer costs can be added up to ${costDays} days after the receipt`,
  );
  const costs = readCosts(g, t, b?.costs);
  check(costs.length, 422, "Enter a cost");
  return atomic(deps.db, () => {
    const releases = keepCosts(g, t, costs),
      more = sum(costs, "amountPaise"),
      total = t.cost_paise + more,
      batch = costsOf(s, t.id).at(-1).id,
      lines = transferLines(s, t.id).filter((l) => l.dispatched_milli),
      before = spreadCosts(t.cost_paise, lines),
      after = spreadCosts(total, lines),
      moves = [];
    lines.forEach((l, i) => {
      const paise = after[i] - before[i],
        item = s.find("mdm_items", l.to_item_id),
        eventId = l.id + ":late:" + batch;
      if (!paise) return;
      if (t.costs_borne_by === "SENDING") {
        moves.push(costEntry(s, t, l, item, eventId, paise));
        return;
      }
      const old = landedParts(l);
      s.save("inv_transfer_lines", { landed_paise: l.landed_paise + paise }, l);
      const row = s.find("inv_transfer_lines", l.id),
        now = landedParts(row),
        paper = {
          docId: t.id,
          docNo: t.reference,
          movedOn: day,
          correctionId: eventId,
        };
      const part = l.received_milli
        ? revalue(g, {
            ...paper,
            lineId: l.id,
            docType: transferType,
            moveType: costMove,
            paise: now.good - old.good,
          })
        : { stockPaise: 0, effects: [] };
      if (now.damaged > old.damaged)
        raiseDamaged(g, {
          ...paper,
          storeId: t.to_store_id,
          itemId: l.to_item_id,
          correctionId: eventId + ":damaged",
          paise: now.damaged - old.damaged,
        });
      const stays = part.stockPaise + now.damaged - old.damaged;
      if (stays) moves.push(costEntry(s, t, l, item, eventId, stays));
      part.effects.forEach((e, n) => {
        // What went on without a work of its own stays on the receiving line.
        const place = e.move.wbs_code ? e.move : receivingPlace(l);
        moves.push(
          costIn(s, t.to_project_id, place, item, l.unit, {
            eventId: eventId + ":issued:" + n,
            amountPaise: e.paise,
            quantityMilli: 0,
          }),
        );
      });
      // A loss that was written off already takes its share too.
      if (l.short_settled === "WRITE_OFF" && now.short > old.short)
        moves.push(
          costIn(s, t.project_id, l, s.find("mdm_items", l.item_id), l.unit, {
            eventId: eventId + ":lost",
            amountPaise: now.short - old.short,
            quantityMilli: 0,
          }),
        );
    });
    s.save(
      "inv_transfers",
      { cost_paise: total },
      s.find("inv_transfers", t.id),
    );
    emit(deps, actor, "inv.transfer.received", {
      projectId: t.to_project_id,
      docNo: t.reference,
      docId: t.id,
      fromProjectId: t.project_id,
      moves,
      releases,
    });
    return oneTransfer(deps, actor, t.id);
  });
}
// ---------- approval ----------
const placesOf = (deps) => (d) => {
  const t = store(deps, { companyId: d.company_id }).find(
    "inv_transfers",
    d.doc_id,
  );
  return t ? [t.project_id, t.to_project_id] : [d.project_id];
};
export const transferResolver = (deps) => ({
  chain: transferType,
  // Each Project Manager decides for the own project.
  places: placesOf(deps),
  placeOf(d, step) {
    const [from, to] = placesOf(deps)(d);
    return step.code === "PMFROM" ? from : step.code === "PMTO" ? to : null;
  },
  submitContext(actor, projectId, docId) {
    const t = store(deps, actor).find("inv_transfers", docId),
      between = t.project_id !== t.to_project_id;
    return {
      betweenProjects: between,
      betweenPaise: between ? t.amount_paise : 0,
    };
  },
  card(d) {
    const { s } = cardScope(deps, d),
      t = s.find("inv_transfers", d.doc_id);
    return {
      vendor:
        s.find("inv_stores", t.from_store_id).name +
        " → " +
        s.find("inv_stores", t.to_store_id).name,
      amountPaise: t.amount_paise,
      note: t.reason,
      link: cardLink(transfersPath, d),
    };
  },
  withdrawReturned: true,
  canView(a, id) {
    const t = valid(id) && store(deps, a).find("inv_transfers", id);
    return (
      !!t &&
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      [t.project_id, t.to_project_id].some((projectId) =>
        can(a, storesHome, { projectId }),
      )
    );
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      t = s.find("inv_transfers", d.doc_id);
    return {
      transfer: [
        t.reference,
        t.from_store_id,
        t.to_store_id,
        transferLines(s, t.id).map((l) => [
          l.item_id,
          l.to_wbs_code,
          l.quantity_milli,
        ]),
      ],
    };
  },
  // The budget may have moved since the request. It is asked again before the
  // receiving Project Manager agrees.
  beforeAction(actor, d, task, action) {
    if (action !== "approve") return;
    const s = store(deps, actor),
      t = s.find("inv_transfers", d.doc_id);
    if (task.place !== t.to_project_id) return;
    const g = { deps, actor, s, projectId: t.to_project_id },
      lines = transferLines(s, t.id);
    askLines(
      g,
      lines.map((l) => ({
        toWbsCode: l.to_wbs_code,
        toItem: s.find("mdm_items", l.to_item_id),
        milli: l.quantity_milli,
        unit: l.unit,
      })),
    ).forEach(({ asked }, i) =>
      s.save(
        "inv_transfer_lines",
        { gate_result: asked.result, gate_words: asked.words },
        lines[i],
      ),
    );
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      t = s.find("inv_transfers", d.doc_id);
    if (t.state !== d.status && !["DISPATCHED", "RECEIVED"].includes(t.state))
      s.save("inv_transfers", { state: d.status }, t);
  },
});
// ---------- photos ----------
const filesOf = (deps, project) => (actor, id) => {
  const t = valid(id) && store(deps, actor).find("inv_transfers", id);
  if (!t) return null;
  return {
    projectId: t[project],
    canView: [t.project_id, t.to_project_id].some((projectId) =>
      can(actor, storesHome, { projectId }),
    ),
    canAttach: can(actor, transferCreate, { projectId: t[project] }),
  };
};
export const dispatchFiles = (deps) => filesOf(deps, "project_id");
export const arrivalFiles = (deps) => filesOf(deps, "to_project_id");
