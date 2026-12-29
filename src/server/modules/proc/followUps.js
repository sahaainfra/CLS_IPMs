import { defineEvent, on } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { validLimit } from "../rmc/weights.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import {
  amendFlag as flag,
  deliveryStates,
  followUpEdit,
  orderView,
  receiptTolerance,
} from "../../../shared/procurement.js";
import { nameOf, orderScope, schedulesOf } from "./orders.js";
import { chooseProject, procScope } from "./service.js";
import { quantity } from "../inv/service.js";
const live = ["APPROVED", "ISSUED"],
  storesNote = "Filled by Stores (Step 16)",
  billsNote = "Filled by vendor bills (Step 22)";
const days = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
// One word for a delivery. What the vendor brought is no longer late.
export function deliveryState(row, day) {
  if (row.received_milli >= row.quantity_milli) return { state: "RECEIVED" };
  // The load came, but less than ordered. The rest stays open.
  if (
    row.short_milli &&
    row.received_milli + row.short_milli >= row.quantity_milli
  )
    return { state: "SHORT", shortMilli: row.short_milli };
  if (row.vendor_milli >= row.quantity_milli) return { state: "VENDOR" };
  if (row.due_on < day)
    return { state: "LATE", lateDays: days(row.due_on, day) };
  if (row.received_milli) return { state: "PART" };
  return { state: row.due_on === day ? "TODAY" : "DUE" };
}
export const deliveryWord = ({ state, shortMilli }, unit) =>
  deliveryStates[state] +
  (state === "SHORT" ? " " + quantity(shortMilli) + " " + unit : "");
const linesOf = (g, orderId) =>
  g.s.all(
    "SELECT * FROM proc_order_lines WHERE company_id=? AND order_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    g.s.c,
    orderId,
  );
const posted = (g, kind) =>
  !!g.s.one(
    "SELECT 1 FROM proc_order_movements WHERE company_id=? AND kind=? AND deleted_at IS NULL LIMIT 1",
    g.s.c,
    kind,
  );
// Until Stores posts, a figure that nobody entered is not known.
const received = (row, known) =>
  known || row.received_milli ? row.received_milli : null;
const callsOf = (g, orderId) =>
  g.s
    .all(
      `SELECT f.*,u.name FROM proc_followups f JOIN iam_users u ON u.id=f.followed_by
       WHERE f.company_id=? AND f.order_id=? AND f.deleted_at IS NULL ORDER BY f.followed_on DESC,f.created_at DESC,f.rowid DESC`,
      g.s.c,
      orderId,
    )
    .map((f) => ({
      id: f.id,
      scheduleId: f.schedule_id,
      by: f.name,
      on: f.followed_on,
      note: f.note,
      promisedOn: f.promised_on,
    }));
