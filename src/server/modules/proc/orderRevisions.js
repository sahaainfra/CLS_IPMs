import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { revisions } from "../../platform/revisions/index.js";
import {
  changes,
  register,
  snapshot,
} from "../../platform/revisions/repository.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  amendFlag as flag,
  landedRate,
  orderAmend,
  orderClose,
  orderFormat,
  orderStates,
  orderType,
  orderView,
  ordersPath,
  releaseType,
  revisionType,
} from "../../../shared/procurement.js";
import { entries } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { cardScope } from "./cards.js";
import { askIncrease, orderLines } from "./gate.js";
import { workLine, workOf } from "./hire.js";
import {
  checkSchedule,
  extraTaxable,
  itemReady,
  lineOf,
  newLines,
  nameOf,
  oneOrder,
  orderScope,
  planOrdered,
  positive,
  ratesOf,
  routeOf,
  schedulesOf,
  sum,
  taxOf,
  taxerOf,
  termOf,
  termsOf,
  vendorReady,
} from "./orders.js";
import {
  cardTerms,
  changedTerms,
  copyTerms,
  mustHaveValues,
  refreshTerms,
  rowsOf,
  signedTerms,
  termsContext,
  termsInForce,
} from "./orderTerms.js";
import { budgetInForce, protocolOf } from "./service.js";
// An approved order never changes in place. An amendment keeps its figures here
// until it is approved, and a short close or a cancellation what it gives back.
const live = ["APPROVED", "ISSUED"],
  editable = ["DRAFT", "RETURNED"],
  open = [...editable, "SUBMITTED"];
const heads = [
  "payment_term_id",
  "price_basis",
  "delivery_term",
  "terms",
  "ld_week_bp",
  "ld_cap_bp",
  "warranty_months",
];
const columns = [
  "id",
  "position",
  "indent_line_id",
  "comparison_line_id",
  "wbs_code",
  "budget_line_id",
  "item_id",
  "description",
  "cost_code",
  "quantity_milli",
  "unit",
  "rate_paise",
  "freight_paise",
  "taxable_paise",
  "gst_code",
  "cgst_paise",
  "sgst_paise",
  "igst_paise",
  "hire_from",
  "hire_to",
  "hire_unit",
  "hire_terms",
];
const pick = (row, keys) =>
  Object.fromEntries(keys.map((k) => [k, row[k] ?? null]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const revisionsOf = (g, orderId) =>
  g.s.all(
    "SELECT * FROM proc_order_revisions WHERE company_id=? AND order_id=? AND deleted_at IS NULL ORDER BY created_at,rowid",
    g.s.c,
    orderId,
  );
export const openRevision = (g, orderId) =>
  revisionsOf(g, orderId).find((r) => open.includes(r.state));
// "Rev 1", "Short close" or "Cancellation".
export const titleOf = (r) =>
  ({ CLOSE: "Short close", CANCEL: "Cancellation" })[r.kind] ??
  "Rev " + r.rev_no;
const dataOf = (g, order) => ({
  head: pick(order, heads),
  lines: orderLines(g, order.id).map((l) => ({
    ...pick(l, columns),
    schedule: schedulesOf(g, l.id).map((x) => ({
      dueOn: x.due_on,
      quantityMilli: x.quantity_milli,
    })),
  })),
});
// What has come: received in the store, or delivered as the vendor told.
export function deliveredOf(g, line) {
  const rows = schedulesOf(g, line.id);
  return Math.max(
    line.received_milli,
    sum(rows, "received_milli"),
    sum(rows, "vendor_milli"),
  );
}
// What the revision service keeps and compares.
function told(g, order, data, rev) {
  const term =
    data.head.payment_term_id &&
    g.s.find("mdm_payment_terms", data.head.payment_term_id);
  return {
    projectId: order.project_id,
    amount: sum(data.lines, "taxable_paise"),
    summary: {
      docNo: order.reference + (rev ? " · " + titleOf(rev) : ""),
      totalPaise: data.lines.reduce(
        (n, l) => n + l.taxable_paise + taxOf(l),
        0,
      ),
      paymentTerm: term?.name ?? null,
      priceBasis: data.head.price_basis,
      deliveryTerm: data.head.delivery_term,
      terms: data.head.terms,
    },
    lines: data.lines.map((l) => ({
      lineKey: "Line " + (l.position + 1),
      name: nameOf(g, l),
      wbsCode: l.wbs_code,
      unit: l.unit,
      quantityMilli: l.quantity_milli,
      ratePaise: landedRate({
        ratePaise: l.rate_paise,
        freightPaise: l.freight_paise,
      }),
      gstCode: l.gst_code,
      schedule: l.schedule,
      ...(l.hire_terms && {
        ...workOf(l),
        startDate: l.hire_from,
        endDate: l.hire_to,
      }),
      amount: l.taxable_paise,
    })),
  };
}
const scopeOf = (deps, actor, r) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId: r.project_id,
});
export function revisionOwner(deps) {
  const found = (a, id) => {
    const s = store(deps, a),
      rev = valid(id) && s.find("proc_order_revisions", id),
      order = s.find("proc_orders", rev ? rev.order_id : id);
    return { s, rev, order: order?.type === "OPENING" ? null : order };
  };
  const view = (a, id) => {
    const { order } = found(a, id);
    return !!order && can(a, orderView, { projectId: order.project_id });
  };
  return {
    reasons: [
      "QTY_CHANGE",
      "RATE_CHANGE",
      "DATE_CHANGE",
      "TERMS_CHANGE",
      "NEW_ITEM",
    ],
    canViewType: (a) =>
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      can(a, orderView),
    canView: view,
    canRevise: (a, id) =>
      view(a, id) &&
      can(a, orderAmend, { projectId: found(a, id).order.project_id }),
    snapshot(a, id) {
      const { rev, order } = found(a, id),
        g = scopeOf(deps, a, order);
      return told(g, order, rev ? JSON.parse(rev.data) : dataOf(g, order), rev);
    },
  };
}
// The first approval of an order is its Rev 0.
export function keepBaseline(g, order, instance) {
  if (!isEnabled(g.deps.db, "ff.core.revisions", g.deps.config.mode, g.s.c))
    return;
  const book = register(g.deps.db, g.actor, instant(g.deps));
  if (book.list(revisionType, order.id).length) return;
  const first =
    instance ??
    g.s.one(
      "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND status='APPROVED' AND deleted_at IS NULL",
      g.s.c,
      order.route,
      order.id,
    );
  check(first, 409, "The first approval of this order is missing");
  book.capture(
    null,
    {
      entity_type: revisionType,
      entity_key: order.id,
      record_id: order.id,
      project_id: order.project_id,
      rev_no: 0,
      reason_type: "OTHER",
      reason: "Baseline",
      workflow_instance_id: first.id,
      status: "APPROVED_IN_FORCE",
      approved_at: instance ? instant(g.deps) : first.updated_at,
      created_by: order.created_by,
    },
    snapshot(revisionOwner(g.deps), g.actor, order.id, order.project_id),
  );
}
const coreOf = (g, rev) =>
  g.s.one(
    "SELECT * FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=? AND deleted_at IS NULL",
    g.s.c,
    revisionType,
    rev.id,
  );
