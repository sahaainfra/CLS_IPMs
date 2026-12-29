import { settingOf } from "./values.js";
import {financeNeeds} from "./financeAlerts.js";
import {repository} from "../../platform/workflow/repository.js";
import {orderPath,orderFlag} from "../../../shared/workOrders.js";
import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  budgetView,
  homeFlag,
  moneyView,
  openingPath,
  subHomeChips,
  subHomePath,
  subHomeView,
  comparisonPath,
} from "../../../shared/subcontracts.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { registrationFlag } from "../../../shared/registration.js";
import { subcontractorView } from "../../../shared/subcontracts.js";
import { holdWords } from "./payCheck.js";
import {
  certificatePath,
  closurePath,
  noDuesPath,
} from "../../../shared/closure.js";
import { offset, store, today } from "../updates/store.js";
import {
  asked,
  live,
  projectLines,
  shownTo,
  totalsOf,
  workItems,
} from "./budgetComparison.js";
const steps = ["Draft", "Sign", "Approve", "Done"],
  finished = ["REJECTED", "WITHDRAWN", "CANCELLED", "CLOSED"],
  // An order that waits for one of these cannot go on.
  barred = {
    ON_HOLD: "The subcontractor is on hold",
    BLACKLISTED: "The subcontractor is blacklisted",
    EXPIRED: "The registration has expired",
  };
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const day = (g) => today(g.deps);
const monthOf = (d) => d.slice(0, 7);
const allowed = (g, right) => can(g.actor, right, { projectId: g.projectId });
const enabled = (deps, actor) =>
  isEnabled(deps.db, homeFlag, deps.config.mode, actor.companyId);
const link = (g, path, id = "") =>
  path + "?" + new URLSearchParams({ project: g.projectId, ...(id && { id }) });
const read = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
// Each paper of the module: its table, its chain, its page, what it is about
// and its amount. A page of a later prompt opens once it is there.
const kinds = {
  ORDER: {
    table: "ctr_work_orders",
    path: "/ctr/work-orders",
    title: "coalesce(d.title,d.paper_no)",
    order: "d.id",
    amount: "d.amount_paise",
    day: "d.ordered_on",
  },
  MEASUREMENT: {
    table: "ctr_measurements",
    path: "/ctr/measurements",
    title: "'Measurement'",
    amount: "d.amount_paise",
    day: "d.measured_to",
  },
  BILL: {
    table: "ctr_bills",
    path: "/ctr/sub-bills",
    title: "'Running account bill'",
    amount: "d.net_paise",
    day: "d.billed_on",
  },
  ADVANCE: {
    table: "ctr_advances",
    path: "/ctr/advances",
    title: "'Advance'",
    amount: "d.amount_paise",
    day: "d.approved_on",
  },
  RELEASE: {
    table: "ctr_retention_releases",
    path: "/ctr/retention",
    title: "'Retention release'",
    amount: "d.amount_paise",
    day: "d.due_on",
  },
  ACCOUNT: {
    table: "ctr_material_accounts",
    path: "/ctr/material-recons",
    title: "'Material account'",
    amount: "d.recovery_paise",
    day: "d.period_to",
  },
  NOTE: {
    table: "ctr_debit_notes",
    path: "/ctr/debit-notes",
    title: "d.words",
    amount: "d.amount_paise",
    day: "d.day",
  },
  CLOSURE: {
    table: "ctr_closures",
    path: "/ctr/closing",
    title:
      "CASE d.kind WHEN 'NO_DUES' THEN 'No dues' WHEN 'CERTIFICATE' THEN 'Completion certificate' ELSE 'Closing of the work order' END",
    amount: "NULL",
    day: "d.approved_on",
  },
};
const closurePaths = {
  CLOSE: closurePath,
  NO_DUES: noDuesPath,
  CERTIFICATE: certificatePath,
};
function papers(g, kind) {
  const { table, path, title, amount, order = "d.work_order_id" } = kinds[kind];
  return read(
    g,
    `SELECT d.*,${title} AS about,${amount} AS money,o.reference AS order_no,o.source AS order_source,r.id AS firm,r.state AS firm_state,p.id AS partner,p.name AS name,p.code AS code
     FROM ${table} d JOIN ctr_work_orders o ON o.id=${order} JOIN ctr_subcontractors r ON r.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id
     WHERE d.company_id=? AND d.project_id=? AND d.deleted_at IS NULL ORDER BY d.reference DESC`,
  ).map((d) => ({
    ...d,
    kindCode: d.kind,
    kind,
    path:
      kind === "ORDER" && d.source === "OPENING"
        ? openingPath
        : kind === "CLOSURE"
          ? closurePaths[d.kind]
          : path,
    // The page of a closing opens by its work order.
    ...(kind === "CLOSURE" && d.kind === "CLOSE" && { opens: d.work_order_id }),
  }));
}
// A registration belongs to the company. It waits in the project that asked.
const registrations = (g) =>
  read(
    g,
    `SELECT r.*,p.name AS about,r.id AS firm,r.state AS firm_state,p.id AS partner,p.name,p.code,NULL AS money,NULL AS order_no
     FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL AND r.state IN ('DRAFT','SUBMITTED','RETURNED') ORDER BY r.reference DESC`,
  ).map((d) => ({ ...d, kind: "REGISTRATION", path: "/ctr/subcontractors" }));