export function listFollowUps(
  deps,
  actor,
  { projectId = "all", from = "", to = "" } = {},
) {
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, projectId, orderView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Procurement access denied");
  check(
    [from, to].every((d) => !d || date(d)) && (!from || !to || from <= to),
    422,
    "Check the dates",
  );
  const day = today(deps),
    calls = new Map();
  const rows = chosen.flatMap(({ code }) => {
    const g = procScope(deps, actor, code, orderView, flag),
      edit = can(actor, followUpEdit, { projectId: code }),
      known = posted(g, "RECEIPT");
    return g.s
      .all(
        `SELECT s.*,o.id AS order_id,o.reference,o.type,l.unit,coalesce(i.name,l.description) AS item,p.name AS vendor,p.details
         FROM proc_order_schedules s JOIN proc_order_lines l ON l.id=s.order_line_id JOIN proc_orders o ON o.id=l.order_id
         JOIN mdm_catalog p ON p.id=o.vendor_id LEFT JOIN mdm_items i ON i.id=l.item_id
         WHERE s.company_id=? AND s.project_id=? AND s.deleted_at IS NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL
         AND ((s.state IN ('OPEN','PART') AND o.state IN ('APPROVED','ISSUED')) OR (s.state='RECEIVED' AND o.state IN ('APPROVED','ISSUED','CLOSED')))
         AND s.due_on BETWEEN ? AND ? ORDER BY s.due_on,o.reference,l.position`,
        g.s.c,
        code,
        from || "0000",
        to || "9999",
      )
      .map((r) => {
        if (!calls.has(r.order_id))
          calls.set(r.order_id, callsOf(g, r.order_id));
        const word = deliveryState(r, day),
          { state, lateDays = 0 } = word;
        return {
          id: r.id,
          orderId: r.order_id,
          reference: r.reference,
          type: r.type,
          project: code,
          vendor: r.vendor,
          phone: edit ? JSON.parse(r.details).phone || null : null,
          item: r.item,
          unit: r.unit,
          dueOn: r.due_on,
          quantityMilli: r.quantity_milli,
          vendorMilli: r.vendor_milli,
          receivedMilli: received(r, known),
          state,
          label: deliveryWord(word, r.unit),
          lateDays,
          soon: r.due_on >= day && r.due_on <= offset(day, 6),
          last:
            calls
              .get(r.order_id)
              .find((f) => !f.scheduleId || f.scheduleId === r.id) ?? null,
          canLog: edit && state !== "RECEIVED",
        };
      });
  });
  rows.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const count = (test) => rows.filter(test).length;
  return {
    projects,
    asOf: day,
    receivedNote: rows.some((r) => r.receivedMilli === null)
      ? "Comes with Stores (Step 16)"
      : null,
    counts: {
      LATE: count((r) => r.state === "LATE"),
      WEEK: count((r) => r.soon && ["DUE", "TODAY"].includes(r.state)),
      VENDOR: count((r) => r.state === "VENDOR"),
      RECEIVED: count((r) => r.state === "RECEIVED"),
    },
    rows,
  };
}
const milliOf = (v) => {
  const m = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(String(v).trim());
  check(m, 422, "Check the quantity");
  return Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0"));
};
// A call to the vendor. The quantity is all that the vendor brought of this
// delivery so far.
export function logFollowUp(deps, actor, id, b) {
  const { g, order } = orderScope(deps, actor, id, followUpEdit, flag);
  check(live.includes(order.state), 409, "This order is not open");
  check(valid(b?.note) && b.note.trim().length <= 500, 422, "Write a note");
  check(
    !b.promisedDate || date(b.promisedDate),
    422,
    "Check the promised date",
  );
  check(
    !b.promisedDate || b.promisedDate >= today(deps),
    422,
    "The promised date is over already",
  );
  const lines = linesOf(g, order.id),
    row = b.scheduleId
      ? lines
          .flatMap((l) => schedulesOf(g, l.id))
          .find((s) => s.id === b.scheduleId)
      : null,
    asked = ![undefined, null, ""].includes(b.vendorDeliveredQty);
  check(!b.scheduleId || row, 422, "Choose a delivery of this order");
  check(!asked || row, 422, "Choose the delivery that came");
  check(
    !row || ["OPEN", "PART"].includes(row.state),
    409,
    "This delivery is complete already",
  );
  return atomic(deps.db, () => {
    if (asked) {
      const milli = milliOf(b.vendorDeliveredQty);
      check(
        milli >= row.received_milli,
        422,
        "More than this is received already",
      );
      check(
        milli <= mostOf(g, row.quantity_milli),
        422,
        "This is more than the delivery and its tolerance",
      );
      if (milli !== row.vendor_milli)
        g.s.save("proc_order_schedules", { vendor_milli: milli }, row);
    }
    return {
      id: g.s.save("proc_followups", {
        project_id: g.projectId,
        order_id: order.id,
        schedule_id: row?.id ?? null,
        followed_on: today(deps),
        followed_by: g.s.me,
        note: b.note.trim(),
        promised_on: b.promisedDate || null,
      }),
    };
  });
}
export function tolerance(g) {
  const v = g.s.one(
    "SELECT setting_value v FROM core_parameters WHERE company_id=? AND project_id=? AND code=? AND state='Live' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    receiptTolerance,
  )?.v;
  return validLimit(v) ? Number(v) : 2;
}
export const mostOf = (g, milli) =>
  Math.floor((milli * Math.round(100000 + tolerance(g) * 1000)) / 100000);
