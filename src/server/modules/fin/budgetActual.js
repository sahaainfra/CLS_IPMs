import {
  bcaFlag,
  bcaGroups,
  bcaLevels,
  bcaView,
  bcaWords,
  bookedSources,
  directHeads,
  machineAccounts,
  noHead,
  shareAccount,
} from "../../../shared/budgetActual.js";
import { level } from "../../../client/modules/bud/ledgerValues.js";
import { can } from "../../platform/authz/index.js";
import { current, documents, effective } from "../bud/service.js";
import { entries, payrollEntries } from "../bud/ledger.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { board } from "../plan/home.js";
import { projectRows } from "../proj/index.js";
import { unbilledWork } from "../site/measures.js";
import { today } from "../updates/store.js";
import { finScope } from "./access.js";
import { salaryFree } from "./salary.js";
import { paperLinks } from "./trace.js";
// The budget in force against what is committed, what is spent and what the work
// done has earned. Each figure has one source: the budget is Step 12, a
// commitment and the cost of a receipt, a bill or the labour is its cost ledger,
// and a cost that no module sends there comes from the books. Work that is
// measured and not billed moves from committed to actual. Nothing is kept here.
/** The moment at which an Indian day ends. */
export const endOf = (day) => day + "T18:30:00.000Z";
export function bcaScope(deps, a, asked, right = bcaView) {
  const s = finScope(deps, a, right, bcaFlag),
    projects = projectRows(deps.db, s.c, (code) =>
      can(a, right, { projectId: code }),
    );
  check(projects.length, 403, "Project access denied");
  const wanted = asked && asked !== "all" ? String(asked) : projects[0].code;
  check(
    projects.some((p) => p.code === wanted),
    403,
    "Project access denied",
  );
  return {
    deps,
    actor: a,
    s,
    projects: projects.map(({ code, name }) => ({ code, name })),
    projectId: wanted,
  };
}
/** The budget that was in force on a day: the newest revision that had its last
 * approval by then. */
export function budgetOn(g, day) {
  if (day >= today(g.deps)) return current(g) ?? null;
  const at = new Map(
    g.s
      .all(
        `SELECT w.doc_id id,max(h.created_at) at FROM wf_instances w JOIN wf_history h ON h.instance_id=w.id AND h.action='approve'
         WHERE w.company_id=? AND w.doc_type='BUD_BUDGET' AND w.project_id=? AND w.status='APPROVED' GROUP BY w.doc_id`,
        g.s.c,
        g.projectId,
      )
      .map((r) => [r.id, r.at]),
  );
  return (
    documents(g, "BUDGET").find(
      (d) =>
        ["APPROVED", "SUPERSEDED"].includes(d.state) &&
        (at.get(d.id) ?? d.created_at) < endOf(day),
    ) ?? null
  );
}
function codesOf(s) {
  return new Map(
    s
      .all(
        "SELECT c.code,c.name,h.code head,h.name head_name,h.cost_class class,coalesce(p.code,h.code) top FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id LEFT JOIN fin_cost_heads p ON p.id=h.parent_id WHERE c.company_id=? AND c.deleted_at IS NULL",
        s.c,
      )
      .map((r) => [r.code, r]),
  );
}
// The first chart numbers the direct heads; a category of Step 12 is asked first.
const topHeads = { 2: "LABOUR", 3: "EQUIPMENT", 4: "SUBCONTRACT" };
/** Where a cost stands on the page: its group and its head. The class of the head
 * of its cost code decides, never the first letters of the code. */
function placer(s) {
  const codes = codesOf(s);
  return ({ category = null, costCode = null, account = "" }) => {
    if (["CONTINGENCY", "RESERVE"].includes(category))
      return { group: category, head: category };
    const code = codes.get(costCode);
    if (account === shareAccount || code?.class === "HEAD_OFFICE")
      return { group: "HEAD_OFFICE", head: "HEAD_OFFICE" };
    if (
      code?.class === "SITE_OVERHEAD" ||
      (category === "OVERHEAD" && code?.class !== "DIRECT")
    )
      return { group: "SITE_OVERHEAD", head: code?.head ?? noHead };
    if (Object.hasOwn(directHeads, category ?? ""))
      return { group: "DIRECT", head: category };
    if (code)
      return {
        group: "DIRECT",
        head:
          code.head === "1.6"
            ? "PLANT_CONCRETE"
            : code.top === "1"
              ? "MATERIAL"
              : (topHeads[code.top] ?? "OTHER"),
      };
    if (machineAccounts.includes(account))
      return { group: "DIRECT", head: "EQUIPMENT" };
    return { group: "SITE_OVERHEAD", head: noHead };
  };
}
/** The cost of a project that only the books have, line by line. What is taken
 * back by then is left out with its reversal. */
