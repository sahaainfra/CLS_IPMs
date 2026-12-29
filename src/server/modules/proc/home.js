import { askOrder } from "./gate.js";
import { openAmendments, titleOf } from "./orderRevisions.js";
import { notAccepted } from "./vendorLinks.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { buildHome } from "../../platform/widgets/home.js";
import { check } from "../eng/validators.js";
import { gate, ledger } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { offset, store, today } from "../updates/store.js";
import {
  followUpPath,
  homeView,
  indentsPath,
  openingFlag,
  openingPath,
  ordersPath,
  orderView,
  comparisonsPath,
  plansPath,
} from "../../../shared/procurement.js";
const open = ["DRAFT", "SUBMITTED", "RETURNED"],
  steps = ["Draft", "Check", "Approve", "Order", "Receive"],
  liveOrders = ["APPROVED", "ISSUED"];
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const holders = (list) => "(" + list.map(() => "?").join() + ")";
const read = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
export const monthOf = (day, by = 0) => {
  const d = new Date(day.slice(0, 7) + "-01T00:00Z");
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};
// Orders approved in a month, without GST. An order placed before the ERP is
// committed and is never spend.
export const approvedOrders = (g, from, to) =>
  read(
    g,
    "SELECT reference,approved_on,approved_paise FROM proc_orders WHERE company_id=? AND project_id=? AND type<>'OPENING' AND approved_on IS NOT NULL AND substr(approved_on,1,7) BETWEEN ? AND ? AND state<>'CANCELLED' AND deleted_at IS NULL",
    from,
    to,
  );
// What the budget gate stopped, or an item code still missing.
function indents(g, own) {
  const rows = read(
    g,
    `SELECT id,reference,purpose,state,raised_by,need_by,updated_at FROM proc_indents
     WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state IN ${holders(open)}` +
      (own ? " AND raised_by=?" : ""),
    ...open,
    ...(own ? [g.s.me] : []),
  );
  const lines = read(
    g,
    "SELECT * FROM proc_indent_lines WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
  );
  return rows.map((r) => {
    const mine = lines.filter((l) => l.indent_id === r.id);
    return {
      ...r,
      kind: "INDENT",
      title: r.purpose,
      amountPaise: sum(mine, "amount_paise"),
      waitsForCode: mine.some((l) => !l.item_id),
      lines: mine,
      stopped: mine.filter((l) => l.gate_result === "Blocked"),
    };
  });
}
function orders(g) {
  const rows = read(
    g,
    `SELECT o.*,p.name AS vendor FROM proc_orders o JOIN mdm_catalog p ON p.id=o.vendor_id
     WHERE o.company_id=? AND o.project_id=? AND o.deleted_at IS NULL AND o.state IN ${holders(open)}`,
    ...open,
  );
  const lines = read(
    g,
    "SELECT * FROM proc_order_lines WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
  );
  return rows.map((r) => {
    const stopped = lines.filter(
        (l) => l.order_id === r.id && l.gate_result === "Blocked",
      ),
      // The budget answers with what the order's own indents give back.
      asked = stopped.length ? askOrder(g, r.id, false) : [];
    return {
      ...r,
      kind: "ORDER",
      title: r.vendor,
      amountPaise: r.amount_paise,
      stopped: stopped.map((l) => ({
        ...l,
        answer: asked.find((x) => x.id === l.id)?.answer,
      })),
    };
  });
}
// What changes an approved order waits like an order of its own.
function changes(g) {
  const asked = new Map(openAmendments(g).map((x) => [x.rev.id, x.asked]));
  return read(
    g,
    `SELECT r.*,o.reference,p.name AS vendor FROM proc_order_revisions r JOIN proc_orders o ON o.id=r.order_id JOIN mdm_catalog p ON p.id=o.vendor_id
     WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL AND o.deleted_at IS NULL AND r.state IN ${holders(open)}`,
    ...open,
  ).map((r) => ({
    ...r,
    reference: r.reference + " · " + titleOf(r),
    kind: "ORDER",
    title: r.vendor,
    amountPaise: r.amount_paise,
    linkId: r.order_id,
    stopped: (asked.get(r.id) ?? [])
      .filter((l) => l.gate_result === "Blocked")
      .map((l) => ({
        ...l,
        quantity_milli: Math.max(0, l.moreMilli),
        taxable_paise: Math.max(0, l.morePaise),
      })),
  }));
}
// Quantities still to come from an approved order, with their due date. What
// the vendor brought waits for Stores and is not due any more.
export const deliveries = (g) =>
  read(
    g,
    `SELECT s.id,s.due_on,s.quantity_milli-s.received_milli AS milli,o.id AS order_id,o.reference,o.type,
     l.unit,coalesce(l.description,i.name) AS item,p.name AS vendor,
     (SELECT max(f.followed_on) FROM proc_followups f WHERE f.order_id=o.id AND (f.schedule_id IS NULL OR f.schedule_id=s.id) AND f.deleted_at IS NULL) AS followed
     FROM proc_order_schedules s JOIN proc_order_lines l ON l.id=s.order_line_id JOIN proc_orders o ON o.id=l.order_id
     JOIN mdm_catalog p ON p.id=o.vendor_id LEFT JOIN mdm_items i ON i.id=l.item_id
     WHERE s.company_id=? AND s.project_id=? AND s.deleted_at IS NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL
     AND s.state IN ('OPEN','PART') AND s.quantity_milli>s.received_milli+s.short_milli AND s.quantity_milli>s.vendor_milli AND o.state IN ${holders(liveOrders)}
     ORDER BY s.due_on,o.reference`,
    ...liveOrders,
  );
