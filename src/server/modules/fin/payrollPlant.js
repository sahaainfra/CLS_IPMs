// Payroll, machinery and the concrete plant in the books (ERP-177). Three of the
// largest costs reach their project, work and machine by themselves: this file
// sends the employer share of each approved payroll register and each load of
// concrete that a site received, and reads the three checks of the page.
import { monthDays } from "../../../shared/finCentres.js";
import { ledgerView } from "../../../shared/finBooks.js";
import {
  concreteEvent,
  dieselOption,
  payrollPlantFlag,
  provisionOption,
  shareEvent,
} from "../../../shared/finPayrollPlant.js";
import { shareOut } from "../../../shared/shareOut.js";
import { can } from "../../platform/authz/index.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { valueOf } from "../inv/posting.js";
import { byProject } from "../pay/deployment.js";
import { costing, plants, powerFlag, visibleCost } from "../rmc/energy.js";
import { atomic, store, today } from "../updates/store.js";
import { finScope } from "./access.js";
import { machineResults } from "./centres/statement.js";
import { closedPeriod } from "./journals.js";
import { optionValue } from "./options.js";
import { salaryFree } from "./salary.js";
import { senderOf } from "./sender.js";
const doc = ["projectId", "docType", "docId", "docNo", "amountPaise", "postingDate"];
defineEvent(shareEvent, { module: "pay", money: true, fields: doc });
defineEvent(concreteEvent, { module: "rmc", money: true, fields: doc });
const sum = (rows, read) => rows.reduce((n, r) => n + read(r), 0),
  india = (at) =>
    new Date(at).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
// ---------- the employer share ----------
const approvedRuns = `pay_runs r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type=r.kind AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL`;
const shareKeys = ["pf", "esi", "other", "gratuity", "leave", "bonus"];
/** What a register costs above its pay, by the projects where the people worked. */
function sharesOf(s, run) {
  const { provision, gratuityBp, leaveBp, bonusBp } = optionValue(s, provisionOption),
    simple = provision === "SIMPLE",
    bp = {
      gratuity: simple ? gratuityBp : 0,
      leave: simple ? leaveBp : 0,
      bonus: bonusBp,
    },
    projects = new Map();
  for (const l of s.all(
    "SELECT gross,employer_pf pf,employer_esi esi,employer_other other,allocation FROM pay_lines WHERE company_id=? AND run_id=? AND deleted_at IS NULL ORDER BY id",
    s.c,
    run.id,
  )) {
    const places = byProject(JSON.parse(l.allocation), run.project_id),
      weights = places.map((p) => p.weight),
      whole = {
        pf: l.pf,
        esi: l.esi,
        other: l.other,
        ...Object.fromEntries(
          Object.entries(bp).map(([k, v]) => [k, Math.round((l.gross * v) / 10000)]),
        ),
      };
    for (const k of shareKeys)
      shareOut(whole[k], weights).forEach((paise, i) => {
        const id = places[i].projectId;
        if (!projects.has(id))
          projects.set(id, {
            project: id,
            ...Object.fromEntries(shareKeys.map((x) => [x, 0])),
          });
        projects.get(id)[k] += paise;
      });
  }
  return [...projects.values()];
}
/** Sends the employer share of each approved register of a month that has ended,
 * once. The server calls it with the postings. A closed period takes no entry:
 * what was before the books comes with the opening balances. */
export function sendShares(deps, companyId) {
  const s = store(deps, { companyId, userId: "system" }),
    now = today(deps).slice(0, 7);
  let made = 0;
  for (const run of s.all(
    `SELECT r.*,w.updated_by decided_by FROM ${approvedRuns} WHERE r.company_id=? AND r.period<? AND r.deleted_at IS NULL
     AND NOT EXISTS(SELECT 1 FROM fin_payroll_shares f WHERE f.run_id=r.id AND f.deleted_at IS NULL) ORDER BY r.period,r.project_id,r.kind`,
    s.c,
    now,
  )) {
    const person = senderOf(s, run.decided_by, run.project_id),
      projects = sharesOf(s, run),
      total = Object.fromEntries(
        shareKeys.map((k) => [k, sum(projects, (p) => p[k])]),
      ),
      amount = sum(Object.values(total), (n) => n),
      number = [run.kind === "PAY_RUN" ? "SAL" : "WAG", run.project_id, run.period].join("/");
    if (!amount || !person || closedPeriod(s, run.project_id, monthDays(run.period)[1]))
      continue;
    made += once(deps, number, () => {
      const own = store(deps, person),
        id = own.save("fin_payroll_shares", {
          project_id: run.project_id,
          number,
          run_id: run.id,
          month: run.period,
          ...Object.fromEntries(shareKeys.map((k) => [k + "_paise", total[k]])),
          amount_paise: amount,
          projects_json: JSON.stringify(projects),
        });
      emit(deps, person, shareEvent, {
        projectId: run.project_id,
        docType: "FIN_PAYROLL_SHARE",
        docId: id,
        docNo: number,
        amountPaise: amount,
        postingDate: monthDays(run.period)[1],
        taxSplit: {},
      });
    });
  }
  return made;
}
// One paper in one step. One that fails never holds up the ones after it.
function once(deps, number, run) {
  const { db } = deps;
  try {
    atomic(db, () => {
      db.exec("SAVEPOINT fin_sent");
      try {
        run();
        db.exec("RELEASE fin_sent");
      } catch (e) {
        db.exec("ROLLBACK TO fin_sent; RELEASE fin_sent");
        throw e;
      }
    });
    return 1;
  } catch (e) {
    console.error("Not sent to the books", number, e.message);
    return 0;
  }
}
// ---------- the concrete ----------
const plain = (grade) => String(grade ?? "").replace(/\s/g, "").toUpperCase();
/** The works of a pour: the elements that were asked for, else its pour card,
 * else the work of the site that asked. Nothing is guessed. */
