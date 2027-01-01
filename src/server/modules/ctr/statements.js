import { createHash } from "node:crypto";
import { cash } from "../../../shared/rupees.js";
import {
  confirmSend,
  statementFlag as flag,
  statementKinds,
  statementReportKey,
  statementView as view,
} from "../../../shared/subStatements.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today } from "../updates/store.js";
import { projectData } from "./home.js";
import { role } from "./financeLedger.js";
import { chooseProject } from "./service.js";
import { settingOf } from "./values.js";
import {
  approved,
  dayWords,
  makers,
  payableOf,
  quartersOf,
  sum,
  taken,
} from "./statementRows.js";
const open = ["APPROVED", "ISSUED", "CLOSED"];
// The papers of one project that a statement reads, kept to one subcontractor
// and one work order.
export function book(deps, actor, projectId, { firmId, orderId, from, to }) {
  const s = store(deps, actor),
    data = projectData(deps, actor, s, projectId),
    mine = (d) =>
      (!firmId || d.firm === firmId) &&
      (!orderId || (d.work_order_id ?? d.id) === orderId),
    of = (kind) => data.all.filter((d) => d.kind === kind && mine(d)),
    // The company, the project and the papers of its orders.
    own = (sql) => s.all(sql, s.c, projectId),
    lines = Map.groupBy(
      own(
        "SELECT * FROM ctr_bill_adjustments WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY position",
      ),
      (l) => l.bill_id,
    ),
    carried = new Map(
      own(
        "SELECT work_order_id AS id,sum(certified_paise) AS paise FROM ctr_work_order_items WHERE company_id=? AND project_id=? AND deleted_at IS NULL GROUP BY work_order_id",
      ).map((r) => [r.id, r.paise]),
    ),
    changes = Map.groupBy(
      own(
        "SELECT work_order_id,rev_no,change_paise FROM ctr_wo_revisions WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND deleted_at IS NULL",
      ),
      (r) => r.work_order_id,
    );
  const orders = of("ORDER")
      .filter((o) => open.includes(o.state))
      .map((o) => ({
        ...o,
        carried: carried.get(o.id) ?? 0,
        changes: changes.get(o.id) ?? [],
      })),
    bills = of("BILL").map((b) => ({
      ...b,
      figures: JSON.parse(b.bill_json || "{}"),
      lines: (lines.get(b.id) ?? []).map((l) => ({
        ...l,
        paise: l.amount_paise,
      })),
      // A payment from before the payment runs of Accounts has no day of its own.
      paid_on: b.paid_on ?? b.due_on ?? b.approved_on,
    }));
  return {
    deps,
    actor,
    s,
    projectId,
    firmId,
    orderId,
    from,
    to,
    day: to,
    orders,
    bills,
    items: data.items.filter((i) => orders.some((o) => o.id === i.orderId)),
    notes: of("NOTE"),
    advances: of("ADVANCE"),
    releases: of("RELEASE"),
    accounts: of("ACCOUNT"),
    onBills: new Set(
      bills
        .filter((b) => !["CANCELLED", "WITHDRAWN"].includes(b.state))
        .flatMap((b) => b.lines.map((l) => l.source_id)),
    ),
    section: () => settingOf(s, projectId, "ctr.tax.tds_section"),
  };
}
// What is kept back from the subcontractor on the last day of the statement.
export function heldOf(x) {
  const past = (rows) => approved(rows).filter((r) => r.approved_on <= x.to),
    bills = past(x.bills),
    of = (code) => bills.reduce((n, b) => n + taken(b, code), 0),
    out = (kind) =>
      sum(
        past(x.releases).filter((r) => r.kindCode === kind),
        "amount_paise",
      ),
    left =
      sum(x.orders, "advance_paid_paise") -
      sum(x.orders, "advance_recovered_paise") +
      sum(past(x.advances), "amount_paise") -
      of("ADVANCE"),
    until = x.orders
      .filter((o) => o.guarantee_to && o.advance > 0)
      .map((o) => o.guarantee_to)
      .sort()[0];
  return {
    retention:
      sum(x.orders, "retention_held_paise") +
      of("RETENTION") -
      out("RETENTION"),
    security:
      sum(x.orders, "security_held_paise") + of("SECURITY") - out("SECURITY"),
    advance: left,
    guaranteeTo: left > 0 ? (until ?? null) : null,
    notes: sum(
      approved(x.notes).filter((n) => n.day >= x.from && n.day <= x.to),
      "amount_paise",
    ),
  };
}
// The subcontractors of these projects who have an order, with their orders.
function choices(s, projects) {
  const marks = projects.map(() => "?").join(),
    codes = projects.map((p) => p.code);
  const orders = s.all(
    `SELECT o.id,o.reference,o.project_id AS project,o.subcontractor_id AS firm,p.name FROM ctr_work_orders o JOIN ctr_subcontractors r ON r.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id
     WHERE o.company_id=? AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED','CLOSED') AND o.project_id IN (${marks}) ORDER BY p.name,o.reference`,
    s.c,
    ...codes,
  );
  return {
    orders: orders.map(({ id, reference, project, firm }) => ({
      id,
      reference,
      project,
      firm,
    })),
    parties: [
      ...new Map(
        orders.map((o) => [o.firm, { id: o.firm, name: o.name }]),
      ).values(),
    ],
  };
}
export function periodOf(deps, { from, to }) {
  const day = today(deps),
    last = to || day,
    first = from || last.slice(0, 8) + "01";
  check(date(first) && date(last) && first <= last, 422, "Check the dates");
  return { from: first, to: last };
}
const personal = ["account", "retention", "advance", "workorder", "material"];
// One statement: the choices of the page, the table with its totals, and the
// money held.
export function statement(deps, { actor, params, query = {} }) {
  const kind = statementKinds.find(([key]) => key === params.kind);
  check(kind, 404, "Statement unavailable");
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  const { projects } = chooseProject(deps, actor, "all", view),
    asked = query.projectId || "all",
    chosen = projects.filter((p) => asked === "all" || p.code === asked);
  check(chosen.length, 403, "Subcontracts access denied");
  const s = store(deps, actor),
    { from, to } = periodOf(deps, query),
    { orders, parties } = choices(s, chosen);
  const order =
    query.workOrderId &&
    orders.find((o) => [o.id, o.reference].includes(query.workOrderId));
  check(!query.workOrderId || order, 404, "Work order unavailable");
  const wanted = query.subcontractorId || order?.firm,
    // A ledger belongs to one subcontractor. The others may show them all.
    party = wanted
      ? parties.find((p) => p.id === wanted)
      : personal.includes(kind[0])
        ? parties[0]
        : null;
  check(!wanted || party, 404, "Subcontractor unavailable");
  check(
    !order || order.firm === party?.id,
    422,
    "Choose a work order of this subcontractor",
  );
  const firm = party && s.find("ctr_subcontractors", party.id);
  const base = {
    kind: kind[0],
    title: kind[2],
    day: today(deps),
    from,
    to,
    projects,
    project: asked,
    parties,
    orders: orders.filter((o) => !party || o.firm === party.id),
    workOrderId: order?.id ?? "",
    subcontractor: party && {
      ...party,
      reference: firm.reference,
      pan: firm.pan ? "•••• " + firm.pan.slice(-4) : "",
    },
    canSend: chosen.some(
      (p) =>
        can(actor, confirmSend, { projectId: p.code }) &&
        role({ actor, projectId: p.code }, "ACCMGR", "CFO"),
    ),
  };
  if (personal.includes(kind[0]) && !party)
    return { ...base, columns: [], rows: [], totals: {}, held: null };
  const books = chosen
    .map((p) =>
      book(deps, actor, p.code, {
        firmId: party?.id ?? null,
        orderId: order?.id ?? null,
        from,
        to,
      }),
    )
    .filter((x) => x.orders.length || chosen.length === 1);
  const parts = books.map((x) => makers[kind[0]](x)),
    rows = parts.flatMap((p) => p.rows),
    [first] = parts;
  const totals = {};
  for (const c of first?.columns ?? []) {
    const known = parts.map((p) => p.totals[c.key]).filter((v) => v != null);
    if (!known.length) continue;
    totals[c.key] = known.every(Number.isFinite)
      ? known.reduce((n, v) => n + v, 0)
      : known[0];
    if (c.type === "percent") delete totals[c.key];
  }
  if (kind[0] === "workorder" && totals.ordered)
    totals.usedBp = Math.round((totals.billed * 10000) / totals.ordered);
  const word = parts.find((p) => p.totals.paidWord)?.totals.paidWord;
  if (word && totals.paid == null) totals.paidWord = word;
  const held = party
    ? books.map(heldOf).reduce(
        (to, h) => ({
          retention: to.retention + h.retention,
          security: to.security + h.security,
          advance: to.advance + h.advance,
          notes: to.notes + h.notes,
          guaranteeTo:
            [to.guaranteeTo, h.guaranteeTo].filter(Boolean).sort()[0] ?? null,
        }),
        {
          retention: 0,
          security: 0,
          advance: 0,
          notes: 0,
          guaranteeTo: null,
        },
      )
    : null;
  return {
    ...base,
    columns: [
      ...(books.length > 1
        ? [{ key: "project", label: "Project", width: 10 }]
        : []),
      ...(first?.columns ?? []).filter((c) => !(party && c.key === "firm")),
    ],
    rows,
    totals,
    held,
    ...(party && {
      closing: books.reduce((n, x) => n + payableOf(x), 0),
      hold: [
        ...new Set(
          books.flatMap((x) =>
            approved(x.bills)
              .map((b) => b.hold)
              .filter(Boolean),
          ),
        ),
      ].join(" · "),
    }),
    ...(kind[0] === "workorder" && {
      budget: parts.flatMap((p) => p.budget ?? []),
      waiting: parts.flatMap((p) => p.waiting),
    }),
    ...(["retention", "advance"].includes(kind[0]) && {
      guarantees: parts.flatMap((p) => p.guarantees),
    }),
    ...(kind[0] === "recoveries" && { byKind: grouped(parts, "byKind") }),
    ...(kind[0] === "material" && {
      recovered: parts.flatMap((p) => p.recovered),
    }),
    ...(kind[0] === "tds" && { quarters: quartersOf(rows) }),
    adviser: !!first?.adviser,
  };
}
const grouped = (parts, key) =>
  Object.entries(
    Object.groupBy(
      parts.flatMap((p) => p[key]),
      (r) => r.name,
    ),
  ).map(([name, own]) => ({ name, paise: sum(own, "paise") }));