// An order that is in force and has nothing open.
function inForce(deps, actor, id, right) {
  const { g, order } = orderScope(deps, actor, id, right, flag);
  check(live.includes(order.state), 409, "Only an approved order can change");
  const rev = openRevision(g, order.id);
  check(!rev, 409, rev && titleOf(rev) + " is already open");
  return { g, order };
}
export function amendOrder(deps, actor, id, b, key) {
  const { g, order } = inForce(deps, actor, id, orderAmend);
  return atomic(deps.db, () => {
    keepBaseline(g, order);
    const rows = register(deps.db, actor, instant(deps)).list(
        revisionType,
        order.id,
      ),
      data = dataOf(g, order),
      recordId = g.s.save("proc_order_revisions", {
        project_id: g.projectId,
        order_id: order.id,
        kind: "AMEND",
        rev_no: rows[0].rev_no + 1,
        reason_type: String(b?.reasonType ?? ""),
        reason: String(b?.reason ?? "").trim(),
        route: releaseType,
        amount_paise: order.amount_paise,
        data: JSON.stringify(data),
      });
    copyTerms(g, order, g.s.find("proc_order_revisions", recordId));
    revisions(deps).openRevision(
      actor,
      {
        entityType: revisionType,
        entityKey: order.id,
        recordId,
        projectId: g.projectId,
        reasonType: b?.reasonType,
        reason: b?.reason,
      },
      key,
    );
    return oneOrder(deps, actor, order.id);
  });
}
// The open amendment of an order that is changed or sent by its maker.
export function changing(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderAmend, flag),
    rev = openRevision(g, order.id);
  check(
    rev?.kind === "AMEND",
    409,
    "An approved order changes only through a revision",
  );
  check(
    rev.created_by === g.s.me,
    403,
    "Only the person who opened the revision can change it",
  );
  check(editable.includes(rev.state), 409, titleOf(rev) + " is on its way");
  return { g, order, rev };
}
// Works out the value, the tax, the way and the budget's word of an amendment.
function weigh(g, order, data, rev) {
  const before = dataOf(g, order),
    old = new Map(before.lines.map((l) => [l.id, l])),
    { tax } = taxerOf(g, order.vendor_id, today(g.deps));
  const lines = data.lines.map((l) => {
    const was = old.get(l.id),
      taxable_paise = extraTaxable(l);
    // A line that keeps its value keeps the tax it was ordered with.
    if (was?.taxable_paise === taxable_paise && was.gst_code === l.gst_code)
      return { ...l, ...pick(was, columns.slice(13, 18)) };
    const t = tax(l.gst_code, taxable_paise);
    return {
      ...l,
      taxable_paise,
      gst_code: t.gst_code,
      cgst_paise: t.cgst,
      sgst_paise: t.sgst,
      igst_paise: t.igst,
    };
  });
  // The line of the budget may move with a budget revision by itself.
  const plain = (d) => ({
    head: pick(d.head, heads),
    lines: d.lines.map(({ schedule, budget_line_id, cost_code, ...l }) => l),
  });
  const next = { ...data, lines },
    asked = askIncrease(g, before.lines, lines),
    worst = hardest(asked),
    amount_paise = sum(lines, "taxable_paise");
  return {
    data: next,
    asked,
    fields: {
      data: JSON.stringify(next),
      amount_paise,
      change_paise: amount_paise - order.amount_paise,
      // Other dates alone, or figures inside the statement, are only released.
      route:
        same(plain(before), plain(next)) && !termChanges(g, order, rev).length
        ? releaseType
        : routeOf(g, { ...order, state: "APPROVED" }, lines),
      gate_result: worst.gate_result,
      gate_words: worst.gate_words,
    },
  };
}
const termChanges = (g, order, rev) =>
  changedTerms(termsInForce(g, order), rowsOf(g, order.id, rev.id));
