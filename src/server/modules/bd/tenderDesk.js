import {
  tenderFlag as flag,
  tenderView as view,
} from "../../../shared/bd.js";
import { libraryFlag, rateView } from "../../../shared/rateSchedules.js";
import {
  bidChecks,
  decisionView,
  goLine,
  liveStages,
  scoreWeights,
  tenderChips,
  tenderCreate,
  tenderSorts,
} from "../../../shared/tenders.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { editions } from "../mdm/books.js";
import { disciplines, states } from "../mdm/masters.js";
import { instant, offset, today } from "../updates/store.js";
import { bdScope, openTender, tenderFilter } from "./access.js";
import { adviceOf } from "./decisions.js";
import { ended, noBid, pages, sees } from "./tenderRead.js";
// The pages of the tenders: the dashboard, the chips and columns of the register, the
// list of the go and no-go, the calendar, and what the form of a new tender offers.
// Every figure counts only the tenders that the person may see.
const india = (column) => `date(${column},'+330 minutes')`;
const week = 7;
// ---------- the register ----------
/** The condition of a chip, with the tender as `t`. */
export function chipSql(chip, deps) {
  check(Object.hasOwn(tenderChips, chip), 422, "Choose a list");
  const now = instant(deps),
    last = offset(today(deps), week);
  return {
    live: `NOT ${ended}`,
    due: `NOT ${ended} AND t.stage NOT IN ('SUBMITTED','OPENED') AND t.submission_at>='${now}' AND ${india("t.submission_at")}<='${last}'`,
    submitted: `NOT ${ended} AND t.stage IN ('SUBMITTED','OPENED')`,
    won: "t.stage='WON'",
    lost: "t.stage='LOST'",
    nobid: noBid("t"),
    all: "1=1",
  }[chip];
}
export function sortSql(sort, closed) {
  check(!sort || Object.hasOwn(tenderSorts, sort), 422, "Choose the order");
  return (
    {
      cost: "t.estimated_paise IS NULL,t.estimated_paise DESC,t.reference",
      number: "t.reference DESC",
    }[sort] ?? `${closed},t.submission_at IS NULL,t.submission_at,t.reference`
  );
}
export function chipCounts(deps, a, s, term) {
  const mine = tenderFilter(a),
    find = term
      ? " AND instr(lower(t.reference||' '||coalesce(t.nit_no,'')||' '||t.name_of_work||' '||coalesce(t.client_name,p.name,'')),?)>0"
      : "";
  return s.one(
    `SELECT ${Object.keys(tenderChips)
      .map((k) => `count(*) FILTER(WHERE ${chipSql(k, deps)}) AS "${k}"`)
      .join()}
     FROM tdr_tenders t LEFT JOIN mdm_catalog p ON p.id=t.client_id WHERE t.company_id=? AND t.deleted_at IS NULL AND ${mine.sql}${find}`,
    s.c,
    ...mine.args,
    ...(term ? [term] : []),
  );
}
const label = (book) => book.code + " " + book.year;
/** What a line of the register says beside the tender itself, read once for a page. */
export function registerExtras(deps, a, s, rows) {
  const ids = JSON.stringify(rows.map((r) => r.id)),
    by = (sql) => Map.groupBy(s.all(sql, s.c, ids), (x) => x.tender),
    among = "company_id=? AND tender_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
    checks = by(
      `SELECT tender_id AS tender,CASE WHEN waived_reason IS NOT NULL THEN 'WAIVED' ELSE met END AS word,count(*) AS n FROM tdr_eligibility WHERE ${among} GROUP BY 1,2`,
    ),
    schedules = by(
      `SELECT x.tender_id AS tender,x.own_place AS place,b.code,b.year_label AS year FROM tdr_schedules x LEFT JOIN ra_sor_books b ON b.id=x.book_id
       WHERE x.company_id=? AND x.tender_id IN (SELECT value FROM json_each(?)) AND x.use_as='PRICE' AND x.deleted_at IS NULL ORDER BY x.position`,
    ),
    deposits = sees(deps, a, "bd.emd.view")
      ? by(`SELECT tender_id AS tender,state,form,issued_on AS issued FROM tdr_emd WHERE ${among} AND kind='EMD' ORDER BY created_at`)
      : null,
    decisions = can(a, decisionView)
      ? by(`SELECT tender_id AS tender,decision,score,state FROM tdr_bid_decisions WHERE ${among} ORDER BY created_at`)
      : null;
  return (r) => {
    const count = Object.fromEntries((checks.get(r.id) ?? []).map((x) => [x.word, x.n])),
      emd = deposits?.get(r.id)?.at(-1),
      decision = decisions?.get(r.id)?.at(-1);
    return {
      nitNo: r.nit_no,
      portal: r.portal,
      bidType: r.bid_type,
      prebidAt: r.prebid_at,
      openingAt: r.opening_at,
      eligibility: { YES: 0, NO: 0, CHECK: 0, WAIVED: 0, ...count },
      schedules: (schedules.get(r.id) ?? []).map((x) => (x.code ? label(x) : { own: x.place })),
      costing: r.costing_id ? "APPROVED" : "NONE",
      // Null: this person may not see it, or there is none yet.
      emd: emd ? (emd.state === "APPROVED" && (emd.issued || emd.form === "EXEMPT") ? "PAID" : emd.state === "APPROVED" ? "TO_PAY" : emd.state) : null,
      decision: decision ? { decision: decision.decision, score: decision.score, state: decision.state } : null,
    };
  };
}
// ---------- what is missing ----------
/** What a tender still needs before its bid goes out, from the record as this person
 *  reads it. A part that the person may not see is null and not a guess. */