function bookedCost(g, day, known) {
  const { s, actor, projectId } = g;
  return s
    .all(
      `SELECT l.id,a.code account,a.name account_name,l.cost_code,l.wbs_code,l.debit_paise-l.credit_paise paise,l.partner_name,j.id journal_id,j.number,j.posting_date,j.module,j.source_type,j.source_id,j.source_no,j.narration
       FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
       WHERE l.company_id=?1 AND l.profit_centre=?2 AND a.kind='EXPENSE' AND j.posting_date<=?3
       AND (j.source_type IN (SELECT value FROM json_each(?4)) OR l.event_name IN (SELECT value FROM json_each(?5)))
       AND j.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM fin_journals r WHERE r.reverses_id=j.id AND r.posting_date<=?3)
       ORDER BY j.posting_date,j.number,l.line_no`,
      s.c,
      projectId,
      day,
      JSON.stringify(bookedSources.sources),
      JSON.stringify(bookedSources.events),
    )
    .filter((l) => !known.has(l.source_no))
    .map((l) => {
      const open = salaryFree(actor, l.module, projectId),
        salary = l.module === "pay";
      return {
        measure: "ACTUAL",
        source: "BOOKS",
        account: l.account,
        // Without the right for salaries they are in the total and in no row of
        // their own.
        costCode: open ? (l.cost_code ?? null) : null,
        wbs: open ? l.wbs_code : null,
        item: null,
        paise: l.paise,
        salary,
        hidden: !open,
        day: l.posting_date,
        number: open ? (l.source_no ?? l.number) : null,
        party: open ? l.partner_name : null,
        note: open ? l.narration : null,
        paper: open ? { type: l.source_type, id: l.source_id } : null,
        journal: open ? l.number : null,
      };
    });
}
// How much of each work is done, from the activities of the approved programme,
// weighed by their days.
function progress(g) {
  const activities = board(g)?.activities ?? [],
    days = (a) => 1 + (Date.parse(a.finish) - Date.parse(a.starts)) / 86400000;
  return new Map(
    [...Map.groupBy(activities.filter((a) => a.wbs_code && !a.milestone), (a) => a.wbs_code)].map(
      ([code, list]) => {
        const all = list.reduce((n, a) => n + days(a), 0),
          done = list.reduce(
            (n, a) =>
              n + days(a) * (a.progress_bp ?? (a.state === "Done" ? 10000 : 0)),
            0,
          );
        return [code, all ? Math.round(done / all) : 0];
      },
    ),
  );
}
const indiaDay = (at) =>
  new Date(Date.parse(at) + 19800000).toISOString().slice(0, 10);
/** Every budget line, commitment and cost behind the page, each once.
 * @param {any} g @param {string} day */