export function changeRevision(deps, actor, id, b, key) {
  const { g, order, rev } = changing(deps, actor, id);
  check(b?.version === rev.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const data = JSON.parse(rev.data),
      { lines: budget } = budgetInForce(g),
      first = new Map(orderLines(g, order.id).map((l) => [l.id, l]));
    check(
      Array.isArray(b.lines) &&
        b.lines.length <= 200 &&
        [...first.keys()].every((x) => b.lines.some((l) => l?.id === x)) &&
        b.lines.every(
          (l) =>
            !l?.id ||
            (data.lines.some((x) => x.id === l.id) &&
              b.lines.filter((x) => x.id === l.id).length === 1),
        ),
      422,
      "Line unavailable",
    );
    const kept = b.lines
      .filter((l) => l.id)
      .map((next) => {
        const l = data.lines.find((x) => x.id === next.id),
          was = first.get(l.id);
        if (order.type !== "PO")
          return pick(
            {
              ...l,
              ...workLine(
                g,
                order.type,
                { ...next, wbsCode: l.wbs_code, resource: l.description },
                budget,
              ),
              gst_code: next.gstCode || l.gst_code,
            },
            columns,
          );
        const quantity_milli = positive(next.quantityMilli, "Enter a quantity");
        checkSchedule(
          g,
          quantity_milli,
          next.schedule,
          l.schedule.map((x) => x.dueOn),
        );
        if (was) stillCovers(g, was, quantity_milli, next.schedule);
        return {
          ...l,
          quantity_milli,
          ...ratesOf(next),
          gst_code: next.gstCode || l.gst_code,
          schedule: next.schedule.map(({ dueOn, quantityMilli }) => ({
            dueOn,
            quantityMilli,
          })),
        };
      });
    const added = newLines(
      g,
      order,
      b.lines.filter((l) => !l.id),
      1 + Math.max(...kept.map((l) => l.position)),
      kept.map((l) => l.indent_line_id),
    ).map((l) => ({ ...pick(l, columns), schedule: l.schedule ?? [] }));
    const head = {
      ...data.head,
      payment_term_id: termOf(g, order.type, b.paymentTermId)?.id ?? null,
      ...termsOf(b, order.type),
    };
    refreshTerms(g, order, head, rowsOf(g, order.id, rev.id));
    const { fields } = weigh(
      g,
      order,
      { ...data, head: pick(head, heads), lines: [...kept, ...added] },
      rev,
    );
    const reasonType = b.reasonType ?? rev.reason_type,
      reason = String(b.reason ?? rev.reason).trim();
    g.s.save(
      "proc_order_revisions",
      { ...fields, reason_type: reasonType, reason },
      rev,
    );
    revisions(deps).edit(actor, coreOf(g, rev).id, { reasonType, reason }, key);
    return oneOrder(deps, actor, order.id);
  });
}
// What was delivered stays in the quantity and in its delivery.
function stillCovers(g, line, milli, schedule) {
  const came = deliveredOf(g, line);
  check(
    milli >= came,
    422,
    (came / 1000).toFixed(3) + " " + line.unit + " is delivered already",
  );
  for (const x of schedulesOf(g, line.id)) {
    const got = Math.max(x.vendor_milli, x.received_milli);
    check(
      !got ||
        schedule.some((n) => n.dueOn === x.due_on && n.quantityMilli >= got),
      422,
      "A delivery that has come stays in the schedule",
    );
  }
}
const mustPass = (asked) => {
  const stopped = asked.find((l) => l.gate_result === "Blocked");
  check(!stopped, 409, stopped?.gate_words);
};
export function submitRevision(deps, actor, id, key) {
  const { g, order, rev } = changing(deps, actor, id);
  return atomic(deps.db, () => {
    const data = JSON.parse(rev.data);
    const { head, lines } = data;
    const terms = refreshTerms(g, order, head, rowsOf(g, order.id, rev.id));
    mustHaveValues(terms);
    check(
      !same(dataOf(g, order), { head: pick(head, heads), lines }) ||
        termChanges(g, order, rev).length > 0,
      422,
      "Change the order first: nothing differs from the one in force",
    );
    vendorReady(g, order.vendor_id);
    termOf(g, order.type, data.head.payment_term_id);
    for (const l of data.lines)
      if (order.type === "PO" || l.item_id) itemReady(g, l.item_id);
    const { fields, asked } = weigh(g, order, data, rev);
    mustPass(asked);
    check(fields.amount_paise > 0, 422, "Enter the rate");
    if (rev.state === "RETURNED") {
      check(
        rev.route === orderType || fields.route === releaseType,
        409,
        "This change needs more approvals than before. Withdraw " +
          titleOf(rev) +
          " and amend the order again",
      );
      fields.route = rev.route;
    }
    // An increase takes the free line of the purchase plan that asks for it.
    const planLines = data.planLines ?? [],
      first = new Map(orderLines(g, order.id).map((l) => [l.id, l]));
    for (const l of asked) {
      const more = l.quantity_milli - (first.get(l.id)?.quantity_milli ?? 0);
      if (more <= 0 || !l.now || (l.indent_line_id && !first.has(l.id)))
        continue;
      const line = g.s.one(
        `SELECT * FROM proc_purchase_plan_lines WHERE company_id=? AND project_id=? AND budget_line_id=? AND quantity_milli<=?
         AND indent_id IS NULL AND order_id IS NULL AND deleted_at IS NULL ORDER BY need_by,rowid LIMIT 1`,
        g.s.c,
        g.projectId,
        l.now.id,
        more,
      );
      if (!line) continue;
      planLines.push(line.id);
      g.s.save(
        "proc_purchase_plan_lines",
        { state: "ORDERED", order_id: order.id },
        line,
      );
    }
    fields.data = JSON.stringify({ ...JSON.parse(fields.data), planLines });
    g.s.save("proc_order_revisions", fields, rev);
    revisions(deps).submit(actor, coreOf(g, rev).id, key);
    return oneOrder(deps, actor, order.id);
  });
}
// The maker takes back a revision that is not decided.
export function dropRevision(deps, actor, id, key) {
  const { g, order } = orderScope(deps, actor, id, orderView, flag),
    rev = openRevision(g, order.id);
  check(rev, 409, "No revision is open");
  check(
    rev.created_by === g.s.me,
    403,
    "Only the person who opened the revision can change it",
  );
  return atomic(deps.db, () => {
    if (rev.kind !== "AMEND") {
      const { instanceId } = workflow(deps).protocol(actor, {
        docType: revisionType,
        docId: rev.id,
      });
      workflow(deps).transition(actor, instanceId, "withdraw", {}, key);
      return oneOrder(deps, actor, order.id);
    }
    revisions(deps).cancel(actor, coreOf(g, rev).id, key);
    // A draft was never sent, so no decision closes it.
    const now = g.s.find("proc_order_revisions", rev.id);
    if (now.state === "DRAFT")
      g.s.save("proc_order_revisions", { state: "WITHDRAWN" }, now);
    return oneOrder(deps, actor, order.id);
  });
}
// The commitment of each line that is still open on the ledger.
const committed = (g) =>
  new Map(
    entries(g).map((r) => [r.event_id, { paise: r.open, milli: r.openQty }]),
  );