function pourWorks(s, pourId) {
  if (!pourId) return [];
  const elements = s.all(
    "SELECT wbs_code wbs,sum(quantity_milli) weight FROM rmc_request_elements WHERE company_id=? AND pour_id=? AND deleted_at IS NULL GROUP BY 1 ORDER BY 1",
    s.c,
    pourId,
  );
  if (elements.length && elements.every((e) => e.wbs)) return elements;
  const card = s.all(
    "SELECT wbs_code wbs,1 weight FROM qa_pour_cards WHERE company_id=? AND rmc_requisition_id=? AND wbs_code IS NOT NULL AND deleted_at IS NULL",
    s.c,
    pourId,
  );
  if (card.length === 1) return card;
  return s.all(
    "SELECT i.wbs_code wbs,1 weight FROM rmc_pours p JOIN site_work_items i ON i.id=p.source_work_item_id AND i.company_id=p.company_id WHERE p.company_id=? AND p.id=? AND i.wbs_code IS NOT NULL",
    s.c,
    pourId,
  );
}
/** Answers the cost of 1 m³ of a grade in the last closed month before a month. */
function plantRates(s) {
  const kept = new Map();
  return (plantId, grade, month) => {
    if (!kept.has(plantId))
      kept.set(
        plantId,
        s
          .all(
            "SELECT month,snapshot FROM rmc_cost_periods WHERE company_id=? AND plant_id=? AND state='CLOSED' AND deleted_at IS NULL ORDER BY month DESC",
            s.c,
            plantId,
          )
          .map((r) => ({
            month: r.month,
            rates: new Map(
              JSON.parse(r.snapshot).rows.map((x) => [plain(x.grade), x.ratePaise]),
            ),
          })),
      );
    const period = kept
      .get(plantId)
      .find((r) => r.month < month && r.rates.get(plain(grade)) > 0);
    return period
      ? { month: period.month, paise: period.rates.get(plain(grade)) }
      : null;
  };
}
// The loads that a site received and the books have not.
const uncharged = (s, { plantId = null, from = "", to = "9999" } = {}) =>
  s
    .all(
      `SELECT t.* FROM rmc_tickets t WHERE t.company_id=?1 AND t.state='RECEIVED' AND t.accepted_milli>0 AND t.plant_id IS NOT NULL AND t.deleted_at IS NULL
       AND (?2 IS NULL OR t.plant_id=?2) AND NOT EXISTS(SELECT 1 FROM fin_concrete_charges c WHERE c.ticket_id=t.id AND c.deleted_at IS NULL) ORDER BY t.received_at,t.number`,
      s.c,
      plantId,
    )
    .map((t) => ({ ...t, on: t.received_at ? india(t.received_at) : t.day }))
    .filter((t) => t.on >= from && t.on <= to);
/** What a load waits for, or its rate and its works. */
function pricing(s) {
  const rate = plantRates(s),
    works = new Map();
  return (t) => {
    if (!works.has(t.pour_id)) works.set(t.pour_id, pourWorks(s, t.pour_id));
    const r = rate(t.plant_id, t.grade, t.on.slice(0, 7)),
      w = works.get(t.pour_id);
    return {
      rate: r,
      works: w,
      waits: closedPeriod(s, t.project_id, t.on)
        ? "PERIOD"
        : !w.length
          ? "WORK"
          : r
            ? null
            : "RATE",
    };
  };
}
/** Charges each received load to the works, once, at a rate that was known: the
 * cost of 1 m³ of the last closed month. What the plant costs above or below it
 * is its variance. */