const percent = (bp) =>
  bp == null ? "" : String(Number((bp / 100).toFixed(2))) + " %";
// The words under the table of a paper.
function notesOf(x) {
  const h = x.held,
    budget = x.budget?.[0]?.total,
    waiting = x.budget?.[0]?.waiting;
  return [
    x.adviser && "Settings to be confirmed by the tax adviser",
    h &&
      "Money held on " +
        dayWords(x.to) +
        ": retention " +
        cash(h.retention) +
        (h.security ? ", security deposit " + cash(h.security) : "") +
        ", advance left " +
        cash(h.advance) +
        (h.guaranteeTo
          ? " (guarantee to " + dayWords(h.guaranteeTo) + ")"
          : ""),
    x.kind !== "account" &&
      x.closing != null &&
      "Payable " + cash(x.closing) + (x.hold ? ", on hold: " + x.hold : ""),
    ...(x.waiting ?? []).map(
      (w) =>
        w.order +
        " Rev " +
        w.revision +
        " waits for approval: " +
        cash(w.paise),
    ),
    budget &&
      "Budget " +
        cash(budget.budget) +
        ", left " +
        cash((waiting ?? budget).left) +
        ", used " +
        percent((waiting ?? budget).usedBp),
    ...(x.guarantees ?? []).map(
      (b) =>
        b.bank +
        " " +
        b.number +
        ": " +
        cash(b.amount) +
        " to " +
        dayWords(b.validTo),
    ),
    ...(x.quarters ?? []).map(
      (q) => q.name + ": TDS " + cash(q.paise) + " on " + cash(q.base),
    ),
    x.recovered?.length &&
      "Recovered: " +
        x.recovered.map((r) => r.name + " " + cash(r.paise)).join(", "),
    "Payments: Not posted yet (Step 23)",
  ]
    .filter(Boolean)
    .join(" · ");
}
// The columns and rows of a paper: dates, quantities and shares as words.
export function printable(x) {
  const shown = {
    day: dayWords,
    percent,
    quantity: (n) => (n == null ? "" : (n / 1000).toFixed(3)),
  };
  const row = (r) =>
    Object.fromEntries(
      x.columns.map((c) => [
        c.key,
        shown[c.type]
          ? shown[c.type](r[c.key])
          : (r[c.key] ?? (c.type === "money" ? null : "")),
      ]),
    );
  const [first] = x.columns;
  return {
    columns: x.columns.map(({ type, ...c }) => ({
      ...c,
      ...(type === "money" && { type }),
    })),
    rows: x.rows.map(row),
    totals: { ...row(x.totals), [first.key]: "Total" },
  };
}
export function statementSheet(deps, actor, q) {
  const x = statement(deps, { actor, params: { kind: q.kind }, query: q });
  check(x.columns.length, 422, "Nothing to print");
  const result = {
    key: "statement-" + x.kind,
    logKey: statementReportKey,
    projectId: x.project,
    asOf: x.to,
    from: x.from,
    to: x.to,
    title: x.title,
    name: [
      x.subcontractor?.name,
      x.orders.find((o) => o.id === x.workOrderId)?.reference,
    ]
      .filter(Boolean)
      .join(" · "),
    filters: {
      kind: x.kind,
      subcontractorId: x.subcontractor?.id ?? "",
      workOrderId: x.workOrderId,
    },
    ...printable(x),
    notes: notesOf(x),
  };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function statementFile(deps, r) {
  check(["pdf", "xlsx"].includes(r.query.format), 422, "Choose Excel or PDF");
  return reportPaper(
    deps,
    r.actor,
    statementSheet(deps, r.actor, { ...r.query, kind: r.params.kind }),
    r.query,
  );
}