export function readinessOf(d) {
  if (!["OPEN", "GO_NO_GO", "COSTING", "IN_APPROVAL", "READY"].includes(d.stage)) return null;
  const paid = (x) => x.state === "APPROVED" && (!!x.issuedOn || x.form === "EXEMPT"),
    wanted = [d.emdPaise && "EMD", d.feePaise && "FEE"].filter(Boolean),
    first = Object.keys(bidChecks).filter((k) => k !== "UPLOADED");
  return [
    ["TENDER", d.paper.state === "APPROVED"],
    ["GO", ["COSTING", "IN_APPROVAL", "READY"].includes(d.stage)],
    ["ELIGIBILITY", d.eligibility.every((e) => ["YES", "WAIVED"].includes(e.met)), d.eligibility.filter((e) => !["YES", "WAIVED"].includes(e.met)).length],
    ["SCHEDULES", d.schedules.some((x) => x.useAs === "PRICE")],
    ["CORRIGENDA", d.addenda.every((x) => x.acknowledgedAt), d.addenda.filter((x) => !x.acknowledgedAt).length],
    ["TASKS", d.tasks.every((x) => x.doneAt), d.tasks.filter((x) => !x.doneAt).length],
    ["DEPOSITS", d.deposits && wanted.every((k) => d.deposits.some((x) => x.kind === k && paid(x)))],
    ["CHECKS", d.results === null ? null : !!d.bid && first.every((k) => d.bid.checklist.includes(k))],
    ["BID", d.results === null ? null : d.bid?.state === "APPROVED"],
  ].map(([code, ok, open = null]) => ({ code, ok, open: ok === false ? open : null }));
}
// ---------- the calendar ----------
const span = 100;
function range(deps, q) {
  const from = q.from ?? today(deps);
  check(date(from), 422, "Check the dates");
  const to = q.to ?? offset(from, 31);
  check(date(to) && from <= to, 422, "Check the dates");
  check(offset(from, span) >= to, 422, "Choose at most three months");
  return { from, to };
}
function eventsOf(deps, a, { from, to }) {
  const s = bdScope(deps, a, view, flag),
    mine = tenderFilter(a),
    kinds = [
      ["PREBID", "t.prebid_at", "", "t.id", "NULL", "NOT " + ended],
      ["SUBMISSION", "t.submission_at", "", "t.id", "NULL", "1=1"],
      ["OPENING", "t.opening_at", "", "t.id", "NULL", "1=1"],
      ["TASK", "k.due_at", "JOIN tdr_team_tasks k ON k.tender_id=t.id AND k.done_at IS NULL AND k.deleted_at IS NULL", "k.id", "k.title", "NOT " + ended],
      ...(sees(deps, a, "bd.emd.view")
        ? [["GUARANTEE", "g.valid_to", "JOIN tdr_emd g ON g.tender_id=t.id AND g.form='BANK_GUARANTEE' AND g.issued_on IS NOT NULL AND coalesce(g.outcome,'HELD')='HELD' AND g.deleted_at IS NULL", "g.id", "g.reference", "1=1"]]
        : []),
    ],
    // A day stands as it is, a time is kept in UTC and belongs to a day in India.
    dayOf = (column) => `CASE WHEN length(${column})=10 THEN ${column} ELSE ${india(column)} END`;
  return s.all(
    "SELECT * FROM (" +
    kinds
      .map(
        ([kind, column, join, id, about, where]) =>
          `SELECT '${kind}' AS kind,${id} AS id,${dayOf(column)} AS day,CASE WHEN length(${column})>10 THEN ${column} END AS at,t.id AS tenderId,t.reference,t.name_of_work AS name,${about} AS about,t.stage
           FROM tdr_tenders t ${join} WHERE t.company_id=? AND t.deleted_at IS NULL AND t.state NOT IN ('REJECTED','WITHDRAWN') AND t.stage<>'CANCELLED' AND ${mine.sql} AND ${where} AND ${column} IS NOT NULL AND ${dayOf(column)} BETWEEN ? AND ?`,
      )
      .join(" UNION ALL ") + ") ORDER BY day,at IS NULL,at,reference,kind",
    ...kinds.flatMap(() => [s.c, ...mine.args, from, to]),
  );
}
export function tenderCalendar(deps, a, q = {}) {
  const days = range(deps, q);
  return { today: today(deps), now: instant(deps), ...days, rows: eventsOf(deps, a, days) };
}
// ---------- the dashboard ----------
const year = (day) => day.slice(0, 4);
export function tenderDashboard(deps, a) {
  const s = bdScope(deps, a, view, flag),
    day = today(deps),
    mine = tenderFilter(a),
    from = `FROM tdr_tenders t WHERE t.company_id=? AND t.deleted_at IS NULL AND ${mine.sql}`,
    all = (columns, where) => s.all(`SELECT ${columns} ${from} AND ${where}`, s.c, ...mine.args),
    live = all("t.reference,t.stage,t.estimated_paise AS paise", `${chipSql("live", deps)} ORDER BY t.reference`),
    due = all("t.id,t.reference,t.submission_at AS at", `${chipSql("due", deps)} ORDER BY t.submission_at`),
    // A bid of the year: the day on which the bids closed.
    sent = s.one(
      `SELECT count(*) AS submitted,count(*) FILTER(WHERE t.stage='WON') AS won,count(*) FILTER(WHERE t.stage='LOST') AS lost ${from} AND t.stage IN ('SUBMITTED','OPENED','WON','LOST') AND substr(${india("t.submission_at")},1,4)=?`,
      s.c,
      ...mine.args,
      year(day),
    ),
    ends = all("t.stage,sum(t.estimated_paise) AS paise,count(*) AS n", `t.stage IN ('WON','LOST') AND substr(${india("t.submission_at")},1,4)='${year(day)}' GROUP BY t.stage`),
    out = tenderFilter(a, "bd.emd.view_all"),
    deposits = sees(deps, a, "bd.emd.view")
      ? s.one(
          `SELECT coalesce(sum(d.amount_paise),0) AS paise,count(DISTINCT d.tender_id) AS tenders FROM tdr_emd d JOIN tdr_tenders t ON t.id=d.tender_id
           WHERE d.company_id=? AND d.deleted_at IS NULL AND t.deleted_at IS NULL AND d.kind='EMD' AND d.state='APPROVED' AND d.issued_on IS NOT NULL AND coalesce(d.outcome,'HELD')='HELD' AND ${out.sql}`,
          s.c,
          ...out.args,
        )
      : null,
    stages = Map.groupBy(live, (r) => r.stage);
  return {
    today: day,
    now: instant(deps),
    year: year(day),
    canCreate: can(a, tenderCreate),
    open: { count: live.length, references: live.slice(0, 6).map((r) => r.reference) },
    due: { count: due.length, first: due[0] ?? null },
    deposits,
    wins: { ...sent, waiting: sent.submitted - sent.won - sent.lost },
    deadlines: eventsOf(deps, a, { from: day, to: offset(day, 2 * week) }).filter((e) => !e.at || e.at >= instant(deps)).slice(0, 12),
    // The budget that the go of a tender approved. What was spent comes with its accounts.
    budgets: all("t.id,t.reference,t.name_of_work AS name,t.bid_cost_budget_paise AS paise", `NOT ${ended} AND t.bid_cost_budget_paise IS NOT NULL ORDER BY t.submission_at IS NULL,t.submission_at`),
    pipeline: [
      ...liveStages.map((stage) => ({ stage, rows: stages.get(stage) ?? [] })).map(({ stage, rows }) => ({ stage, count: rows.length, paise: rows.length ? rows.reduce((n, r) => n + (r.paise ?? 0), 0) : null })),
      ...["WON", "LOST"].map((stage) => {
        const x = ends.find((e) => e.stage === stage);
        return { stage, count: x?.n ?? 0, paise: x?.paise ?? null };
      }),
    ],
    library: libraryOf(deps, a, s, day),
  };
}
/** The editions in force for each discipline, and the newer one that waits. */
function libraryOf(deps, a, s, day) {
  if (!can(a, rateView) || !isEnabled(deps.db, libraryFlag, deps.config.mode, a.companyId)) return null;
  const books = Map.groupBy(editions(s), (b) => b.discipline);
  return disciplines(s)
    .filter((d) => books.has(d.code))
    .map((d) => {
      const codes = Map.groupBy(books.get(d.code), (b) => b.code),
        now = [],
        next = [];
      for (const list of codes.values()) {
        const force = list.find((b) => b.state === "APPROVED" && b.effective_from <= day && (!b.effective_to || b.effective_to >= day));
        if (force) now.push(force.code + " " + force.year_label);
        for (const b of list) if (["DRAFT", "SUBMITTED", "RETURNED"].includes(b.state)) next.push(b.code + " " + b.year_label);
      }
      return { code: d.code, name: d.name, inForce: now, waiting: next };
    });
}
// ---------- go or no-go ----------
const decisionRow = (d) => ({
  id: d.id,
  reference: d.reference,
  tenderId: d.tender_id,
  tender: d.tender,
  name: d.name_of_work,
  client: d.partner ?? d.client_name,
  submissionAt: d.submission_at,
  score: d.score,
  line: goLine,
  advice: adviceOf(d.score),
  decision: d.decision,
  // Somebody decided otherwise than the score says.
  against: d.score !== null && adviceOf(d.score) !== d.decision,
  state: d.state,
  by: d.person,
  on: d.updated_at,
});
const decisionSql = `FROM tdr_bid_decisions d JOIN tdr_tenders t ON t.id=d.tender_id AND t.deleted_at IS NULL LEFT JOIN mdm_catalog p ON p.id=t.client_id JOIN iam_users u ON u.id=d.created_by
  WHERE d.company_id=? AND d.deleted_at IS NULL`,
  decisionColumns = "d.*,t.reference AS tender,t.name_of_work,t.client_name,t.submission_at,p.name AS partner,u.name AS person",
  decisionGroups = {
    waiting: "d.state IN ('DRAFT','SUBMITTED','RETURNED')",
    against: `d.score IS NOT NULL AND (d.score>=${goLine})<>(d.decision='GO')`,
    all: "1=1",
  };