const of = (rows, kind) => rows.filter((d) => d.kind === kind);
const open = (d) => asked.includes(d.state) || d.state === "TO_SIGN";
export function projectData(deps, actor, s, projectId) {
  const g = { deps, actor, s, projectId },
    now = day(g),
    all = [
      ...Object.keys(kinds).flatMap((kind) => papers(g, kind)),
      ...(allowed(g, subcontractorView) &&
      isEnabled(deps.db, registrationFlag, deps.config.mode, actor.companyId)
        ? registrations(g)
        : []),
    ],
    lines = projectLines(g),
    items = workItems(g),
    holds = new Map(),
    adjusted = new Map();
  const heldFor = (d) => {
    if (!holds.has(d.partner))
      holds.set(
        d.partner,
        holdWords({ ...g, day: now }, s.find("ctr_subcontractors", d.firm)),
      );
    return holds.get(d.partner);
  };
  // What approved bills kept back or took back, by the code of the line.
  for (const r of read(
    g,
    `SELECT d.work_order_id AS id,a.code,sum(a.amount_paise) AS paise FROM ctr_bill_adjustments a JOIN ctr_bills d ON d.id=a.bill_id
     WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL AND d.deleted_at IS NULL AND d.state='APPROVED' GROUP BY d.work_order_id,a.code`,
  ))
    adjusted.set(r.id + "|" + r.code, Math.abs(r.paise));
  const orders = of(all, "ORDER").map((o) => {
    const own = items.filter((i) => i.orderId === o.id),
      approved = (kind,code=null) =>
        sum(
          of(all, kind).filter(
            (d) => d.work_order_id === o.id && d.state === "APPROVED" && (!code || code===d.kindCode),
          ),
          "amount_paise",
        ),
      standsOn = lines.filter((l) => l.items.some((i) => i.orderId === o.id));
    return {
      ...o,
      value: sum(own, "orderPaise"),
      billed: sum(own, "billedPaise"),
      retention:
        o.retention_held_paise +
        (adjusted.get(o.id + "|RETENTION") ?? 0) -
        approved("RELEASE","RETENTION"),
      security: o.security_held_paise + (adjusted.get(o.id+"|SECURITY") ?? 0) - approved("RELEASE","SECURITY"),
      advance:
        o.advance_paid_paise -
        o.advance_recovered_paise +
        approved("ADVANCE") -
        (adjusted.get(o.id + "|ADVANCE") ?? 0),
      over: standsOn.some((l) => l.word === "OVER"),
      missing: standsOn.some((l) => l.word === "MISSING"),
    };
  });
  const byId = new Map(orders.map((o) => [o.id, o]));
  // Why an order that is on its way cannot go on, in words.
  const blocked = (o) =>
    !asked.includes(o.state)
      ? ""
      : o.missing
        ? "Not in the approved budget"
        : barred[o.firm_state] ||
          (o.firm_state !== "APPROVED"
            ? "The subcontractor is not approved"
            : s.one(
                  "SELECT 1 FROM ctr_work_order_items WHERE company_id=? AND work_order_id=? AND gate_result='Blocked' AND deleted_at IS NULL LIMIT 1",
                  s.c,
                  o.id,
                )
              ? "Blocked by the budget"
              : "");
  for (const o of orders) o.blocked = blocked(o);
  const bills = of(all, "BILL").map((b) => ({
    ...b,
    hold:
      b.state === "APPROVED"
        ? [b.hold_words, heldFor(b)].filter(Boolean).join(" · ")
        : "",
  }));
  const running = orders.filter((o) => live.includes(o.state));
  // A guarantee that ended while an advance is open stops the next payment.
  const lapsed = running.filter(
    (o) => o.guarantee_to && o.guarantee_to < now && o.advance > 0,
  );
  return {
    g,
    project: projectId,
    all: [
      ...orders,
      ...bills,
      ...all.filter((d) => !["ORDER", "BILL"].includes(d.kind)),
    ],
    lines,
    orders,
    running,
    bills,
    items,
    byId,
    lapsed,
    measurements: of(all, "MEASUREMENT"),
    notes: of(all, "NOTE").filter(
      (d) => ![...finished, "DRAFT"].includes(d.state) && !d.bill_id,
    ),
    // Material they owe until an approved bill takes it back.
    excess: of(all, "ACCOUNT").filter(
      (d) =>
        d.recovery_paise > 0 &&
        !finished.includes(d.state) &&
        !bills.some((b) => b.id === d.bill_id && b.state === "APPROVED"),
    ),
    releases: of(all, "RELEASE").filter(open),
    onHold: [
      ...new Map(
        running.filter((o) => heldFor(o)).map((o) => [o.partner, o.name]),
      ).values(),
    ],
    waiting: s
      .all(
        "SELECT * FROM wf_instances WHERE company_id=? AND project_id=? AND doc_type LIKE 'CTR_%' AND status='SUBMITTED' AND deleted_at IS NULL ORDER BY created_at",
        s.c,
        projectId,
      )
      .filter((r) => workflow(deps).canRead(actor, r))
      .map((r) => {
        const { waitingWith, canAct } = workflow(deps).describe(actor, r.id);
        return {
          docId: r.doc_id,
          docNo: r.doc_no,
          names: waitingWith?.names ?? [],
          mine: !!canAct?.length,
        };
      }),
  };
}
// A dispute is open until the managers decide the note.
const disputed = (n) =>
  n.answer === "DISPUTED" && ["SENT", "SUBMITTED"].includes(n.state);