export function chargeConcrete(deps, companyId) {
  const s = store(deps, { companyId, userId: "system" }),
    price = pricing(s);
  let made = 0;
  for (const t of uncharged(s)) {
    const { rate, works, waits } = price(t),
      person = senderOf(s, t.updated_by, t.project_id);
    if (waits || !person) continue;
    const amount = valueOf(t.accepted_milli, rate.paise);
    if (!amount) continue;
    const paise = shareOut(
      amount,
      works.map((w) => w.weight),
    );
    made += once(deps, t.number, () => {
      const own = store(deps, person),
        id = own.save("fin_concrete_charges", {
          project_id: t.project_id,
          number: t.number,
          ticket_id: t.id,
          plant_id: t.plant_id,
          day: t.on,
          grade: t.grade,
          rate_month: rate.month,
          quantity_milli: t.accepted_milli,
          rate_paise: rate.paise,
          amount_paise: amount,
          works_json: JSON.stringify(
            works.map((w, i) => ({ wbs: w.wbs, paise: paise[i] })),
          ),
        });
      emit(deps, person, concreteEvent, {
        projectId: t.project_id,
        docType: "FIN_CONCRETE_CHARGE",
        docId: id,
        docNo: t.number,
        amountPaise: amount,
        postingDate: t.on,
        // A company with one work for the pour keeps the plain rule of before.
        ...(works.length === 1 && { wbsCode: works[0].wbs }),
        costCode: "MAT-RMC",
        taxSplit: {},
      });
    });
  }
  return made;
}
export function scheduledPayrollPlant(deps) {
  // Like the postings: a company that has not opened its books waits.
  for (const { id } of deps.db
    .prepare(
      "SELECT id FROM core_companies c WHERE EXISTS(SELECT 1 FROM fin_posting_rules r WHERE r.company_id=c.id AND r.deleted_at IS NULL)",
    )
    .all())
    if (isEnabled(deps.db, payrollPlantFlag, deps.config.mode, id)) {
      sendShares(deps, id);
      chargeConcrete(deps, id);
    }
}
// ---------- the page ----------
function pageScope(deps, a, q = {}) {
  const s = finScope(deps, a, ledgerView, payrollPlantFlag),
    all = s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .filter((p) => can(a, ledgerView, { projectId: p.code })),
    asked = q.projectId && q.projectId !== "all" ? String(q.projectId) : null,
    projects = asked ? all.filter((p) => p.code === asked) : all;
  check(projects.length, 403, "Project access denied");
  // The month before this one: the newest that has ended.
  const [y, m] = today(deps).split("-").map(Number),
    month = q.month ?? new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  check(typeof month === "string" && date(month + "-01"), 422, "Choose a month");
  const [from, to] = monthDays(month);
  return {
    deps,
    actor: a,
    s,
    month,
    from,
    to,
    projects,
    codes: JSON.stringify(projects.map((p) => p.code)),
    ended: month < today(deps).slice(0, 7),
  };
}
const head = (g) => ({
  month: g.month,
  from: g.from,
  to: g.to,
  projects: g.projects,
});
const compare = (approved, books) =>
  approved === books
    ? approved
      ? "EQUAL"
      : "NONE"
    : books
      ? "DIFFERENT"
      : "MISSING";
// The papers of Payroll by kind, each with the pay before its deductions.
const grossOf = `CASE d.kind WHEN 'fnf' THEN coalesce(json_extract(d.details,'$.unpaidPaise'),0)+coalesce(json_extract(d.details,'$.leavePaise'),0)+coalesce(json_extract(d.details,'$.otherPaise'),0)
  ELSE d.amount_paise+coalesce(json_extract(d.details,'$.deductionsPaise'),0) END`;