// What ends when the order is closed or cancelled now.
export function ending(g, order, kind) {
  const all = committed(g);
  const lines = orderLines(g, order.id).map((l) => {
    const came = deliveredOf(g, l),
      milli = l.quantity_milli - came,
      held = all.get(l.event_id) ?? { paise: 0, milli: 0 };
    return {
      id: l.id,
      item: nameOf(g, l),
      unit: l.unit,
      came,
      milli,
      paise: !came
        ? held.paise
        : Math.min(
            held.paise,
            Math.round((l.taxable_paise * milli) / l.quantity_milli),
          ),
      heldMilli: Math.min(held.milli, milli),
    };
  });
  const came = lines.some((l) => l.came);
  return {
    lines,
    paise: sum(lines, "paise"),
    refused:
      kind === "CANCEL"
        ? came && "Part of the order is delivered. Use Short close for the rest"
        : !came
          ? "Nothing is delivered yet. Cancel the order instead"
          : !sum(lines, "milli") && "Everything is delivered",
  };
}
export function endOrder(deps, actor, id, kind, b, key) {
  const { g, order } = inForce(deps, actor, id, orderClose),
    reason = String(b?.reason ?? "").trim();
  check(
    reason.length >= 10 && reason.length <= 2000,
    422,
    "Give the reason in 10 letters or more",
  );
  const { refused, paise } = ending(g, order, kind);
  check(!refused, 409, refused);
  return atomic(deps.db, () => {
    const route = kind === "CANCEL" ? orderType : releaseType,
      amount = kind === "CANCEL" ? order.amount_paise : paise,
      docId = g.s.save("proc_order_revisions", {
        project_id: g.projectId,
        order_id: order.id,
        kind,
        reason,
        route,
        state: "SUBMITTED",
        amount_paise: amount,
        change_paise: -paise,
        data: "{}",
      });
    workflow(deps).submit(
      actor,
      {
        docType: revisionType,
        docId,
        docNo:
          order.reference +
          " · " +
          titleOf(g.s.find("proc_order_revisions", docId)),
        projectId: g.projectId,
        amount,
      },
      key,
    );
    return oneOrder(deps, actor, order.id);
  });
}
// What an order line took from its indent, by the names of its own events.
const takenOf = (g, line) =>
  g.s.one(
    "SELECT coalesce(sum(quantity_milli),0) AS milli,coalesce(sum(amount_paise),0) AS paise FROM bud_cost_entries WHERE company_id=? AND consumes=? AND kind='RELEASED' AND event_id LIKE ? AND deleted_at IS NULL",
    g.s.c,
    line.indent_line_id,
    line.id + "-indent%",
  );
