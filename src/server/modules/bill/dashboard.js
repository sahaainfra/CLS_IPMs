// The Client billing dashboard: tiles, bills, decisions, money that comes in and
// the charts. Every sum comes from billingComparison.js and figures.js; what is
// counted here is counted on the server, in the projects of the person.
import {
  ageBuckets,
  billChips,
  homeFlag,
  homePath,
  homeView,
} from "../../../shared/billHome.js";
import {
  billKinds,
  billPrepare,
  billsPath,
  billStates,
  billType,
  certificationRecord,
  certificationType,
  clientSteps,
  overrideType,
  trackerPath,
} from "../../../shared/bill.js";
import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { workflow } from "../../platform/workflow/service.js";
import { lastBill } from "./bills.js";
import { checklist } from "./checklist.js";
import { monthRows, projectComparison, totalOf } from "./billingComparison.js";
import { sum } from "./calc.js";
import { daysAfter } from "./followups.js";
import { billNeeds, link } from "./home.js";
import { contractRules } from "./options.js";
import { billProjects, billScope } from "./service.js";
const steps = ["Draft", ...Object.values(clientSteps).slice(1)],
  // With us and not at the client yet.
  ours = ["DRAFT", "IN_APPROVAL", "APPROVED"];
// The terms and the options of the contract; null before the contract is approved.
export const rulesOf = (g) =>
  g.s.one(
    "SELECT 1 FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  )
    ? contractRules(g)
    : null;
// Which approvals of a project wait, by the bill they are about.
function approvals(g) {
  const flow = workflow(g.deps),
    billOf = {
      [billType]: (id) => id,
      [certificationType]: (id) => g.s.find("bill_certifications", id)?.bill_id,
      [overrideType]: (id) => g.s.find("bill_gate_log", id)?.bill_id,
    },
    out = new Map();
  for (const x of g.s.all(
    `SELECT * FROM wf_instances WHERE company_id=? AND project_id=? AND status='SUBMITTED' AND deleted_at IS NULL AND doc_type IN (${Object.keys(billOf).map((k) => `'${k}'`)})`,
    g.s.c,
    g.projectId,
  )) {
    const id = billOf[x.doc_type](x.doc_id);
    if (!id || !flow.canRead(g.actor, x)) continue;
    const { waitingWith, canAct } = flow.describe(g.actor, x.id),
      old = out.get(id) ?? { names: [], mine: false };
    out.set(id, {
      names: [...new Set([...old.names, ...(waitingWith?.names ?? [])])],
      mine: old.mine || !!canAct?.length,
    });
  }
  return out;
}
// ---------- the bills ----------
const stepDay = (b) =>
  ({
    SUBMITTED: b.submitted_on,
    CHECKED: b.client_check_at?.slice(0, 10),
    RECOMMENDED: b.recommended_on,
    CERTIFIED: b.certified_on,
    PAID: b.paid_on,
  })[b.client_state] ?? null;
function billRows(g, x) {
  const waiting = approvals(g),
    open = new Map(x.figures.receivable.bills.map((b) => [b.id, b])),
    held = Map.groupBy(x.held, (h) => h.billId);
  return g.s
    .all(
      `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND state NOT IN ('SUPERSEDED','WITHDRAWN') AND deleted_at IS NULL
       ORDER BY client_state='PAID',period_to DESC,reference DESC LIMIT 200`,
      g.s.c,
      g.projectId,
    )
    .map((b) => {
      const lines = held.get(b.id) ?? [],
        flow = waiting.get(b.id),
        owed = open.get(b.id),
        withUs = ours.includes(b.state),
        client = b.state === "SUBMITTED",
        due = client ? b.certification_due_on : owed ? owed.dueOn : null,
        late = !!due && due < g.day,
        step = withUs ? billStates[b.state] : clientSteps[b.client_state];
      return {
        id: b.id,
        project: g.projectId,
        reference: b.reference,
        kind: billKinds[b.bill_kind_detail],
        periodFrom: b.period_from,
        periodTo: b.period_to,
        grossPaise: b.gross_paise,
        openPaise: owed?.amountPaise ?? null,
        heldPaise: sum(lines),
        heldLines: lines.length,
        // The word that the client's step has now, with its day.
        step,
        stepOn: withUs ? null : stepDay(b),
        sentBack: b.sent_back,
        due,
        dueFor: client ? "Certification due" : owed ? "Payment due" : null,
        daysLate: late ? daysAfter(g.day, due) : 0,
        owner: flow?.names.join(", ") || null,
        // What the shared list and the alert strip of every dashboard read.
        title: b.reference + " · " + step,
        label: step,
        status: late ? "Late" : b.client_state === "PAID" ? "Done" : "Waiting",
        chips: [
          withUs && "Draft",
          flow?.mine && "Waiting with me",
          client && "With the client",
          owed && "Certified not paid",
          owed && late && "Overdue",
          lines.length > 0 && "Held lines",
        ].filter(Boolean),
        stepBar: {
          steps,
          at: withUs ? 0 : Object.keys(clientSteps).indexOf(b.client_state),
        },
        link: link(billsPath, g.projectId, b.id),
      };
    });
}
// ---------- the next bill ----------
// The draft of work on its way, or the period after the last bill.
export function nextBill(g, rules) {
  if (!rules) return null;
  const draft = g.s.one(
    `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail<>'ESCALATION' AND state IN (${ours.map((x) => `'${x}'`)}) AND deleted_at IS NULL ORDER BY period_to,reference LIMIT 1`,
    g.s.c,
    g.projectId,
  );
  if (draft) {
    const lines = checklist(g, rules, draft),
      least = lines.find((l) => l.key === "MIN_INTERIM_BILL");
    return {
      id: draft.id,
      projectId: g.projectId,
      reference: draft.reference,
      cutOffOn: draft.period_to,
      amountPaise: draft.gross_paise,
      minimumPaise: least.minimumPaise ?? null,
      minimumMet: least.word !== "MISSING",
      lines,
      bill: draft,
    };
  }
  const last = lastBill(g),
    month = new Date((last?.period_to ?? g.day).slice(0, 7) + "-01T00:00:00Z");
  // The month after the last bill ends on its last day.
  month.setUTCMonth(month.getUTCMonth() + (last ? 2 : 1));
  month.setUTCDate(0);
  return {
    id: null,
    projectId: g.projectId,
    reference: null,
    cutOffOn: month.toISOString().slice(0, 10),
    amountPaise: 0,
    minimumPaise: rules.opt("min_interim_bill") ? rules.terms.minimumPaise : null,
    minimumMet: null,
    lines: [],
    bill: null,
  };
}
// ---------- what only a person can decide ----------
// Facts and amounts; the page makes the sentences, in the language of the reader.
function decisions(g, x, next) {
  const out = [];
  for (const b of x.figures.receivable.bills.filter((r) => r.short && r.daysLate))
    out.push({
      id: "short-" + b.id,
      kind: "SHORT",
      no: b.reference,
      amountPaise: b.amountPaise,
      days: b.daysLate,
      link: link(trackerPath, g.projectId, b.id),
    });
  for (const [billId, lines] of Map.groupBy(x.held, (h) => h.billId))
    out.push({
      id: "held-" + billId,
      kind:
        next?.id === billId && next.minimumMet === false ? "HELD_SMALL" : "HELD",
      no: lines[0].reference,
      count: lines.length,
      amountPaise: sum(lines),
      minimumPaise: next?.id === billId ? next.minimumPaise : null,
      reasons: lines.map((l) => [l.sourceNo, l.reason].filter(Boolean).join(": ")),
      link: link(billsPath, g.projectId, billId),
    });
  for (const x2 of x.figures.guarantees)
    out.push({
      id: "guarantee-" + x2.id,
      kind: x2.word === "EXPIRING" ? "GUARANTEE_ENDS" : "GUARANTEE_SHORT",
      no: x2.number,
      projectName: x.name,
      amountPaise: x2.amountPaise,
      on: x2.validTo,
      link: link("/bill/guarantees", g.projectId, x2.id),
    });
  for (const b of x.figures.waiting.bills.filter((r) => r.dueOn && r.dueOn < g.day))
    out.push({
      id: "certification-" + b.id,
      kind: "CERTIFICATION_LATE",
      no: b.reference,
      amountPaise: b.grossPaise,
      days: daysAfter(g.day, b.dueOn),
      link: link(trackerPath, g.projectId, b.id),
    });
  return out.map((d) => ({ project: g.projectId, ...d }));
}
// ---------- charts ----------
const bucketOf = (days) =>
  days <= 0 ? "NOT_DUE" : days <= 30 ? "D30" : days <= 60 ? "D60" : days <= 90 ? "D90" : "OLD";
function charts(groups) {
  const months = groups.map((x) => monthRows(x.g)),
    keys = Object.keys(months[0][0]).filter((k) => k !== "month"),
    open = groups.flatMap((x) => x.figures.receivable.bills);
  return {
    // A month counts only where every chosen project knows it.
    months: months[0].map((m, i) => ({
      month: m.month,
      ...Object.fromEntries(
        keys.map((k) => {
          const values = months.map((list) => list[i][k]);
          return [k, values.includes(null) ? null : values.reduce((a, b) => a + b, 0)];
        }),
      ),
    })),
    ages: Object.keys(ageBuckets).map((key) => {
      const own = open.filter((b) => bucketOf(b.daysLate) === key);
      return { key, count: own.length, amountPaise: sum(own) };
    }),
    // From the submission to the certification, against the days of the contract.
    certification: groups.flatMap((x) =>
      x.g.s
        .all(
          `SELECT id,reference,submitted_on,certified_on,certification_due_on FROM bill_bills WHERE company_id=? AND project_id=? AND state IN ('SUBMITTED','CERTIFIED') AND submitted_on IS NOT NULL AND deleted_at IS NULL
           ORDER BY submitted_on DESC,reference LIMIT 6`,
          x.g.s.c,
          x.g.projectId,
        )
        .reverse()
        .map((b) => ({
          id: b.id,
          reference: b.reference,
          days: daysAfter(b.certified_on ?? x.g.day, b.submitted_on),
          expected: b.certification_due_on
            ? daysAfter(b.certification_due_on, b.submitted_on)
            : null,
          running: !b.certified_on,
        })),
    ),
  };
}
const first = (rows, key) => rows.map((r) => r[key]).filter(Boolean).sort()[0] ?? null;
function load(deps, actor, projects, asked) {
  const groups = projects.map((p) => {
      const g = billScope(deps, actor, p.code, homeView, homeFlag),
        x = projectComparison(g),
        next = nextBill(g, rulesOf(g));
      return { ...x, g, next, bills: billRows(g, x) };
    }),
    total = totalOf(groups),
    of = (key) => groups.map((x) => x.figures[key]),
    all = (read) => groups.flatMap(read),
    waiting = all((x) => x.figures.waiting.bills),
    open = all((x) => x.figures.receivable.bills),
    held = all((x) => x.held),
    work = all((x) => x.bills),
    coming = groups
      .map((x) => x.next)
      .filter(Boolean)
      .sort((a, b) => a.cutOffOn.localeCompare(b.cutOffOn)),
    next = coming.find((n) => n.reference) ?? coming[0] ?? null,
    count = (key) => work.filter((r) => key === "All" || r.chips.includes(key)).length;
  const tile = (key, chip, formula, value, more = {}) => ({
    key,
    chip,
    formula,
    unit: "paise",
    link: homePath + "?" + new URLSearchParams({ project: asked, chip }),
    value: groups.reduce((n, x) => n + value(x), 0),
    values: groups.map(value),
    ...more,
  });
  return {
    extra: {
      available: projects,
      comparison: groups.map((x) => ({
        projectId: x.projectId,
        name: x.name,
        contractNo: x.contractNo,
        salePaise: x.salePaise,
        planPaise: x.planPaise,
        billedPaise: x.billedPaise,
        certifiedPaise: x.certifiedPaise,
        receivedPaise: x.receivedPaise,
        balancePaise: x.balancePaise,
        againstPlanPaise: x.againstPlanPaise,
        billedBp: x.billedBp,
        word: x.word,
        parts: x.parts,
        escalation: x.escalation,
        extra: x.extra,
      })),
      total,
      decisions: groups
        .flatMap((x) => decisions(x.g, x, x.next))
        .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)),
      todo: groups.flatMap((x) => billNeeds(deps, actor, x.projectId)),
      due: open
        .map((b) => ({
          id: b.id,
          reference: b.reference,
          amountPaise: b.amountPaise,
          on: b.dueOn,
          daysLate: b.daysLate,
        }))
        .sort((a, b) => (a.on ?? "9").localeCompare(b.on ?? "9"))
        .slice(0, 4),
      guarantees: all((x) => x.figures.guarantees.map((v) => ({ ...v, projectId: x.projectId }))),
      byProject: Object.fromEntries(
        groups.map((x) => [
          x.projectId,
          {
            open: x.bills.filter((b) => b.status !== "Done").length,
            late: x.bills.filter((b) => b.status === "Late").length,
          },
        ]),
      ),
      rights: {
        prepare: groups.some((x) => can(actor, billPrepare, { projectId: x.projectId })),
        certify: groups.some((x) =>
          can(actor, certificationRecord, { projectId: x.projectId }),
        ),
      },
    },
    tiles: [
      tile(
        "billed",
        "All",
        "Certified bills and bills with the client, gross and without escalation, against the billing plan of the budget up to the end of last month",
        (x) => x.billedPaise,
        {
          againstPlanPaise: total.againstPlanPaise,
          planPaise: total.planPaise,
          word: total.word,
        },
      ),
      tile("certified", "All", "Gross of the certifications that we accepted, without escalation", (x) => x.certifiedPaise, {
        bp: total.certifiedBp,
      }),
      tile("waiting", "With the client", "Gross of the bills that wait for the client's certification", (x) => x.figures.waiting.amountPaise, {
        count: waiting.length,
        dueOn: first(waiting, "dueOn"),
      }),
      tile("receivable", "Certified not paid", "Certified net of each bill, less the money received for it", (x) => x.figures.receivable.amountPaise, {
        dueOn: first(open.filter((b) => !b.daysLate), "dueOn"),
        overduePaise: sum(of("overdue")),
        days: Math.max(0, ...of("overdue").map((o) => o.days)),
        tone: sum(of("overdue")) ? "error" : "",
      }),
      tile("overdue", "Overdue", "Certified net after its due date, less the money received", (x) => x.figures.overdue.amountPaise, {
        days: Math.max(0, ...of("overdue").map((o) => o.days)),
        tone: sum(of("overdue")) ? "error" : "",
      }),
      tile("receivedMonth", "All", "Receipts of this month that the Accounts Manager approved", (x) => x.figures.receivedThisMonthPaise),
      tile("held", "Held lines", "Lines of our drafts that a gate holds, from the log of the gates", (x) => sum(x.held), {
        count: held.length,
        reasons: [...new Set(held.map((h) => h.sourceNo ?? h.reason))],
        tone: held.length ? "error" : "",
      }),
      tile("unbilled", "Draft", "Approved measurements and achieved stages that are not with the client yet", (x) => x.unbilled.amountPaise, {
        entries: sum(groups.map((x) => x.unbilled), "entries"),
        stages: sum(groups.map((x) => x.unbilled), "stages"),
        unpriced: sum(groups.map((x) => x.unbilled), "unpriced"),
      }),
      tile(
        "kept",
        "All",
        "Retention, security deposit and milestone money that the client keeps",
        (x) => x.figures.retentionPaise + x.figures.securityPaise + x.figures.withheldPaise,
        {
          retentionPaise: of("retentionPaise").reduce((a, b) => a + b, 0),
          securityPaise: of("securityPaise").reduce((a, b) => a + b, 0),
          withheldPaise: of("withheldPaise").reduce((a, b) => a + b, 0),
        },
      ),
      tile("advance", "All", "Mobilisation advance received, less what the bills took back", (x) => x.figures.advanceOutstandingPaise, {
        securedPaise: of("securedOutstandingPaise").reduce((a, b) => a + b, 0),
      }),
      tile("guarantees", "All", "Guarantees that end before the work does, or within 60 days", (x) => x.figures.guarantees.length, {
        unit: "count",
      }),
      tile("nextBill", "Draft", "The bill that is prepared now, up to its cut-off day", (x) => x.next?.amountPaise ?? 0, {
        value: next?.amountPaise ?? 0,
        reference: next?.reference ?? null,
        cutOffOn: next?.cutOffOn ?? null,
        minimumPaise: next?.minimumPaise ?? null,
        minimumMet: next?.minimumMet ?? null,
      }),
    ],
    chips: billChips.map((key) => ({ key: key.toLowerCase(), count: count(key) })),
    work,
    chart: charts(groups),
  };
}
const order = ["SHORT", "HELD_SMALL", "HELD", "CERTIFICATION_LATE", "GUARANTEE_ENDS", "GUARANTEE_SHORT"];
export function getHome(deps, { actor, query: q = {} }) {
  const projectId = q.projectId || "all",
    projects = billProjects(deps, actor, projectId, homeView, homeFlag);
  return buildHome(actor, {
    module: "bill",
    projectId,
    deps,
    sections: {
      permission: homeView,
      projects: projects.map((p) => ({ code: p.code, name: p.name })),
      clock: deps.clock,
      load: ({ projects: chosen }) => load(deps, actor, chosen, projectId),
    },
  });
}
export const routes = [["get", "/bill/home", homeView, getHome]];