export function decisionList(deps, a, q = {}) {
  const s = bdScope(deps, a, decisionView, flag),
    { page, size } = pages(q),
    mine = tenderFilter(a),
    group = q.group || "all";
  check(Object.hasOwn(decisionGroups, group), 422, "Choose a list");
  const from = `${decisionSql} AND ${mine.sql}`,
    args = [s.c, ...mine.args],
    counts = s.one(
      `SELECT ${Object.entries(decisionGroups)
        .map(([k, sql]) => `count(*) FILTER(WHERE ${sql}) AS "${k}"`)
        .join()} ${from}`,
      ...args,
    );
  return {
    line: goLine,
    counts,
    rows: s
      .all(`SELECT ${decisionColumns} ${from} AND ${decisionGroups[group]} ORDER BY d.state='APPROVED',d.created_at DESC,d.reference DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size)
      .map(decisionRow),
    page: { page, size, total: counts[group] },
  };
}
export function decisionRecord(deps, a, id) {
  const s = bdScope(deps, a, decisionView, flag),
    d = s.one(`SELECT ${decisionColumns} ${decisionSql} AND d.id=?`, s.c, id);
  check(d, 404, "Decision not found");
  const { tender } = openTender(deps, a, d.tender_id, decisionView);
  return {
    ...decisionRow(d),
    type: "TDR_BID_DECISION",
    filedUnder: tender.filed_under,
    reasons: d.reasons,
    risks: d.risks,
    weights: scoreWeights,
    scores: d.scores ? JSON.parse(d.scores) : null,
    budgetPaise: d.bid_cost_budget_paise,
    estimatedPaise: tender.estimated_paise,
    capacityNeededPaise: tender.capacity_needed_paise,
  };
}
// ---------- what the form of a new tender offers ----------
export function tenderOptions(deps, a, q = {}) {
  const s = bdScope(deps, a, tenderCreate, flag),
    day = today(deps),
    chosen = q.opportunityId ? s.find("bd_opportunities", String(q.opportunityId)) : null,
    seesOpportunity = sees(deps, a, "bd.opportunity.view"),
    row = (x) => ({ id: x.id, reference: x.reference, title: x.title, valuePaise: x.value_paise, clientCode: x.client_id ? s.find("mdm_catalog", x.client_id)?.code : null, clientName: x.client_name });
  check(!q.opportunityId || (chosen && seesOpportunity), 404, "Opportunity not found");
  return {
    today: day,
    clients: s.all(
      "SELECT code,min(name) AS name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL AND json_extract(details,'$.kind')='Customer' GROUP BY code ORDER BY 2",
      s.c,
    ),
    disciplines: disciplines(s).map((d) => ({ code: d.code, name: d.name })),
    states: states(s).map((x) => ({ code: x.code, name: x.name })),
    // Editions that were released: a tender is priced from no other.
    books: editions(s)
      .filter((b) => ["APPROVED", "SUPERSEDED"].includes(b.state))
      .map((b) => ({ code: b.code, year: b.year_label, title: b.title, discipline: b.discipline, inForce: b.state === "APPROVED" && b.effective_from <= day && (!b.effective_to || b.effective_to >= day) })),
    people: s
      .all("SELECT id FROM iam_users WHERE company_id=? AND deleted_at IS NULL ORDER BY name", s.c)
      .map((u) => s.person(u.id))
      .filter((u) => u && can(u, view))
      .map((u) => ({ id: u.userId, name: s.find("iam_users", u.userId).name })),
    opportunity: chosen ? row(chosen) : null,
    opportunities: seesOpportunity
      ? s
          .all(
            "SELECT o.* FROM bd_opportunities o WHERE o.company_id=? AND o.state='APPROVED' AND o.stage NOT IN ('WON','LOST') AND o.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM tdr_tenders t WHERE t.opportunity_id=o.id AND t.deleted_at IS NULL) ORDER BY o.reference DESC LIMIT 200",
            s.c,
          )
          .map(row)
      : [],
    me: a.userId,
  };
}
export const deskRoutes = [
  ["get", "/bd/tender-reports/dashboard", view, (d, a) => tenderDashboard(d, a)],
  ["get", "/bd/tender-calendar", view, (d, a, r) => tenderCalendar(d, a, r.query)],
  ["get", "/bd/tender-options", tenderCreate, (d, a, r) => tenderOptions(d, a, r.query)],
  ["get", "/bd/decisions", decisionView, (d, a, r) => decisionList(d, a, r.query)],
  ["get", "/bd/decisions/:id", decisionView, (d, a, r) => decisionRecord(d, a, r.params.id)],
];