const say = (g, order, name, fields) =>
  emit(g.deps, g.actor, name, {
    projectId: g.projectId,
    docNo: order.reference,
    ...fields,
  });
// Gives an indent line back what its order no longer brings.
function comeBack(g, order, rev, line, stays) {
  if (!line.indent_line_id) return;
  const taken = takenOf(g, line),
    milli = Math.max(0, taken.milli - stays);
  if (!milli) return;
  say(g, order, "proc.pr.consumed", {
    eventId: line.id + "-indent-" + rev.id,
    consumes: line.indent_line_id,
    quantityMilli: -milli,
    amountPaise: -(milli === taken.milli
      ? taken.paise
      : Math.round((taken.paise * milli) / taken.milli)),
  });
  const from = g.s.find("proc_indent_lines", line.indent_line_id);
  g.s.save(
    "proc_indent_lines",
    { ordered_milli: Math.max(0, from.ordered_milli - milli) },
    from,
  );
  const plan =
    from.plan_line_id &&
    g.s.find("proc_purchase_plan_lines", from.plan_line_id);
  if (plan?.order_id)
    g.s.save(
      "proc_purchase_plan_lines",
      { state: "INDENTED", order_id: null },
      plan,
    );
}
function freePlan(g, ids) {
  for (const id of ids) {
    const line = g.s.find("proc_purchase_plan_lines", id);
    if (line?.order_id)
      g.s.save(
        "proc_purchase_plan_lines",
        { state: "TO_INDENT", order_id: null },
        line,
      );
  }
}
function applyAmendment(g, order, rev) {
  const data = JSON.parse(rev.data),
    vendor = g.s.find("mdm_catalog", order.vendor_id).name,
    first = new Map(orderLines(g, order.id).map((l) => [l.id, l])),
    asked = askIncrease(g, [...first.values()], data.lines);
  mustPass(asked);
  for (const l of asked) {
    const { schedule, ...line } = data.lines.find((x) => x.id === l.id),
      was = first.get(l.id);
    if (l.release.milli) {
      say(g, order, "proc.pr.consumed", {
        eventId: l.id + "-indent" + (was ? "-" + rev.id : ""),
        consumes: l.indent_line_id,
        quantityMilli: l.release.milli,
        amountPaise: l.release.paise,
      });
      const from = g.s.find("proc_indent_lines", l.indent_line_id);
      g.s.save(
        "proc_indent_lines",
        { ordered_milli: from.ordered_milli + l.release.milli },
        from,
      );
    }
    const { id, ...fields } = line;
    if (!was) {
      g.s.save(
        "proc_order_lines",
        {
          ...fields,
          project_id: g.projectId,
          order_id: order.id,
          event_id: id,
        },
        null,
        id,
      );
      say(g, order, "proc.po.amended", {
        eventId: id,
        wbsCode: l.wbs_code,
        costCode: l.cost_code,
        budgetLine: l.now.id,
        item: l.item,
        vendor,
        quantityMilli: l.moreMilli,
        amountPaise: l.morePaise,
      });
      planOrdered(
        g,
        l.indent_line_id &&
          g.s.find("proc_indent_lines", l.indent_line_id).plan_line_id,
        order.id,
      );
    } else {
      if (!same(pick(was, columns), pick(line, columns)))
        g.s.save("proc_order_lines", fields, was);
      if (l.morePaise || l.moreMilli)
        say(g, order, "proc.po.amended", {
          eventId: l.id + "-" + rev.id,
          consumes: was.event_id,
          quantityMilli: l.moreMilli,
          amountPaise: l.morePaise,
        });
      if (l.quantity_milli < was.quantity_milli)
        comeBack(g, order, rev, was, l.quantity_milli);
    }
    putSchedule(g, l.id, schedule);
  }
  const head = Object.fromEntries(
    Object.entries(data.head).filter(([k, v]) => order[k] !== v),
  );
  g.s.save(
    "proc_orders",
    {
      ...head,
      amount_paise: rev.amount_paise,
      approved_paise: rev.amount_paise,
      revision: rev.rev_no,
    },
    g.s.find("proc_orders", order.id),
  );
}
// A delivery is known by its day, so what has come stays with it.
function putSchedule(g, lineId, rows) {
  const old = schedulesOf(g, lineId),
    kept = new Set();
  for (const r of rows) {
    const row = old.find((x) => x.due_on === r.dueOn && !kept.has(x.id));
    if (row) kept.add(row.id);
    if (row?.quantity_milli === r.quantityMilli) continue;
    g.s.save(
      "proc_order_schedules",
      {
        project_id: g.projectId,
        order_line_id: lineId,
        due_on: r.dueOn,
        quantity_milli: r.quantityMilli,
      },
      row,
    );
  }
  for (const x of old)
    if (!kept.has(x.id))
      g.s.save("proc_order_schedules", { deleted_at: instant(g.deps) }, x);
}
function applyEnd(g, order, rev) {
  const cancel = rev.kind === "CANCEL",
    { lines, refused } = ending(g, order, rev.kind);
  check(!refused, 409, refused);
  for (const l of lines) {
    const line = g.s.find("proc_order_lines", l.id);
    if (l.paise || l.heldMilli)
      say(g, order, cancel ? "proc.po.cancelled" : "proc.po.closed", {
        eventId: l.id + "-" + rev.id,
        consumes: line.event_id,
        quantityMilli: l.heldMilli,
        amountPaise: l.paise,
      });
    comeBack(g, order, rev, line, l.came);
    for (const x of schedulesOf(g, l.id))
      if (["OPEN", "PART"].includes(x.state))
        g.s.save(
          "proc_order_schedules",
          { state: cancel ? "CANCELLED" : "CLOSED" },
          x,
        );
  }
  if (cancel)
    freePlan(
      g,
      g.s
        .all(
          "SELECT id FROM proc_purchase_plan_lines WHERE company_id=? AND order_id=? AND indent_id IS NULL AND deleted_at IS NULL",
          g.s.c,
          order.id,
        )
        .map((x) => x.id),
    );
  g.s.save(
    "proc_orders",
    { state: cancel ? "CANCELLED" : "CLOSED" },
    g.s.find("proc_orders", order.id),
  );
}
export const revisionResolver = (deps) => {
  const found = (d) => {
    const s = store(deps, { companyId: d.company_id, userId: d.submitted_by }),
      rev = s.find("proc_order_revisions", d.doc_id);
    return { s, rev, order: s.find("proc_orders", rev.order_id) };
  };
  return {
    // The way is that of the change, not of the first order.
    chain: ({ docId }) =>
      deps.db
        .prepare("SELECT route FROM proc_order_revisions WHERE id=?")
        .get(docId)?.route,
    withdrawReturned: true,
    formatNo: (d) => orderFormat[found(d).order.type],
    printed(d) {
      const { rev, order } = found(d);
      return [
        rev.kind,
        rev.rev_no,
        order.vendor_id,
        JSON.parse(rev.data).head,
        JSON.parse(rev.data).lines,
        ...signedTerms({ s: found(d).s }, order.id, rev.id),
      ];
    },
    // The approval matrix reads whether the change leaves the library.
    submitContext(actor, projectId, id) {
      const g = { deps, actor, s: store(deps, actor), projectId },
        rev = g.s.find("proc_order_revisions", id);
      return rev.kind === "AMEND"
        ? termsContext(g, g.s.find("proc_orders", rev.order_id), rev)
        : {};
    },
    resubmitContext(actor, d) {
      return this.submitContext(actor, d.project_id, d.doc_id);
    },
    canView(a, id, projectId) {
      const s = store(deps, a),
        rev = valid(id) && s.find("proc_order_revisions", id);
      return (
        !!rev &&
        rev.project_id === projectId &&
        isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
        can(a, orderView, { projectId })
      );
    },
    card(d) {
      const { rev, order } = found(d),
        g = cardScope(deps, d),
        data = JSON.parse(rev.data);
      return {
        vendor: g.s.find("mdm_catalog", order.vendor_id).name,
        change: rev.kind,
        changePaise: rev.change_paise,
        amountPaise: rev.amount_paise,
        ...(data.lines && {
          totalPaise: data.lines.reduce(
            (n, l) => n + l.taxable_paise + taxOf(l),
            0,
          ),
        }),
        gateResult: rev.gate_result,
        gateWords: rev.gate_words,
        ...(rev.kind === "AMEND" && cardTerms(g, order, rev)),
        reason: rev.reason,
        link:
          ordersPath +
          "?" +
          new URLSearchParams({ id: order.id, project: d.project_id }),
      };
    },
    // The budget and the deliveries may have changed since the last step.
    beforeAction(actor, d, task, action) {
      if (action !== "approve" || d.submitted_by === actor.userId) return;
      const { rev, order } = found(d),
        g = scopeOf(deps, actor, d);
      if (rev.kind !== "AMEND") {
        const { refused } = ending(g, order, rev.kind);
        return check(!refused, 409, refused);
      }
      const { lines } = JSON.parse(rev.data);
      for (const was of orderLines(g, order.id)) {
        const l = lines.find((x) => x.id === was.id);
        stillCovers(g, was, l.quantity_milli, l.schedule);
      }
      mustPass(askIncrease(g, orderLines(g, order.id), lines));
    },
    onDecision(actor, d) {
      const g = scopeOf(deps, actor, d),
        rev = g.s.find("proc_order_revisions", d.doc_id);
      if (rev.state === d.status) return;
      const done = !["SUBMITTED", "RETURNED"].includes(d.status);
      g.s.save(
        "proc_order_revisions",
        { state: d.status, ...(done && { decided_on: today(deps) }) },
        rev,
      );
      const order = g.s.find("proc_orders", rev.order_id);
      if (d.status === "APPROVED")
        (rev.kind === "AMEND" ? applyAmendment : applyEnd)(g, order, rev);
      else if (done) freePlan(g, JSON.parse(rev.data).planLines ?? []);
    },
  };
};
// What the order page says of its changes.
export function changesOf(g, order) {
  const may = (right) => can(g.actor, right, { projectId: g.projectId });
  if (
    order.type === "OPENING" ||
    !isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c)
  )
    return { change: null, canAmend: false, canClose: false, canCancel: false };
  const rev = openRevision(g, order.id),
    free = live.includes(order.state) && !rev,
    end = (kind) => free && may(orderClose) && !ending(g, order, kind).refused;
  return {
    change: rev ? shown(g, order, rev) : null,
    canAmend: free && may(orderAmend) && may("core.revision.create"),
    canClose: end("CLOSE"),
    canCancel: end("CANCEL"),
  };
}
export function shown(g, order, rev) {
  const data = JSON.parse(rev.data),
    first = new Map(orderLines(g, order.id).map((l) => [l.id, l])),
    more = new Map();
  for (const l of data.lines ?? []) {
    const n = l.quantity_milli - (first.get(l.id)?.quantity_milli ?? 0);
    if (n) more.set(l.unit, (more.get(l.unit) ?? 0) + n);
  }
  return {
    id: rev.id,
    docType: revisionType,
    kind: rev.kind,
    title: titleOf(rev),
    version: rev.version,
    revNo: rev.rev_no,
    reasonType: rev.reason_type,
    reason: rev.reason,
    route: rev.route,
    state: rev.state,
    label: orderStates[rev.state],
    amountPaise: rev.amount_paise,
    changePaise: rev.change_paise,
    quantities: [...more].map(([unit, milli]) => ({ unit, milli })),
    gate: { result: rev.gate_result, words: rev.gate_words },
    waitingWith: protocolOf(g, revisionType, rev)?.waitingWith?.names ?? [],
    sent: rev.state !== "DRAFT",
    canEdit:
      rev.kind === "AMEND" &&
      editable.includes(rev.state) &&
      rev.created_by === g.s.me,
    canDrop: rev.created_by === g.s.me && editable.includes(rev.state),
    ...(data.lines && {
      paymentTermId: data.head.payment_term_id,
      priceBasis: data.head.price_basis,
      deliveryTerm: data.head.delivery_term,
      terms: data.head.terms,
      lines: data.lines.map((l) => lineOf(g, l)),
    }),
  };
}
export function orderRevisions(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderView, flag);
  return {
    reference: order.reference,
    entityKey: order.id,
    revisions: revisions(deps).history(actor, {
      entityType: revisionType,
      entityKey: order.id,
    }),
    // A short close and a cancellation are no revision, but part of the story.
    endings: revisionsOf(g, order.id)
      .filter((r) => r.kind !== "AMEND")
      .map((r) => ({
        id: r.id,
        title: titleOf(r),
        reason: r.reason,
        state: r.state,
        label: orderStates[r.state],
        paise: -r.change_paise,
        on: r.decided_on ?? r.created_at.slice(0, 10),
      })),
  };
}
export function compareOrder(deps, actor, id, { from, to } = {}) {
  const { g, order } = orderScope(deps, actor, id, orderView, flag),
    rows = register(deps.db, actor, instant(deps)).list(revisionType, order.id),
    at = (no) => rows.find((r) => String(r.rev_no) === String(no));
  check(rows.length > 1, 404, "This order has one revision only");
  const right = to === undefined ? rows[0] : at(to),
    left =
      from === undefined
        ? rows.find((r) => r.id === right?.parent_revision_id)
        : at(from);
  check(left && right, 422, "Choose two revisions of this order");
  const { lines, summary, totals } = revisions(deps).compare(actor, {
    a: left.id,
    b: right.id,
  });
  const head = (r) => JSON.parse(r.summary_json);
  // The rows of a revision: Rev 0 has those the order was made with.
  const clausesAt = (r) =>
    r.rev_no === 0
      ? rowsOf(g, order.id)
      : rowsOf(g, order.id, r.record_id);
  return {
    clauses: changedTerms(clausesAt(left), clausesAt(right)),
    from: left.rev_no,
    to: right.rev_no,
    revisions: rows.map((r) => r.rev_no),
    lines,
    // The totals and the terms, not the counts of the register.
    summary: summary.filter((x) =>
      [
        "amount",
        "totalPaise",
        "paymentTerm",
        "priceBasis",
        "deliveryTerm",
        "terms",
      ].includes(x.key),
    ),
    totals: {
      ...totals,
      fromPaise: head(left).amount,
      toPaise: head(right).amount,
      fromTotalPaise: head(left).totalPaise,
      toTotalPaise: head(right).totalPaise,
    },
  };
}
// What a short close or a cancellation would give back now.
export function orderEnding(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderView, flag);
  return Object.fromEntries(
    ["CLOSE", "CANCEL"].map((kind) => [kind, ending(g, order, kind)]),
  );
}
// The open amendments of a project, with what the budget says of them now.
export const openAmendments = (g) =>
  g.s
    .all(
      "SELECT r.* FROM proc_order_revisions r JOIN proc_orders o ON o.id=r.order_id WHERE r.company_id=? AND r.project_id=? AND r.kind='AMEND' AND r.state IN ('DRAFT','RETURNED','SUBMITTED') AND r.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY r.created_at,r.rowid",
      g.s.c,
      g.projectId,
    )
    .map((rev) => ({
      rev,
      asked: askIncrease(
        g,
        orderLines(g, rev.order_id),
        JSON.parse(rev.data).lines,
      ),
    }));