export function workRows(x) {
  const { g } = x,
    { s, deps, actor } = g,
    money = allowed(g, moneyView),
    now = day(g);
  return x.all
    .filter(
      (d) =>
        open(d) ||
        (d.kind === "BILL" && d.state === "APPROVED") ||
        (d.kind === "NOTE" && x.notes.includes(d) && disputed(d)) ||
        (d.kind === "ORDER" &&
          live.includes(d.state) &&
          (d.over || x.lapsed.includes(d))),
    )
    .map((d) => {
      const instance = s.one(
          "SELECT * FROM wf_instances WHERE company_id=? AND doc_id=? AND doc_type LIKE 'CTR_%' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
          s.c,
          d.id,
        ),
        protocol =
          instance && workflow(deps).canRead(actor, instance)
            ? workflow(deps).describe(actor, instance.id)
            : null,
        waiting = open(d) ? protocol?.waitingWith : null,
        lapsed = x.lapsed.includes(d);
      const status =
        d.kind === "NOTE" && disputed(d)
          ? "Disputed"
          : d.hold
            ? "On hold"
            : d.blocked || lapsed
              ? "Blocked"
              : d.state === "TO_SIGN"
                ? "To sign"
                : waiting && protocol.canAct?.length
                  ? "Waiting with me"
                  : d.state === "RETURNED"
                    ? "Sent back"
                    : d.state === "DRAFT"
                      ? "Draft"
                      : d.kind === "BILL" && d.state === "APPROVED"
                        ? "Due"
                        : d.over && live.includes(d.state)
                          ? "Over budget"
                          : "Waiting";
      return {
        id: d.id,
        project: g.projectId,
        kind: d.kind,
        docId: d.id,
        docType: instance?.doc_type ?? null,
        reference: d.reference,
        subcontractor: d.name,
        title: d.about ?? d.order_no,
        orderNo: d.order_no === d.reference ? null : d.order_no,
        ...(money && d.money != null && { amountPaise: d.money }),
        status,
        chips: [
          d.over && "Over budget",
          status !== "Waiting with me" &&
            waiting &&
            protocol.canAct?.length &&
            "Waiting with me",
        ].filter(Boolean),
        label:
          waiting && !["Sent back", "Blocked"].includes(status)
            ? "Waiting for " + waiting.step
            : status,
        reason:
          d.hold ||
          d.blocked ||
          (lapsed ? "The bank guarantee has ended" : null),
        owner: waiting?.names.join(", ") || null,
        since: waiting?.since ?? d.updated_at,
        due: d.kind === "BILL" ? d.due_on : (waiting?.dueBy ?? null),
        late: d.kind === "BILL" && !!d.due_on && d.due_on < now,
        stepBar: {
          steps,
          at: !open(d)
            ? 3
            : d.state === "TO_SIGN"
              ? 1
              : d.state === "SUBMITTED"
                ? 2
                : 0,
        },
        link: link(g, d.path, d.opens ?? d.id),
      };
    });
}
// What only a person can decide: a disputed debit note, and a bill that is
// approved and cannot be paid.
const decisions = (x) => {
  const money = allowed(x.g, moneyView);
  return [
    ...x.notes.filter(disputed).map((n) => ({
      id: n.id,
      kind: "DISPUTED",
      project: x.project,
      reference: n.reference,
      name: n.name,
      ...(money && { amountPaise: n.amount_paise }),
      about: n.words,
      answer: n.answer_words,
      link: link(x.g, n.path, n.id),
    })),
    ...x.bills
      .filter((b) => b.hold)
      .map((b) => ({
        id: b.id,
        kind: "ON_HOLD",
        project: x.project,
        reference: b.reference,
        name: b.name,
        ...(money && { amountPaise: b.net_paise }),
        due: b.due_on,
        reason: b.hold,
        link: link(x.g, b.path, b.id),
      })),
  ];
};
// The first day of the month and of the five before it.
const months = (now) =>
  [5, 4, 3, 2, 1, 0].map((n) => {
    const d = new Date(now.slice(0, 7) + "-01T00:00Z");
    d.setUTCMonth(d.getUTCMonth() - n);
    return d.toISOString().slice(0, 7);
  });