const paperKinds = {
  SALARY: ["runs", "pay.run.approved"],
  WAGES: ["wage-runs", "pay.wages.approved"],
  SETTLEMENT: ["fnf", "pay.settlement.approved"],
};
const shareFigures = { SHARE: ["pf", "esi", "other"], PROVISION: ["gratuity", "leave", "bonus"] };
/** The month of Payroll against the books by project, and where its cost went. */
export function payrollBooks(deps, a, q = {}) {
  const g = pageScope(deps, a, q),
    { s } = g,
    within = [s.c, g.codes, g.from, g.to],
    papers = s.all(
      `SELECT d.project_id project,d.kind,count(*) papers,sum(${grossOf}) paise FROM pay_documents d WHERE d.company_id=? AND d.project_id IN (SELECT value FROM json_each(?))
       AND d.effective_on BETWEEN ? AND ? AND d.kind IN ('runs','wage-runs','fnf') AND d.state='APPROVED' AND d.deleted_at IS NULL GROUP BY 1,2`,
      ...within,
    ),
    registers = s.all(
      `SELECT r.project_id project,count(DISTINCT r.id) papers,sum(l.employer_pf+l.employer_esi+l.employer_other) paise FROM ${approvedRuns} JOIN pay_lines l ON l.run_id=r.id AND l.deleted_at IS NULL
       WHERE r.company_id=? AND r.project_id IN (SELECT value FROM json_each(?)) AND r.period=? AND r.deleted_at IS NULL GROUP BY 1`,
      s.c,
      g.codes,
      g.month,
    ),
    provisions = s.all(
      "SELECT project_id project,count(*) papers,sum(gratuity_paise+leave_paise+bonus_paise) paise FROM fin_payroll_shares WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND month=? AND gratuity_paise+leave_paise+bonus_paise>0 AND deleted_at IS NULL GROUP BY 1",
      s.c,
      g.codes,
      g.month,
    ),
    // By the project that pays: the same place as the paper.
    lines = s.all(
      `SELECT j.project_id project,l.event_name event,l.figure,sum(CASE l.rule_side WHEN 'DR' THEN l.debit_paise-l.credit_paise ELSE l.credit_paise-l.debit_paise END) paise
       FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id WHERE l.company_id=? AND j.project_id IN (SELECT value FROM json_each(?)) AND j.posting_date BETWEEN ? AND ? AND j.module='pay' GROUP BY 1,2,3`,
      ...within,
    ),
    // By the project that has the cost, also from another one that pays.
    costs = s.all(
      `SELECT l.project_id project,(j.project_id=l.project_id) own,sum(l.debit_paise-l.credit_paise) paise FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts c ON c.id=l.account_id AND c.kind='EXPENSE'
       WHERE l.company_id=? AND l.project_id IN (SELECT value FROM json_each(?)) AND j.posting_date BETWEEN ? AND ? AND j.module='pay' GROUP BY 1,2`,
      ...within,
    ),
    labour = s.all(
      `SELECT l.project_id project,sum(CASE WHEN j.posting_date>=?3 AND l.event_name='site.post.labour_cost' THEN l.credit_paise-l.debit_paise ELSE 0 END) month,sum(l.credit_paise-l.debit_paise) open
       FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts c ON c.id=l.account_id AND c.code='240015'
       WHERE l.company_id=?1 AND l.project_id IN (SELECT value FROM json_each(?2)) AND j.posting_date<=?4 GROUP BY 1`,
      ...within,
    ),
    booked = (p, event, figures) =>
      sum(
        lines.filter(
          (l) => l.project === p && l.event === event && figures.includes(l.figure),
        ),
        (l) => l.paise,
      );
  const rows = g.projects.map((p) => {
    const open = salaryFree(a, "pay", p.code),
      of = (list) => list.find((r) => r.project === p.code),
      kinds = [
        ...Object.entries(paperKinds).map(([kind, [page, event]]) => ({
          kind,
          r: papers.find((r) => r.project === p.code && r.kind === page),
          booksPaise: booked(p.code, event, ["gross"]),
        })),
        ...Object.entries(shareFigures).map(([kind, figures]) => ({
          kind,
          r: of(kind === "SHARE" ? registers : provisions),
          booksPaise: booked(p.code, shareEvent, figures),
        })),
      ].map(({ kind, r, booksPaise }) => ({
        kind,
        papers: r?.papers ?? 0,
        approvedPaise: r?.paise ?? 0,
        booksPaise,
        // The share of a month goes to the books when the month has ended.
        word:
          kind === "SHARE" && !g.ended && !booksPaise && r?.paise
            ? "WAITS"
            : compare(r?.paise ?? 0, booksPaise),
      })),
      approvedPaise = sum(kinds, (k) => k.approvedPaise),
      booksPaise = sum(kinds, (k) => k.booksPaise),
      cost = (own) =>
        costs.find((c) => c.project === p.code && !!c.own === own)?.paise ?? 0,
      work = of(labour),
      left = work?.open ?? 0,
      row = {
        id: p.code,
        name: p.name,
        salary: open,
        kinds,
        word:
          ["DIFFERENT", "MISSING", "WAITS", "EQUAL"].find((w) =>
            kinds.some((k) => k.word === w),
          ) ?? "NONE",
        approvedPaise,
        booksPaise,
        costPaise: cost(true) + cost(false),
        fromOthersPaise: cost(false),
        labour: work && {
          monthPaise: work.month,
          openPaise: left,
          word: left > 0 ? "OPEN" : left < 0 ? "ABOVE" : "SETTLED",
        },
      };
    return open ? row : hidden(row);
  });
  return { ...head(g), rows, papers: q.kind ? paperList(g, q) : null };
}
// Without the salary right a person sees the words and the number of papers.
const hidden = (row) => ({
  ...row,
  approvedPaise: null,
  booksPaise: null,
  costPaise: null,
  fromOthersPaise: null,
  kinds: row.kinds.map((k) => ({ ...k, approvedPaise: null, booksPaise: null })),
  labour: row.labour && { ...row.labour, monthPaise: null, openPaise: null },
});
/** The papers of one kind of one project, each with its journal or the reason why
 * it has none. Their sum is the line of the project. */