export function costFacts(g, day) {
  const { s, projectId } = g,
    place = placer(s),
    budget = budgetOn(g, day),
    lines = budget ? effective(g, budget) : [],
    done = day >= today(g.deps) ? progress(g) : null,
    rows = entries(g, endOf(day)),
    payroll = payrollEntries(g),
    salaries = can(g.actor, "pay.salary.view", { projectId }),
    facts = [];
  for (const l of lines)
    facts.push({
      measure: "BUDGET",
      source: "BUDGET",
      ...place({ category: l.category, costCode: l.cost_code }),
      costCode: l.cost_code,
      wbs: l.wbs_code || null,
      item: l.resource,
      paise: l.amount_paise,
      earned:
        done?.has(l.wbs_code) && !["CONTINGENCY", "RESERVE"].includes(l.category)
          ? Math.round((l.amount_paise * done.get(l.wbs_code)) / 10000)
          : null,
      number: budget.reference,
      revision: budget.revision,
      day: null,
      party: null,
      quantityMilli: l.quantity_milli,
      unit: l.unit,
    });
  const commitments = new Map();
  for (const r of rows) {
    if (!["COMMITTED", "ACTUAL"].includes(r.kind) || !r.open) continue;
    if (payroll.has(r.event_id) && !salaries) {
      // In the total, and in no row of its own.
      facts.push({
        measure: r.kind,
        source: "LEDGER",
        group: "SITE_OVERHEAD",
        head: noHead,
        costCode: null,
        wbs: null,
        item: null,
        paise: r.open,
        salary: true,
        hidden: true,
        number: null,
        day: null,
        party: null,
      });
      continue;
    }
    const fact = {
      measure: r.kind,
      source: "LEDGER",
      ...place({ category: r.cost_head, costCode: r.cost_code }),
      costCode: r.cost_code,
      wbs: r.wbs_code,
      item: r.item,
      paise: r.open,
      number: r.doc_no,
      day: indiaDay(r.created_at),
      party: r.vendor,
      event: r.event_id,
    };
    facts.push(fact);
    if (r.kind === "COMMITTED") commitments.set(r.event_id, fact);
  }
  // What is used takes from the order that it belongs to, never more than is open.
  const take = (event, paise) => {
    const order = commitments.get(event);
    if (order) order.paise -= Math.max(0, Math.min(order.paise, paise));
  };
  for (const w of unbilledWork(s, projectId, day)) {
    const order = commitments.get(w.event_id);
    facts.push({
      measure: "ACTUAL",
      source: "WORK_DONE",
      ...(order
        ? { group: order.group, head: order.head }
        : place({ category: "SUBCONTRACT", costCode: w.cost_code })),
      costCode: w.cost_code,
      wbs: w.wbs_code,
      item: order?.item ?? w.description,
      paise: w.accrued_paise,
      number: w.reference,
      day: w.day,
      party: w.partner_name,
      paper: { type: "SITE_DAILY_MEASURES", id: w.sheet_id },
    });
    take(w.event_id, w.accrued_paise);
  }
  const known = new Set(
      rows.filter((r) => r.kind === "ACTUAL").map((r) => r.doc_no),
    ),
    booked = bookedCost(g, day, known);
  for (const b of booked)
    facts.push({
      ...b,
      ...place({ costCode: b.costCode, account: b.account }),
    });
  // An accrual of the run on an order is used, so it is no commitment any more.
  for (const a of s.all(
    `SELECT x.commitment_id event,x.amount_paise paise FROM fin_accruals x JOIN fin_journals j ON j.id=x.journal_id
     WHERE x.company_id=? AND x.project_id=? AND x.commitment_id IS NOT NULL AND x.deleted_at IS NULL AND j.posting_date<=?
     AND NOT EXISTS(SELECT 1 FROM fin_journals r WHERE r.reverses_id=j.id AND r.posting_date<=?)`,
    s.c,
    projectId,
    day,
    day,
  ))
    take(a.event, a.paise);
  return {
    budget,
    earnedKnown: !!done,
    // Salaries without a cost code are staff of the site.
    facts: facts
      .filter((f) => f.measure === "BUDGET" || f.paise)
      .map((f) =>
        f.salary && !f.hidden && f.head === noHead
          ? { ...f, head: staffHead(s) }
          : f,
      ),
  };
}
const staffHead = (s) =>
  s.one(
    "SELECT h.code FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id WHERE c.company_id=? AND c.code='SOH-STAFF' AND c.deleted_at IS NULL",
    s.c,
  )?.code ?? noHead;
const add = (list, measure, key = "paise") =>
  list.reduce((n, f) => n + (f.measure === measure ? (f[key] ?? 0) : 0), 0);