// What a goods receipt may still take from each delivery.
export function receivable(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderView, flag),
    known = posted(g, "RECEIPT"),
    open = live.includes(order.state);
  return {
    orderId: order.id,
    reference: order.reference,
    open,
    tolerancePercent: tolerance(g),
    note: known ? null : storesNote,
    followUps: callsOf(g, order.id),
    lines: linesOf(g, order.id).flatMap((l) =>
      schedulesOf(g, l.id).map((s) => {
        const still = open && ["OPEN", "PART"].includes(s.state),
          left = (most) => (still ? Math.max(0, most - s.received_milli) : 0);
        return {
          scheduleId: s.id,
          orderLineId: l.id,
          item: nameOf(g, l),
          unit: l.unit,
          dueOn: s.due_on,
          ...deliveryState(s, today(deps)),
          label: deliveryWord(deliveryState(s, today(deps)), l.unit),
          quantityMilli: s.quantity_milli,
          vendorMilli: s.vendor_milli,
          receivedMilli: received(s, known),
          openMilli: left(s.quantity_milli),
          mostMilli: left(mostOf(g, s.quantity_milli)),
        };
      }),
    ),
  };
}
// Ordered, received and billed, side by side for the three-way match.
export function threeWay(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderView, flag),
    stores = posted(g, "RECEIPT"),
    bills = posted(g, "BILL");
  return {
    orderId: order.id,
    reference: order.reference,
    note: [!stores && storesNote, !bills && billsNote].filter(Boolean),
    lines: linesOf(g, order.id).map((l) => {
      const paid = g.s.one(
        "SELECT coalesce(sum(quantity_milli),0) milli,coalesce(sum(amount_paise),0) paise FROM proc_order_movements WHERE company_id=? AND order_line_id=? AND kind='BILL' AND deleted_at IS NULL",
        g.s.c,
        l.id,
      );
      return {
        id: l.id,
        item: nameOf(g, l),
        unit: l.unit,
        orderedMilli: l.quantity_milli,
        ratePaise: l.rate_paise,
        receivedMilli: received(l, stores),
        billedMilli: bills ? l.billed_milli : null,
        billedRatePaise: paid.milli
          ? Math.round((paid.paise * 1000) / paid.milli)
          : null,
      };
    }),
  };
}
// Stores and vendor bills only post their events. Each counts once.
function moved(kind, keyOf) {
  return (p, actor, deps) => {
    // Material without an order is not ours.
    if (!p.orderLineId) return;
    const s = store(deps, actor),
      g = { deps, actor, s, projectId: p.projectId },
      line = s.find("proc_order_lines", p.orderLineId),
      key = keyOf(p);
    check(
      line &&
        line.project_id === p.projectId &&
        can(actor, "ui.home.view", { projectId: p.projectId }),
      403,
      "Project denied",
    );
    check(
      [key, p.docNo].every(valid) &&
        Number.isSafeInteger(p.quantityMilli) &&
        p.quantityMilli > 0 &&
        Number.isSafeInteger(p.amountPaise ?? 0) &&
        (p.amountPaise ?? 0) >= 0,
      422,
      "Check the quantity of the event",
    );
    const prior = s.one(
      "SELECT * FROM proc_order_movements WHERE company_id=? AND event_key=?",
      s.c,
      key,
    );
    if (prior) {
      check(
        prior.order_line_id === line.id &&
          prior.quantity_milli === p.quantityMilli,
        409,
        "Event changed",
      );
      return;
    }
    const order = s.find("proc_orders", line.order_id),
      receipt = kind === "RECEIPT";
    // A bill may come after the order is closed. Goods may not.
    check(
      [...live, ...(receipt ? [] : ["CLOSED"])].includes(order.state),
      409,
      "This order is not open",
    );
    const rows = receipt ? schedulesOf(g, line.id) : [],
      named = p.scheduleId && rows.find((r) => r.id === p.scheduleId);
    check(
      !receipt || !p.scheduleId || named,
      422,
      "Choose a delivery of this order",
    );
    s.save("proc_order_movements", {
      project_id: p.projectId,
      order_line_id: line.id,
      schedule_id: named?.id ?? null,
      kind,
      event_key: key,
      doc_no: p.docNo,
      quantity_milli: p.quantityMilli,
      amount_paise: p.amountPaise ?? 0,
      moved_on: today(deps),
    });
    const column = receipt ? "received_milli" : "billed_milli";
    s.save(
      "proc_order_lines",
      { [column]: line[column] + p.quantityMilli },
      line,
    );
    if (receipt)
      fill(g, named ? [named] : rows, p.quantityMilli, p.shortMilli ?? 0);
  };
}
// Without a named delivery the oldest one is filled first. What is more than
// all of them stays on the last.
function fill(g, rows, quantityMilli, shortMilli) {
  let left = quantityMilli;
  const open = rows.filter((r) => ["OPEN", "PART"].includes(r.state)),
    all = open.length ? open : rows.slice(-1);
  for (const [i, r] of all.entries()) {
    const take =
      i === all.length - 1
        ? left
        : Math.min(left, r.quantity_milli - r.received_milli);
    if (!take) continue;
    left -= take;
    const milli = r.received_milli + take;
    g.s.save(
      "proc_order_schedules",
      {
        received_milli: milli,
        // What came short stays open until the vendor brings it.
        short_milli: Math.min(
          Math.max(0, r.quantity_milli - milli),
          shortMilli || Math.max(0, r.short_milli - take),
        ),
        state: milli >= r.quantity_milli ? "RECEIVED" : "PART",
      },
      r,
    );
  }
}
// The ledger reads these events too. Whichever file comes first defines them.
defineEvent("inv.grn.posted", { module: "inv" });
defineEvent("bill.vendor.posted", { module: "bill" });
// The bill of material that came with a receipt: only its quantity on the order.
// Its cost is in the budget since the receipt.
defineEvent("ap.line.billed", { module: "ap" });
defineEvent("inv.grn.value_replaced", {
  module: "inv",
  fields: ["projectId", "docNo", "eventId", "consumes"],
});
defineEvent("inv.grn.order_linked", {
  module: "inv",
  fields: ["projectId", "linkId", "docNo"],
});
on(
  "inv.grn.posted",
  moved("RECEIPT", (p) => p.eventId),
);
on(
  "inv.grn.order_linked",
  moved("RECEIPT", (p) => p.linkId && "link:" + p.linkId),
);
on(
  "bill.vendor.posted",
  moved("BILL", (p) => p.eventId),
);
on(
  "ap.line.billed",
  moved("BILL", (p) => p.eventId),
);
// A wrong link is undone: what it added to the order goes off again, from the
// last delivery first.
on("inv.grn.value_replaced", (p, actor, deps) => {
  if (!p.linkId) return;
  const s = store(deps, actor),
    move = s.one(
      "SELECT * FROM proc_order_movements WHERE company_id=? AND event_key=? AND deleted_at IS NULL",
      s.c,
      "link:" + p.linkId,
    );
  if (!move) return;
  const line = s.find("proc_order_lines", move.order_line_id);
  s.save("proc_order_movements", { deleted_at: instant(deps) }, move);
  s.save(
    "proc_order_lines",
    { received_milli: line.received_milli - move.quantity_milli },
    line,
  );
  let left = move.quantity_milli;
  for (const r of schedulesOf({ s }, line.id).reverse()) {
    const back = Math.min(left, r.received_milli),
      milli = r.received_milli - back;
    if (!back) continue;
    left -= back;
    s.save(
      "proc_order_schedules",
      { received_milli: milli, state: milli ? "PART" : "OPEN" },
      r,
    );
  }
});