function paperList(g, q) {
  const { s } = g,
    { kind } = q,
    size = 50,
    page = Number(q.page ?? 1),
    [project] = g.projects;
  check(
    Object.hasOwn(paperKinds, kind) || Object.hasOwn(shareFigures, kind),
    422,
    "Choose a kind of paper",
  );
  check(g.projects.length === 1, 422, "Select one project");
  check(Number.isSafeInteger(page) && page > 0, 422, "Check the page");
  check(salaryFree(g.actor, "pay", project.code), 403, "Salary access denied");
  const own = paperKinds[kind],
    [event, sql, ...values] = own
      ? [
          own[1],
          `SELECT d.id,d.doc_no number,d.effective_on day,coalesce(json_extract(d.details,'$.employee'),json_extract(d.details,'$.worker')) person,${grossOf} paise FROM pay_documents d
           WHERE d.company_id=? AND d.project_id=? AND d.kind=? AND d.state='APPROVED' AND d.effective_on BETWEEN ? AND ? AND d.deleted_at IS NULL`,
          s.c,
          project.code,
          own[0],
          g.from,
          g.to,
        ]
      : [
          shareEvent,
          `SELECT f.id,f.number,f.month||'-28' day,NULL person,${shareFigures[kind].map((k) => "f." + k + "_paise").join("+")} paise FROM fin_payroll_shares f
           WHERE f.company_id=? AND f.project_id=? AND f.month=? AND f.deleted_at IS NULL`,
          s.c,
          project.code,
          g.month,
        ],
    { total, paise } = s.one(
      `SELECT count(*) total,coalesce(sum(paise),0) paise FROM (${sql})`,
      ...values,
    );
  return {
    kind,
    project: project.code,
    page,
    size,
    total,
    paise,
    rows: s
      .all(
        `SELECT x.*,(SELECT j.number FROM core_posting_queue c JOIN fin_journals j ON j.id=c.journal_id WHERE c.company_id=? AND c.doc_id=x.id AND c.event_name=? AND c.deleted_at IS NULL) journal,
         (SELECT c.failure_reason FROM core_posting_queue c WHERE c.company_id=? AND c.doc_id=x.id AND c.event_name=? AND c.deleted_at IS NULL) reason FROM (${sql}) x ORDER BY x.day,x.number LIMIT ? OFFSET ?`,
        s.c,
        event,
        s.c,
        event,
        ...values,
        size,
        (page - 1) * size,
      ),
  };
}
// ---------- the machines ----------
/** Diesel of a month by machine: the slips of Stores against the log of the
 * machine. ERP-191 reads what differs from here. */
export function dieselChecks(s, projects, { from, to }) {
  const codes = JSON.stringify(projects.map((p) => p.code)),
    logged = new Map(
      s
        .all(
          // The shift names its fill. Where no shift does, the fill slips of the log count.
          `SELECT e.machine_id id,sum(CASE e.kind WHEN 'logs' THEN coalesce(d.diesel_milli,0) ELSE 0 END) shifts,sum(CASE e.kind WHEN 'fuel-issue' THEN e.litres_milli ELSE 0 END) fills
           FROM plant_entries e LEFT JOIN plant_shift_details d ON d.id=e.id AND d.deleted_at IS NULL
           JOIN wf_instances w ON w.company_id=e.company_id AND w.doc_type IN ('PLANT_LOG','PLANT_ENTRY') AND w.doc_id=e.id AND w.status='APPROVED' AND w.deleted_at IS NULL
           WHERE e.company_id=? AND e.project_id IN (SELECT value FROM json_each(?)) AND e.kind IN ('logs','fuel-issue') AND e.day BETWEEN ? AND ? AND e.deleted_at IS NULL GROUP BY 1`,
          s.c,
          codes,
          from,
          to,
        )
        .map((r) => [r.id, r.shifts || r.fills]),
    ),
    given = new Map(
      s
        .all(
          `SELECT d.machine_id id,sum(l.quantity_milli-coalesce(l.returned_milli,0)) milli FROM inv_issue_slips d JOIN inv_issues l ON l.slip_id=d.id AND l.deleted_at IS NULL
           WHERE d.company_id=? AND d.project_id IN (SELECT value FROM json_each(?)) AND d.kind='MACHINE' AND d.state='POSTED' AND d.day BETWEEN ? AND ? AND d.deleted_at IS NULL GROUP BY 1`,
          s.c,
          codes,
          from,
          to,
        )
        .map((r) => [r.id, r.milli]),
    ),
    limits = new Map(
      projects.map((p) => [
        p.code,
        optionValue(s, dieselOption, { projectId: p.code }).toleranceBp,
      ]),
    );
  return s
    .all(
      `SELECT m.id,m.code,m.name,m.site_tag tag,m.project_id project,m.hired FROM plant_machines m WHERE m.company_id=? AND m.project_id IN (SELECT value FROM json_each(?)) AND m.deleted_at IS NULL ORDER BY m.project_id,m.code`,
      s.c,
      codes,
    )
    .map((m) => {
      const storeMilli = given.get(m.id) ?? 0,
        logMilli = logged.get(m.id) ?? 0,
        differenceMilli = storeMilli - logMilli,
        shareBp = storeMilli
          ? Math.round((Math.abs(differenceMilli) * 10000) / storeMilli)
          : null,
        limitBp = limits.get(m.project);
      return {
        ...m,
        storeMilli,
        logMilli,
        differenceMilli,
        shareBp,
        limitBp,
        word: !differenceMilli
          ? "EQUAL"
          : !storeMilli
            ? "NOT_ISSUED"
            : !logMilli
              ? "NOT_LOGGED"
              : // The exact share, so that a rounded one never hides a difference.
                Math.abs(differenceMilli) * 10000 > limitBp * storeMilli
                ? "DIFFERS"
                : "WITHIN",
      };
    })
    .filter((m) => m.storeMilli || m.logMilli);
}
export const dieselFlagged = (d) =>
  !!d && ["DIFFERS", "NOT_LOGGED", "NOT_ISSUED"].includes(d.word);