/** The figures of a set of facts, as every row and every total shows them. */
export function figuresOf(list) {
  const budgetPaise = add(list, "BUDGET"),
    committedPaise = add(list, "COMMITTED"),
    actualPaise = add(list, "ACTUAL"),
    used = committedPaise + actualPaise,
    earned = list.filter((f) => f.measure === "BUDGET" && f.earned != null),
    earnedPaise = earned.length ? add(earned, "BUDGET", "earned") : null;
  return {
    budgetPaise,
    committedPaise,
    actualPaise,
    balancePaise: budgetPaise - used,
    earnedPaise,
    variancePaise: earnedPaise == null ? null : earnedPaise - actualPaise,
    usedBp: budgetPaise ? Math.round((10000 * used) / budgetPaise) : null,
    // The level of Step 12. It is worked out there and nowhere else.
    word: budgetPaise ? level(used, budgetPaise) : used > 0 ? "NONE" : null,
    accruedPaise: list.reduce(
      (n, f) =>
        n +
        (f.source === "WORK_DONE" || f.paper?.type === "FIN_ACCRUAL"
          ? f.paise
          : 0),
      0,
    ),
  };
}
const keyOf = {
  head: (f) => f.head,
  costcode: (f) => f.costCode ?? "",
  wbs: (f) => [f.wbs ?? "", f.item ?? ""].join("|"),
};
const headOrder = (k) => {
  const i = Object.keys(directHeads).indexOf(k);
  return i >= 0
    ? String(i)
    : k === noHead
      ? "zz"
      : "h" + k.split(".").map((x) => x.padStart(3, "0")).join(".");
};
function asked(deps, q) {
  const day = q.asOf || today(deps),
    by = q.level || "head";
  check(date(day) && day <= today(deps), 422, "Choose a day up to today");
  check(Object.hasOwn(bcaLevels, by), 422, "Choose cost head, cost code or WBS");
  return { day, by };
}
// The items of a WBS row: a cost without an item of its own stands under the work.
function named(facts) {
  const resources = new Set(
    facts.filter((f) => f.measure === "BUDGET").map((f) => [f.wbs, f.costCode, f.item].join("|")),
  );
  return facts.map((f) =>
    f.item && resources.has([f.wbs, f.costCode, f.item].join("|"))
      ? f
      : { ...f, item: null },
  );
}
const within = (facts, q) =>
  facts.filter(
    (f) =>
      (q.group === undefined || f.group === q.group) &&
      (q.head === undefined || f.head === q.head) &&
      (q.costCode === undefined || (f.costCode ?? "") === q.costCode) &&
      (q.wbs === undefined || (f.wbs ?? "") === q.wbs) &&
      (q.item === undefined || (f.item ?? "") === q.item),
  );
/** GET /fin/bca: one project by cost head, or the cost codes or the works of a
 * part of it. The rows of a part always make its figure. */