const allowed = (g, right) => can(g.actor, right, { projectId: g.projectId });
const link = (g, path, id = "") =>
  path + "?" + new URLSearchParams({ project: g.projectId, ...(id && { id }) });
const quantity = (d) => (d.milli / 1000).toFixed(3) + " " + d.unit;
function projectData(g) {
  const day = today(g.deps),
    everything = allowed(g, orderView),
    flow = workflow(g.deps),
    work = [];
  const data = {
    project: g.projectId,
    work,
    indents: allowed(g, "proc.indent.view") ? indents(g, !everything) : [],
    orders: everything ? [...orders(g), ...changes(g)] : [],
    comparisons: allowed(g, "proc.cs.view")
      ? read(
          g,
          `SELECT * FROM proc_comparisons WHERE work_choice IS NULL AND company_id=? AND project_id=? AND deleted_at IS NULL AND state IN ${holders(open)}`,
          ...open,
        ).map((r) => ({
          ...r,
          kind: "COMPARISON",
          title: "Comparative statement",
          amountPaise: r.amount_paise,
          stopped: [],
        }))
      : [],
    plans: allowed(g, "proc.plan.view")
      ? read(
          g,
          `SELECT * FROM proc_purchase_plans WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state IN ('SUBMITTED','RETURNED')`,
        ).map((r) => ({ ...r, kind: "PLAN", title: r.month, stopped: [] }))
      : [],
    due: everything ? deliveries(g) : [],
    orderBy: allowed(g, "proc.plan.view")
      ? read(
          g,
          `SELECT l.id FROM proc_purchase_plan_lines l JOIN proc_purchase_plans p ON p.id=l.plan_id
           WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND p.deleted_at IS NULL AND p.state IN ('SUBMITTED','APPROVED')
           AND l.indent_id IS NULL AND l.order_id IS NULL AND l.order_by<=?`,
          offset(day, 7),
        ).length
      : 0,
  };
  data.late = data.due.filter((d) => d.due_on < day);
  data.soon = data.due.filter(
    (d) => d.due_on >= day && d.due_on <= offset(day, 14),
  );
  const releases = new Map();
  for (const d of [
    ...data.indents,
    ...data.orders,
    ...data.comparisons,
    ...data.plans,
  ]) {
    const instance =
      d.state !== "DRAFT" &&
      g.s.one(
        "SELECT id FROM wf_instances WHERE company_id=? AND project_id=? AND doc_id=? AND doc_type LIKE 'PROC_%' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
        g.s.c,
        g.projectId,
        d.id,
      );
    const protocol = instance ? flow.describe(g.actor, instance.id) : null,
      waiting = protocol?.waitingWith;
    const status = d.stopped.length
      ? "Blocked"
      : d.state === "RETURNED"
        ? "Sent back"
        : protocol?.canAct?.length
          ? "Waiting with me"
          : waiting || d.waitsForCode
            ? "Waiting"
            : null;
    // A draft that nothing stops is its maker's own business.
    if (!status) continue;
    for (const l of d.stopped) {
      const waits = release(g, d, l);
      if (waits)
        releases.set(waits.reference, {
          ...waits,
          project: g.projectId,
          documents: [
            ...new Set([
              ...(releases.get(waits.reference)?.documents ?? []),
              d.reference,
            ]),
          ],
        });
    }
    const [path, id] = {
      INDENT: [indentsPath, d.id],
      ORDER: [
        d.type === "OPENING" ? openingPath : ordersPath,
        d.linkId ?? d.id,
      ],
      COMPARISON: [comparisonsPath, d.id],
      PLAN: [plansPath, d.id],
    }[d.kind];
    work.push({
      id: d.id,
      project: g.projectId,
      kind: d.kind,
      docId: d.id,
      docType: protocol && instanceType(g, instance.id),
      reference: d.reference,
      title: d.title,
      amountPaise: d.amountPaise ?? null,
      status,
      label:
        status === "Blocked"
          ? d.stopped[0].gate_words
          : waiting
            ? "Waiting for " + waiting.step
            : d.waitsForCode
              ? "Waiting for the item code"
              : status,
      owner: waiting?.names.join(", ") || null,
      since: waiting?.since ?? d.updated_at,
      due: waiting?.dueBy ?? d.need_by ?? null,
      stepBar: { steps, at: d.state === "DRAFT" ? 0 : waiting ? 2 : 1 },
      link: link(g, path, id),
    });
  }
  for (const d of data.late)
    work.push({
      id: d.id,
      project: g.projectId,
      kind: "DELIVERY",
      reference: d.reference,
      title: d.item + " · " + quantity(d),
      vendor: d.vendor,
      amountPaise: null,
      status: "Late",
      label: "Late",
      owner: d.vendor,
      since: d.due_on,
      due: d.due_on,
      stepBar: { steps, at: 4 },
      link: link(
        g,
        d.type === "OPENING" ? openingPath : ordersPath,
        d.order_id,
      ),
    });
  data.releases = [...releases.values()];
  return data;
}
const instanceType = (g, id) => g.s.find("wf_instances", id).doc_type;
// Whether the budget revision on its way would let a stopped line pass.
function release(g, d, l) {
  const answer =
    l.answer ??
    gate(
      g,
      {
        stage: d.kind === "INDENT" ? "PR" : "PO",
        wbsCode: l.wbs_code,
        costCode: l.cost_code,
        item:
          (l.item_id && g.s.find("mdm_items", l.item_id)?.name) ||
          l.description,
        quantityMilli: l.quantity_milli,
        amountPaise: l.taxable_paise ?? l.amount_paise,
      },
      false,
      false,
    );
  return (
    answer.waiting && {
      reference: answer.waiting.reference,
      inForce: answer.reference,
      with: answer.waiting.name,
    }
  );
}
export function procHome(deps, actor, projectId = "all", launch = false) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, openingFlag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  const s = store(deps, actor),
    day = today(deps),
    month = monthOf(day);
  const available = s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(actor, homeView, { projectId: p.code }));
  return buildHome(actor, {
    module: "proc",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      permission: homeView,
      projects: available,
      clock: deps.clock,
      load({ projects }) {
        const scopes = projects.map((p) => ({
            deps,
            actor,
            s,
            projectId: p.code,
          })),
          groups = scopes.map(projectData),
          work = groups
            .flatMap((x) => x.work)
            .sort(
              (a, b) =>
                b.since.localeCompare(a.since) ||
                b.reference.localeCompare(a.reference),
            );
        const tile = (key, right, word, formula, chip, count) => ({
          key,
          permission: right,
          note: word,
          formula,
          chip,
          link: "/proc?" + new URLSearchParams({ project: projectId, chip }),
          value: groups.reduce((n, x) => n + count(x), 0),
          values: groups.map(count),
        });
        const stopped = (rows) => rows.filter((r) => r.stopped.length).length;
        const spent = (g) =>
          allowed(g, orderView)
            ? sum(approvedOrders(g, month, month), "approved_paise")
            : 0;
        const spend = scopes.map(spent);
        return {
          extra: {
            available,
            releases: groups.flatMap((x) => x.releases),
            // The budget is read with the budget's own right.
            compare: launch
              ? []
              : scopes
                  .filter((g) => allowed(g, "bud.budget.view"))
                  .flatMap((g) =>
                    ledger(g, { module: "proc", by: "cost_head" }),
                  ),
            byProject: Object.fromEntries(
              groups.map((x) => [
                x.project,
                { open: x.work.length, late: x.late.length },
              ]),
            ),
          },
          tiles: [
            tile(
              "indents",
              "proc.indent.view",
              "Blocked or waiting",
              "Open indents that the budget gate stopped or that wait for an item code",
              "Blocked",
              (x) =>
                x.indents.filter((r) => r.stopped.length || r.waitsForCode)
                  .length,
            ),
            tile(
              "blocked",
              "proc.indent.view",
              "Blocked",
              "Indents and orders whose last budget check stops them",
              "Blocked",
              (x) => stopped(x.indents) + stopped(x.orders),
            ),
            tile(
              "comparisons",
              "proc.cs.view",
              "Waiting",
              "Comparative statements on their way through the approvals",
              "Waiting",
              (x) =>
                x.comparisons.filter((r) => r.state === "SUBMITTED").length,
            ),
            tile(
              "orders",
              orderView,
              "Waiting",
              "Orders and amendments on their way through the approvals",
              "Waiting",
              (x) => x.orders.filter((r) => r.state === "SUBMITTED").length,
            ),
            {
              key: "spend",
              permission: orderView,
              formula:
                "Orders approved this month without GST. Orders placed before the ERP are left out",
              chip: "All",
              link: "/proc?" + new URLSearchParams({ project: projectId }),
              value: spend.reduce((n, v) => n + v, 0),
              values: spend,
            },
            tile(
              "due",
              orderView,
              "Due",
              "Deliveries still to come that are due in the next 14 days",
              "All",
              (x) => x.soon.length,
            ),
            tile(
              "late",
              orderView,
              "Late",
              "Deliveries still to come after their due date",
              "Late",
              (x) => x.late.length,
            ),
            tile(
              "orderBy",
              "proc.plan.view",
              "Order now",
              "Purchase plan lines without an indent, to order in the next 7 days",
              "All",
              (x) => x.orderBy,
            ),
          ],
          chips: [
            "All",
            "Blocked",
            "Waiting with me",
            "Waiting",
            "Sent back",
            "Late",
          ].map((key) => ({
            key: key.toLowerCase(),
            count: work.filter((r) => key === "All" || r.status === key).length,
          })),
          work,
          chart: can(actor, orderView) ? chart(scopes, month) : null,
        };
      },
    },
  });
}
// Six months of approved orders, then three months of purchase plans at the
// budget rate.
function chart(scopes, month) {
  const months = [-5, -4, -3, -2, -1, 0, 1, 2, 3].map((by) =>
    monthOf(month, by),
  );
  const seen = scopes.filter((g) => allowed(g, orderView));
  const values = seen.map((g) => {
    const orders = approvedOrders(g, months[0], month);
    const plans = read(
      g,
      `SELECT p.month,l.quantity_milli,b.amount_paise,b.quantity_milli AS budget_milli FROM proc_purchase_plan_lines l
       JOIN proc_purchase_plans p ON p.id=l.plan_id JOIN bud_lines b ON b.id=l.budget_line_id
       WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND p.deleted_at IS NULL AND p.state='APPROVED' AND p.month BETWEEN ? AND ?`,
      months[6],
      months[8],
    );
    return months.map((m) =>
      m <= month
        ? sum(
            orders.filter((o) => o.approved_on.startsWith(m)),
            "approved_paise",
          )
        : plans
            .filter((p) => p.month === m)
            .reduce(
              (n, p) =>
                n +
                Math.round(
                  (p.amount_paise * p.quantity_milli) / p.budget_milli,
                ),
              0,
            ),
    );
  });
  return {
    titleKey: "Approved orders and planned purchases",
    projects: seen.map((g) => g.projectId),
    data: months.map((m, i) => [m, ...values.map((row) => row[i])]),
    planned: months.slice(6),
  };
}
// Approved orders of this month for the company home, or null before the
// first order of the chosen projects.
export function spendThisMonth(deps, actor, codes) {
  if (!isEnabled(deps.db, openingFlag, deps.config.mode, actor.companyId))
    return null;
  const s = store(deps, actor),
    month = monthOf(today(deps));
  const scopes = codes
    .filter((projectId) => can(actor, orderView, { projectId }))
    .map((projectId) => ({ deps, actor, s, projectId }));
  const known = scopes.some(
    (g) =>
      read(
        g,
        "SELECT 1 FROM proc_orders WHERE company_id=? AND project_id=? AND type<>'OPENING' AND approved_on IS NOT NULL AND deleted_at IS NULL LIMIT 1",
      ).length,
  );
  return known
    ? scopes.reduce(
        (n, g) => n + sum(approvedOrders(g, month, month), "approved_paise"),
        0,
      )
    : null;
}
// What needs a person, beside their approvals: their stopped indents, and
// deliveries that are late for two days without a follow-up.
export function procNeeds(deps, actor, projectId) {
  if (!isEnabled(deps.db, openingFlag, deps.config.mode, actor.companyId))
    return [];
  const s = store(deps, actor),
    g = { deps, actor, s, projectId },
    day = today(deps),
    items = [];
  const item = (d, title, detail, due, path, id) =>
    items.push({
      id: "proc-" + d.id,
      project: projectId,
      module: "proc",
      kind: "task",
      title,
      detail,
      due,
      since: due,
      updatedAt: d.updated_at ?? due,
      link: link(g, path, id),
    });
  if (allowed(g, "proc.indent.view"))
    for (const d of indents(g, true))
      if (d.stopped.length)
        item(
          d,
          d.reference,
          d.stopped[0].gate_words,
          d.need_by,
          indentsPath,
          d.id,
        );
  const buyer = actor.roles.some(
    (r) => r.code === "PROCIC" && (!r.projectId || r.projectId === projectId),
  );
  if (buyer)
    for (const d of deliveries(g)) {
      const last = d.followed > d.due_on ? d.followed : d.due_on;
      if (d.due_on < day && last <= offset(day, -2))
        item(
          d,
          d.reference + " · Late delivery",
          d.vendor + " · " + d.item + " · " + quantity(d),
          d.due_on,
          followUpPath,
        );
    }
  // The vendor did not accept the terms of the buyer's own order in the set days.
  if (allowed(g, orderView))
    for (const { order, acceptance } of notAccepted(g))
      item(
        { id: "terms-" + order.id, updated_at: order.updated_at },
        order.reference + " · Terms not accepted",
        s.find("mdm_catalog", order.vendor_id).name,
        acceptance.due,
        ordersPath,
        order.id,
      );
  return items;
}