// What the journals of a paper cost one machine, work by work.
const machineCost = (s, type, id, machineId) =>
  s.all(
    `SELECT l.wbs_code wbs,sum(l.debit_paise-l.credit_paise) paise FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts c ON c.id=l.account_id AND c.kind='EXPENSE'
     WHERE l.company_id=? AND j.source_type=? AND j.source_id=? AND l.machine_id=? GROUP BY 1 HAVING sum(l.debit_paise-l.credit_paise)<>0 ORDER BY 1`,
    s.c,
    type,
    id,
    machineId,
  );
/** The hire bills of a month: from Machinery, or the invoice that Accounts took.
 * A month of a hire is in the books once. */
function hireBills(g) {
  const { s } = g,
    queue = (id) =>
      s.one(
        `SELECT c.state,c.failure_reason reason,(SELECT number FROM fin_journals WHERE id=c.journal_id) journal FROM core_posting_queue c
         WHERE c.company_id=? AND c.doc_id=? AND c.deleted_at IS NULL ORDER BY c.created_at DESC,c.rowid DESC LIMIT 1`,
        s.c,
        id,
      ),
    rows = [
      ...s.all(
        `SELECT a.id,a.number,'PLANT' source,'PLANT_ACTION' type,a.machine_id,a.project_id project,coalesce(h.note,a.note) owner,a.amount_paise paise,coalesce(t.basis,'DAY') basis
         FROM plant_actions a JOIN wf_instances w ON w.company_id=a.company_id AND w.doc_type='PLANT_ACTION' AND w.doc_id=a.id AND w.status='APPROVED' AND w.deleted_at IS NULL
         LEFT JOIN plant_actions h ON h.id=a.agreement_id LEFT JOIN plant_hire_terms t ON t.id=a.agreement_id WHERE a.company_id=? AND a.project_id IN (SELECT value FROM json_each(?)) AND a.kind='hire-bill' AND substr(a.day,1,7)=? AND a.deleted_at IS NULL`,
        s.c,
        g.codes,
        g.month,
      ),
      ...s.all(
        `SELECT b.id,b.number,'ACCOUNTS' source,'FIN_AP_BILL' type,l.machine_id,b.project_id project,b.partner_name owner,sum(l.taxable_paise) paise,max(coalesce(t.basis,'')) basis
         FROM fin_ap_bills b JOIN fin_ap_bill_lines l ON l.bill_id=b.id AND l.deleted_at IS NULL LEFT JOIN plant_hire_terms t ON t.id=l.agreement_id
         WHERE b.company_id=? AND b.project_id IN (SELECT value FROM json_each(?)) AND b.kind='HIRE' AND b.state='APPROVED' AND l.month=? AND l.machine_id IS NOT NULL AND b.deleted_at IS NULL GROUP BY b.id,l.machine_id`,
        s.c,
        g.codes,
        g.month,
      ),
    ];
  return rows
    .sort((x, y) => x.project.localeCompare(y.project) || x.number.localeCompare(y.number))
    .map(({ type, machine_id, basis, ...r }) => {
      const m = s.find("plant_machines", machine_id),
        works = machineCost(s, type, r.id, machine_id),
        at = queue(r.id);
      return {
        ...r,
        machineId: machine_id,
        machine: m.name + " " + m.site_tag,
        code: m.code,
        basis: basis || null,
        booksPaise: sum(works, (w) => w.paise),
        works,
        journal: at?.journal ?? null,
        reason: at?.state === "FAILED" ? at.reason : null,
      };
    });
}
export function machineBooks(deps, a, q = {}) {
  const g = pageScope(deps, a, q),
    { s } = g,
    diesel = new Map(
      dieselChecks(s, g.projects, g).map((d) => [d.id, d]),
    ),
    works = s.all(
      `SELECT l.machine_id id,l.wbs_code wbs,sum(l.debit_paise-l.credit_paise) paise FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id
       WHERE l.company_id=? AND l.project_id IN (SELECT value FROM json_each(?)) AND l.event_name='plant.internal_hire.month' AND l.rule_side='DR' AND j.posting_date BETWEEN ? AND ? GROUP BY 1,2 ORDER BY l.wbs_code IS NULL,l.wbs_code`,
      s.c,
      g.codes,
      g.from,
      g.to,
    ),
    said = (d) =>
      d && {
        storeMilli: d.storeMilli,
        logMilli: d.logMilli,
        differenceMilli: d.differenceMilli,
        shareBp: d.shareBp,
        limitBp: d.limitBp,
        word: d.word,
        flagged: dieselFlagged(d),
      },
    own = machineResults(s, g.projects, g).map(({ machineId, ...m }) => {
      const d = diesel.get(machineId);
      diesel.delete(machineId);
      return {
        ...m,
        word:
          !m.revenuePaise && m.open
            ? "OPEN"
            : m.resultPaise < 0
              ? "BELOW"
              : "COVERS",
        works: works
          .filter((w) => w.id === machineId && w.paise)
          .map(({ wbs, paise }) => ({ wbs, paise })),
        diesel: said(d) ?? null,
      };
    }),
    hired = hireBills(g).map((b) => {
      const d = diesel.get(b.machineId);
      return { ...b, diesel: said(d) ?? null };
    });
  for (const b of hired) diesel.delete(b.machineId);
  return {
    ...head(g),
    own,
    hired,
    // Machines that took diesel and have neither a cost sheet nor a hire bill.
    others: [...diesel.values()].map((d) => ({
      id: d.id,
      name: d.name + " " + d.tag,
      code: d.code,
      project: d.project,
      hired: !!d.hired,
      diesel: said(d),
    })),
    flagged: [...own, ...hired].filter((m) => m.diesel?.flagged).length +
      [...diesel.values()].filter(dieselFlagged).length,
  };
}
// ---------- the concrete plant ----------
export function plantBooks(deps, a, q = {}) {
  const g = pageScope(deps, a, q),
    { s } = g,
    price = pricing(s),
    month = (column) =>
      `date(coalesce(${column},t.day||'T06:30:00Z'),'+330 minutes') BETWEEN ? AND ?`,
    booked = s.all(
      `SELECT l.project_id project,l.event_name event,sum(l.credit_paise-l.debit_paise) paise FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id
       WHERE l.company_id=? AND l.project_id IN (SELECT value FROM json_each(?)) AND l.event_name IN ('${concreteEvent}','qa.post.plant_concrete_rejection') AND l.rule_side='CR' AND j.posting_date BETWEEN ? AND ? GROUP BY 1,2`,
      s.c,
      g.codes,
      g.from,
      g.to,
    ),
    books = (project, event) =>
      booked.find((b) => b.project === project && b.event === event)?.paise ?? 0;
  if (!powerFlag(deps, s.c)) return { ...head(g), rows: [] };
  const rows = plants(g).map((p) => {
    const cost = visibleCost(g, costing(g, p, g.month)),
      closed = cost.state === "CLOSED",
      tickets = s.all(
        `SELECT t.grade,t.state,count(*) loads,sum(coalesce(CASE t.state WHEN 'RECEIVED' THEN t.accepted_milli ELSE t.quantity_milli END,0)) milli FROM rmc_tickets t
         WHERE t.company_id=? AND t.plant_id=? AND t.state IN ('RECEIVED','REJECTED') AND ${month("coalesce(t.received_at,t.rejected_at)")} AND t.deleted_at IS NULL GROUP BY 1,2`,
        s.c,
        p.id,
        g.from,
        g.to,
      ),
      charges = s.all(
        "SELECT grade,rate_month month,rate_paise ratePaise,count(*) loads,sum(quantity_milli) milli,sum(amount_paise) paise FROM fin_concrete_charges WHERE company_id=? AND plant_id=? AND day BETWEEN ? AND ? AND deleted_at IS NULL GROUP BY 1,2,3 ORDER BY 2 DESC",
        s.c,
        p.id,
        g.from,
        g.to,
      ),
      waiting = Map.groupBy(
        uncharged(s, { plantId: p.id, from: g.from, to: g.to }),
        (t) => price(t).waits ?? "NEXT",
      ),
      poolPaise = cost.amountPaise,
      chargedPaise = sum(charges, (c) => c.paise),
      variancePaise = poolPaise - chargedPaise,
      grades = [
        ...new Set([
          ...cost.rows.map((r) => r.grade),
          ...tickets.map((t) => t.grade),
        ]),
      ].sort();
    return {
      id: p.id,
      name: p.name,
      code: p.code,
      project: p.projectId,
      closed,
      // A month without all of its lines has no final cost yet.
      provisional: !closed || cost.rows.some((r) => r.provisional),
      pool: Object.entries(
        cost.rows.reduce((all, r) => {
          for (const [k, v] of Object.entries(r.split)) all[k] = (all[k] ?? 0) + v;
          return all;
        }, {}),
      ).map(([part, paise]) => ({ part, paise })),
      poolPaise,
      producedMilli: cost.volumeMilli ?? 0,
      deliveredMilli: sum(
        tickets.filter((t) => t.state === "RECEIVED"),
        (t) => t.milli,
      ),
      chargedPaise,
      chargedMilli: sum(charges, (c) => c.milli),
      booksPaise: books(p.projectId, concreteEvent),
      variancePaise,
      word: !poolPaise && !chargedPaise
        ? "NONE"
        : !closed
          ? "OPEN"
          : !tickets.length
            ? "NO_LOADS"
            : variancePaise > 0
            ? "UNDER"
            : variancePaise < 0
              ? "OVER"
              : "EQUAL",
      waiting: [...waiting].map(([reason, list]) => ({
        reason,
        loads: list.length,
        milli: sum(list, (t) => t.accepted_milli),
      })),
      rejected: {
        loads: sum(
          tickets.filter((t) => t.state === "REJECTED"),
          (t) => t.loads,
        ),
        milli: sum(
          tickets.filter((t) => t.state === "REJECTED"),
          (t) => t.milli,
        ),
        booksPaise: books(p.projectId, "qa.post.plant_concrete_rejection"),
      },
      grades: grades.map((grade) => {
        const own = cost.rows.find((r) => r.grade === grade),
          analysis = analysisRate(s, p.id, grade);
        return {
          grade,
          producedMilli: own?.volumeMilli ?? 0,
          deliveredMilli: sum(
            tickets.filter((t) => t.grade === grade && t.state === "RECEIVED"),
            (t) => t.milli,
          ),
          costPaise: own?.ratePaise ?? null,
          provisional: !!own?.provisional,
          chargedPaise:
            charges.find((c) => c.grade === grade)?.ratePaise ?? null,
          chargedMonth: charges.find((c) => c.grade === grade)?.month ?? null,
          analysisPaise: analysis?.paise ?? null,
          analysisNo: analysis?.number ?? null,
          differencePaise:
            own?.ratePaise != null && analysis
              ? own.ratePaise - analysis.paise
              : null,
        };
      }),
    };
  });
  // Two plants of one project share the journal account of the project.
  return {
    ...head(g),
    rows: rows.map((r) => {
      const charged = sum(
        rows.filter((x) => x.project === r.project),
        (x) => x.chargedPaise,
      );
      return { ...r, booksWord: compare(charged, r.booksPaise) };
    }),
  };
}
/** What the newest released rate analysis counts for 1 m³ of a grade of a plant. */
const analysisRate = (s, plantId, grade) =>
  s.one(
    `SELECT r.rate_paise paise,d.doc_no number FROM est_resources r JOIN est_documents d ON d.id=r.analysis_id AND d.kind='ANALYSIS' AND d.state='RELEASED' AND d.deleted_at IS NULL
     JOIN est_rate_sources x ON x.rate_id=r.rate_id AND x.deleted_at IS NULL WHERE r.company_id=? AND x.plant_id=? AND x.grade=? AND r.deleted_at IS NULL ORDER BY d.basis_day DESC,d.updated_at DESC,d.doc_no DESC LIMIT 1`,
    s.c,
    plantId,
    grade,
  );
// ---------- the routes. The third column is the right of the route. ----------
export const payrollPlantRoutes = [
  ["get", "/fin/payroll-plant/payroll", ledgerView, payrollBooks],
  ["get", "/fin/payroll-plant/machines", ledgerView, machineBooks],
  ["get", "/fin/payroll-plant/batching-plant", ledgerView, plantBooks],
];
export function mountPayrollPlant(api, deps) {
  for (const [method, path, , run] of payrollPlantRoutes)
    api[method](path, (req, res) => {
      res
        .set("Cache-Control", "private, no-store")
        .json({ data: run(deps, req.actor, req.query) });
    });
}