// Work that was ordered and not billed at the end of a month, from the papers.
function openAt(x, month) {
  const until = (d) => !!d && monthOf(d) <= month;
  return x.orders
    .filter(
      (o) =>
        until(o.approved_on) &&
        !until(o.closed_on) &&
        ["APPROVED", "ISSUED", "CLOSED"].includes(o.state),
    )
    .reduce(
      (n, o) =>
        n +
        sum(
          x.items.filter((i) => i.orderId === o.id),
          "amountPaise",
        ) -
        // Certified before the ERP, and billed since.
        (o.billed -
          sum(
            x.bills.filter(
              (b) =>
                b.work_order_id === o.id &&
                b.state === "APPROVED" &&
                !until(b.approved_on),
            ),
            "gross_paise",
          )),
      0,
    );
}
const days = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;
function charts(groups, now) {
  const every = (right) => groups.every((x) => allowed(x.g, right));
  if (!every(moneyView)) return null;
  const budget = every(budgetView);
  return {
    projects: groups.map((x) => {
      const t = totalsOf(x.lines);
      return {
        project: x.project,
        ...(budget && { budget: t.budgetPaise }),
        ordered: t.orderPaise,
        measured: t.measuredPaise,
        billed: t.billedPaise,
      };
    }),
    months: months(now).map((month) => ({
      month,
      certified: groups.reduce(
        (n, x) =>
          n +
          sum(
            x.bills.filter(
              (b) =>
                b.state === "APPROVED" &&
                b.approved_on &&
                monthOf(b.approved_on) === month,
            ),
            "gross_paise",
          ),
        0,
      ),
      committed: groups.reduce((n, x) => n + openAt(x, month), 0),
    })),
    orders: groups.flatMap((x) =>
      x.running.map((o) => {
        const from = o.starts_on ?? o.ordered_on,
          span = o.ends_on ? days(from, o.ends_on) : 0;
        return {
          id: o.id,
          reference: o.reference,
          name: o.name,
          certifiedBp: o.value ? Math.round((o.billed * 10000) / o.value) : 0,
          // Without an end date there is no share of time.
          timeBp:
            span > 0
              ? Math.round(
                  10000 * Math.min(1, Math.max(0, days(from, now) / span)),
                )
              : null,
        };
      }),
    ),
  };
}
export function subHome(deps, actor, projectId = "all", launch = false) {
  check(actor?.userId, 401, "Sign in required");
  check(enabled(deps, actor), 404, "Page unavailable");
  const s = store(deps, actor),
    now = today(deps),
    soon = offset(now, 30);
  const available = s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(actor, subHomeView, { projectId: p.code }));
  return buildHome(actor, {
    module: "ctr",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      permission: subHomeView,
      projects: available,
      clock: deps.clock,
      load({ projects }) {
        const groups = projects.map((p) => projectData(deps, actor, s, p.code));
        const work = groups
            .flatMap(workRows)
            .sort(
              (a, b) =>
                b.since.localeCompare(a.since) ||
                b.reference.localeCompare(a.reference),
            ),
          every = (right) => groups.every((x) => allowed(x.g, right)),
          rights = { money: every(moneyView), budget: every(budgetView) },
          flat = (read) => groups.flatMap(read);
        const count = (key) =>
          work.filter(
            (r) => key === "All" || r.status === key || r.chips.includes(key),
          ).length;
        const tile = (key, note, chip, formula, value, more = {}) => ({
          key,
          note,
          chip,
          formula,
          link:
            subHomePath +
            "?" +
            new URLSearchParams({ project: projectId, chip }),
          value: groups.reduce((n, x) => n + value(x), 0),
          values: groups.map(value),
          ...more,
        });
        const paise = { unit: "paise", permission: moneyView },
          bills = (state) => (x) => x.bills.filter((b) => b.state === state),
          due = flat(bills("APPROVED")),
          asks = flat(bills("SUBMITTED")),
          waiting = flat((x) => x.waiting),
          notes = flat((x) => x.notes),
          unsigned = notes.filter((n) => !n.answer),
          argued = notes.filter(disputed),
          signs = (x) =>
            x.measurements.filter((m) =>
              ["TO_SIGN", "SUBMITTED"].includes(m.state),
            ),
          unbilled = (x) =>
            x.measurements.filter(
              (m) => m.state === "APPROVED" && !billedOn(x.g, m),
            ).length,
          totals = totalsOf(flat((x) => x.lines)),
          running = flat((x) => x.running),
          held = flat((x) => x.orders),
          retentionDue =
            sum(
              flat((x) => x.releases).filter(
                (r) => r.due_on && r.due_on <= soon,
              ),
              "amount_paise",
            ) +
            held
              .filter(
                (o) =>
                  o.retention_due_on &&
                  o.retention_due_on <= soon &&
                  o.retention > 0 &&
                  !flat((x) => x.releases).some(
                    (r) => r.work_order_id === o.id,
                  ),
              )
              .reduce((n, o) => n + o.retention, 0),
          guarantees = running.filter(
            (o) => o.guarantee_to && o.guarantee_to <= offset(now, settingOf(s, o.project_id, "ctr.bg_warn_days")) && o.advance > 0,
          ),
          stops = (x) =>
            x.orders.filter((o) => o.blocked).length + x.lapsed.length;
        return {
          extra: {
            available,
            rights,
            decisions: flat(decisions),
            comparison: groups.map((x) => ({
              project: x.project,
              name: projects.find((p) => p.code === x.project).name,
              ...shownTo(totalsOf(x.lines), rights),
            })),
            byProject: Object.fromEntries(
              groups.map((x) => [
                x.project,
                {
                  open: work.filter((r) => r.project === x.project).length,
                  late: work.filter((r) => r.project === x.project && r.late)
                    .length,
                },
              ]),
            ),
          },
          tiles: [
            tile(
              "waiting",
              "Waiting",
              "All",
              "Papers of Subcontracts on their way through the approvals",
              (x) => x.waiting.length,
              {
                mine: waiting.filter((w) => w.mine).length,
                names: [...new Set(waiting.flatMap((w) => w.names))],
              },
            ),
            tile(
              "toSign",
              "To sign",
              "To sign",
              "Measurements that wait for the signature of the subcontractor or for the check",
              (x) => signs(x).length,
            ),
            rights.money
              ? tile(
                  "unbilledValue",
                  "To bill",
                  "All",
                  "Checked measurements at work order rates, less approved bills",
                  (x) => totalsOf(x.lines).unbilledPaise,
                  paise,
                )
              : tile(
                  "unbilled",
                  "To bill",
                  "All",
                  "Checked measurements that are not on a bill",
                  unbilled,
                ),
            tile(
              "billsWaiting",
              "Waiting",
              "All",
              "Bills on their way through the approvals",
              (x) => bills("SUBMITTED")(x).length,
              {
                permission: moneyView,
                gross: sum(asks, "gross_paise"),
                net: sum(asks, "net_paise"),
              },
            ),
            tile(
              "billsDue",
              due.some((b) => b.hold) ? "On hold" : "Due",
              due.some((b) => b.hold) ? "On hold" : "All",
              "Approved bills that Finance has to pay",
              (x) => bills("APPROVED")(x).length,
              {
                permission: moneyView,
                net: sum(due, "net_paise"),
                due:
                  due
                    .map((b) => b.due_on)
                    .filter(Boolean)
                    .sort()[0] ?? null,
                holds: due.filter((b) => b.hold).length,
                tone: due.some((b) => b.hold) ? "error" : "",
              },
            ),
            tile(
              "certified",
              "This month",
              "All",
              "Approved bills of this month, gross",
              (x) =>
                sum(
                  bills("APPROVED")(x).filter(
                    (b) =>
                      b.approved_on && monthOf(b.approved_on) === monthOf(now),
                  ),
                  "gross_paise",
                ),
              paise,
            ),
            tile(
              "committed",
              "Not billed yet",
              "All",
              "Value of live work orders, less what is billed on them",
              (x) => x.running.reduce((n, o) => n + o.value - o.billed, 0),
              paise,
            ),
            tile(
              "budgetUsed",
              totals.over
                ? "Over budget"
                : totals.close
                  ? "Close to budget"
                  : "Within budget",
              "Over budget",
              "Work orders and what waits for approval, against the subcontract lines of the budget",
              (x) => totalsOf(x.lines).usedBp ?? 0,
              {
                permission: budgetView,
                unit: "percent",
                value: totals.usedBp ?? 0,
                close: totals.close,
                over: totals.over,
                missing: totals.missing,
                tone: totals.over ? "error" : "",
                link:
                  comparisonPath +
                  "?" +
                  new URLSearchParams({ project: projectId }),
              },
            ),
            tile(
              "retention",
              "Held",
              "All",
              "Kept back from bills, less approved releases",
              (x) => sum(x.orders, "retention"),
              { ...paise, soon: retentionDue },
            ),
            tile(
              "advances",
              "To recover",
              "All",
              "Advances paid, less what bills took back",
              (x) => sum(x.running, "advance"),
              {
                ...paise,
                guarantees: guarantees.map((o) => ({
                  reference: o.reference,
                  to: o.guarantee_to,
                })),
              },
            ),
            tile(
              "notes",
              argued.length ? "Disputed" : "To acknowledge",
              argued.length ? "Disputed" : "All",
              "Debit notes that the subcontractor has not acknowledged, or disputes",
              (x) => x.notes.filter((n) => !n.answer || disputed(n)).length,
              {
                disputed: argued.length,
                unsigned: unsigned.length,
                tone: argued.length ? "error" : "",
                ...(rights.money && { paise: sum(argued, "amount_paise") }),
              },
            ),
            tile(
              "excess",
              "To recover",
              "All",
              "Free issue material used above the allowance and not yet on an approved bill",
              (x) => x.excess.length,
              rights.money
                ? {
                    paise: sum(
                      flat((x) => x.excess),
                      "recovery_paise",
                    ),
                  }
                : {},
            ),
            tile(
              "labour",
              "Comes with labour on site",
              "All",
              "Workers on site against the work order",
              () => 0,
              { value: null, values: groups.map(() => null) },
            ),
            tile(
              "blocked",
              "Blocked",
              "Blocked",
              "Work orders stopped by the budget or the registration, and guarantees that ended",
              stops,
              { tone: flat((x) => [stops(x)]).some(Boolean) ? "error" : "" },
            ),
            tile(
              "holds",
              "On hold",
              "On hold",
              "Subcontractors with a live work order whose payments are stopped",
              (x) => x.onHold.length,
              { names: flat((x) => x.onHold) },
            ),
          ],
          chips: subHomeChips.map((key) => ({
            key: key.toLowerCase(),
            count: count(key),
          })),
          work,
          chart: launch ? null : charts(groups, now),
        };
      },
    },
  });
}
const billedOn = (g, m) =>
  g.s.one(
    "SELECT 1 FROM ctr_bill_lines l JOIN ctr_bills b ON b.id=l.bill_id WHERE l.company_id=? AND l.measurement_id=? AND l.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state NOT IN ('REJECTED','WITHDRAWN','CANCELLED') LIMIT 1",
    g.s.c,
    m.id,
  );