export function budgetActual(deps, a, q = {}) {
  const g = bcaScope(deps, a, q.project),
    { day, by } = asked(deps, q),
    { budget, facts: all, earnedKnown } = costFacts(g, day),
    facts = within(named(all), q),
    { s } = g,
    codes = codesOf(s),
    overheads = s.all(
      "SELECT code,name FROM fin_cost_heads h WHERE company_id=? AND cost_class='SITE_OVERHEAD' AND parent_id IS NOT NULL AND deleted_at IS NULL",
      s.c,
    ),
    headNames = new Map(overheads.map((h) => [h.code, h.name])),
    works = new Map(
      s
        .all(
          "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
          s.c,
          g.projectId,
        )
        .map((w) => [w.code, w.name]),
    ),
    describe = (key, f) =>
      by === "head"
        ? {
            code: headNames.has(key) ? key : null,
            name:
              directHeads[key] ??
              bcaGroups[key] ??
              headNames.get(key) ??
              "Not split by head",
          }
        : by === "costcode"
          ? { code: key || null, name: codes.get(key)?.name ?? "No cost code" }
          : {
              code: f.wbs,
              wbs: f.wbs,
              item: f.item ?? null,
              name: f.item ?? works.get(f.wbs) ?? "No WBS",
            };
  const groups = Object.entries(bcaGroups).flatMap(([group, name]) => {
    const own = facts.filter((f) => f.group === group),
      rows = new Map();
    for (const f of own) {
      const key = keyOf[by](f);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(f);
    }
    // Every head of the site overheads has its row, also without a figure.
    if (by === "head" && group === "SITE_OVERHEAD" && !q.head)
      for (const h of overheads) if (!rows.has(h.code)) rows.set(h.code, []);
    if (by === "head" && group === "DIRECT" && !q.head && own.length)
      for (const h of Object.keys(directHeads)) if (!rows.has(h)) rows.set(h, []);
    if (!rows.size) return [];
    return [
      {
        key: group,
        name,
        rows: [...rows]
          .map(([key, list]) => ({
            key,
            group,
            ...describe(key, list[0]),
            ...figuresOf(list),
          }))
          .sort((x, y) =>
            (by === "head" ? headOrder(x.key) : x.key).localeCompare(
              by === "head" ? headOrder(y.key) : y.key,
            ),
          ),
        total: figuresOf(own),
      },
    ];
  });
  return {
    project: g.projectId,
    projects: g.projects,
    asOf: day,
    level: by,
    budget: budget && {
      id: budget.id,
      reference: budget.reference,
      revision: budget.revision,
    },
    // A later revision that waits for its approval changes nothing here.
    waiting: waitingRevision(g, budget),
    earnedKnown,
    groups,
    total: figuresOf(facts),
    words: bcaWords,
  };
}
function waitingRevision(g, budget) {
  const open = documents(g, "BUDGET").find((d) => d.state === "SUBMITTED");
  return open && budget && open.revision > budget.revision
    ? { reference: open.reference, revision: open.revision }
    : null;
}
const measures = {
  budget: ["BUDGET"],
  committed: ["COMMITTED"],
  actual: ["ACTUAL"],
};
/** GET /fin/bca/papers: the documents behind one figure, whose sum is the figure. */
export function bcaPapers(deps, a, q = {}) {
  const g = bcaScope(deps, a, q.project),
    { day } = asked(deps, { asOf: q.asOf }),
    wanted = measures[q.figure];
  check(wanted, 422, "Choose budget, committed or actual");
  const list = within(named(costFacts(g, day).facts), q).filter((f) =>
      wanted.includes(f.measure),
    ),
    find = papersOf(g, a, list),
    rows = list.map((f) => ({
      source: f.source,
      number: f.number,
      revision: f.revision,
      day: f.day,
      party: f.party,
      wbs: f.wbs,
      costCode: f.costCode,
      item: f.item,
      note: f.note ?? null,
      journal: f.journal ?? null,
      salary: !!f.hidden,
      quantityMilli: f.quantityMilli ?? null,
      unit: f.unit ?? null,
      amountPaise: f.paise,
      paper: find(f),
    }));
  return {
    project: g.projectId,
    asOf: day,
    figure: q.figure,
    rows: rows.sort((x, y) => String(y.day).localeCompare(String(x.day))),
    totalPaise: rows.reduce((n, r) => n + r.amountPaise, 0),
  };
}
// The cost ledger names a paper by its number, which is its own in the company.
const numbered = [
  ["PROC_ORDER", "proc_orders", "reference"],
  ["INV_GRN", "inv_grns", "reference"],
  ["CTR_WO", "ctr_work_orders", "reference"],
  ["CTR_SUB_BILL", "ctr_bills", "reference"],
  ["SITE_DAILY_LABOUR", "site_daily_labour", "reference"],
  ["FIN_AP_BILL", "fin_ap_bills", "number"],
  ["FIN_AP_DIRECT", "fin_ap_bills", "number"],
  ["QA_NCR", "qa_ncrs", "reference"],
  ["HSE_INCIDENT", "hse_incidents", "reference"],
];
function papersOf(g, a, list) {
  const { s } = g,
    numbers = JSON.stringify([
      ...new Set(list.filter((f) => f.source === "LEDGER").map((f) => f.number)),
    ]),
    known = numbered.flatMap(([type, table, column]) =>
      s
        .all(
          `SELECT id,${column} no FROM ${table} WHERE company_id=? AND project_id=? AND ${column} IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`,
          s.c,
          g.projectId,
          numbers,
        )
        .map((r) => ({ type, ...r })),
    ),
    link = paperLinks(s, a, [
      ...known,
      ...list.flatMap((f) => (f.paper ? [f.paper] : [])),
    ]);
  return (f) =>
    f.paper
      ? link(f.paper.type, f.paper.id)
      : (known
          .filter((k) => k.no === f.number)
          .map((k) => link(k.type, k.id))
          .find(Boolean) ?? null);
}