const hardest = (asked) =>
  asked.find((l) => l.gate_result === "Blocked") ??
  asked.find((l) => l.gate_result === "Warning") ??
  // The word of an increase says more than that of a line without one.
  asked.find((l) => l.answer) ??
  asked[0];
// After a budget revision an open amendment has a new word too.
export function askOpenRevisions(g) {
  for (const { rev, asked } of openAmendments(g)) {
    const { gate_result, gate_words } = hardest(asked);
    if (rev.gate_result !== gate_result || rev.gate_words !== gate_words)
      g.s.save("proc_order_revisions", { gate_result, gate_words }, rev);
  }
}
// The amendment that a paper prints: the one asked for, or the one in force.
export function printedChange(g, order, revNo) {
  const rev = revisionsOf(g, order.id).find(
    (r) =>
      r.kind === "AMEND" &&
      (revNo
        ? String(r.rev_no) === String(revNo)
        : r.rev_no === order.revision),
  );
  if (!rev) {
    check(!revNo || String(revNo) === "0", 404, "This revision does not exist");
    return null;
  }
  const book = register(g.deps.db, g.actor, instant(g.deps)),
    data = JSON.parse(rev.data),
    old = book.materialize(coreOf(g, rev).parent_revision_id),
    next = snapshot(revisionOwner(g.deps), g.actor, rev.id, g.projectId).lines;
  return {
    id: rev.id,
    title: titleOf(rev),
    revNo: rev.rev_no,
    reason: rev.reason,
    sent: rev.state !== "DRAFT",
    head: data.head,
    lines: data.lines,
    changed: new Map(
      changes(old, next).map((c) => [
        data.lines.find((l) => "Line " + (l.position + 1) === c.lineKey)?.id,
        c.old,
      ]),
    ),
  };
}