// Approved work orders of this month for the company home, or null before the
// first one. A work order placed before the ERP is never a purchase.
export function workOrdersThisMonth(deps, actor, codes) {
  if (!enabled(deps, actor)) return null;
  const s = store(deps, actor);
  const rows = codes
    .filter((projectId) => can(actor, moneyView, { projectId }))
    .flatMap((projectId) =>
      read(
        { s, projectId },
        "SELECT amount_paise,approved_on FROM ctr_work_orders WHERE company_id=? AND project_id=? AND source<>'OPENING' AND state IN ('APPROVED','ISSUED','CLOSED') AND approved_on IS NOT NULL AND deleted_at IS NULL",
      ),
    );
  return rows.length
    ? sum(
        rows.filter((r) => monthOf(r.approved_on) === monthOf(today(deps))),
        "amount_paise",
      )
    : null;
}
// What needs a person, beside their approvals.
export function ctrNeeds(deps, actor, projectId) {
  if (!enabled(deps, actor) || !can(actor, subHomeView, { projectId }))
    return [];
  const holds = (...codes) =>
    actor.roles.some(
      (r) =>
        codes.includes(r.code) && (!r.projectId || r.projectId === projectId),
    );
  const site = holds("SE"),
    surveyor = holds("QS"),
    finance = holds("ACCMGR", "ACC"),
    manager = holds("PM");
  const reminders = [...orderReminders(deps,actor,projectId),...financeNeeds(deps,actor,projectId)];
  if (!site && !surveyor && !finance && !manager) return reminders;
  const s = store(deps, actor),
    x = projectData(deps, actor, s, projectId),
    { g } = x,
    now = today(deps),
    old = new Date((deps.clock ?? Date.now)() - 24 * 3600000).toISOString(),
    needs = reminders;
  const need = (
    d,
    title,
    detail,
    since,
    due = null,
    path = d.path,
    id = d.opens ?? d.id,
  ) =>
    needs.push({
      id: "ctr-" + d.id,
      project: projectId,
      module: "ctr",
      kind: "task",
      title: d.reference + " · " + title,
      detail,
      due,
      since,
      updatedAt: since,
      link: link(g, path, id),
    });
  if (site)
    for (const m of x.measurements) {
      if (m.state === "DRAFT" || m.state === "RETURNED")
        need(m, "Measurement to finish", m.name, m.updated_at);
      if (m.state === "TO_SIGN" && m.updated_at < old)
        need(m, "Not signed for a day", m.name, m.updated_at);
    }
  if (surveyor) {
    for (const m of x.measurements)
      if (m.state === "APPROVED" && !billedOn(g, m))
        need(m, "Checked and not billed", m.name, m.checked_on ?? m.updated_at);
    for (const b of x.bills)
      if (b.state === "RETURNED")
        need(b, "The bill was sent back", b.name, b.updated_at);
  }
  if (finance)
    for (const b of x.bills)
      if (b.state === "APPROVED") {
        if (b.hold)
          need(b, "The payment is on hold", b.hold, b.approved_on, b.due_on);
        else if (b.due_on && b.due_on <= offset(now, 7))
          need(b, "The bill is due", b.name, b.approved_on, b.due_on);
      }
  if (manager) {
    for (const n of x.notes.filter(disputed))
      need(n, "Disputed debit note", n.answer_words ?? n.name, n.answered_at);
    for (const l of x.lines)
      if (l.word === "OVER")
        need(
          { id: l.id, reference: l.wbs },
          "Over budget",
          l.name,
          now,
          null,
          comparisonPath,
          "",
        );
  }
  return needs;
}

function orderReminders(deps,actor,projectId){
  if (!isEnabled(deps.db,orderFlag,deps.config.mode,actor.companyId) || !can(actor,moneyView,{projectId})) return [];
  const s=store(deps,actor),repo=repository(deps.db);
  const now=(deps.clock??Date.now)();
  return s.all("SELECT * FROM wf_instances WHERE company_id=? AND project_id=? AND doc_type IN ('CTR_WO','CTR_WO_RELEASE') AND status='SUBMITTED' AND deleted_at IS NULL", s.c,projectId).flatMap(d=>{
    const task=repo.current(d.id);
    // The workflow inbox already shows the approver's task with its 24-hour due date.
    if(!task || now-Date.parse(task.created_at)<=172800000 || !workflow(deps).canRead(actor,d))return [];
    const users=repo.candidates(d,task,new Date(now).toISOString());
    const mine=users.some(u=>u.id===s.me);
    if(mine || !users.some(u=>s.manager(u.id,projectId)===s.me))return [];
    return [{id:"ctr-approval-"+d.id,project:projectId,module:"ctr",kind:"task",
      title:d.doc_no+" · Waiting over 48 hours",detail:users.map(u=>u.name).join(", "),
      since:task.created_at,updatedAt:task.updated_at,due:task.due_by?.slice(0,10),link:link({projectId},orderPath,d.doc_id)}];
  });
}
