import {
  accrualAccounts,
  accrualConfirm,
  accrualRun,
  accrualType,
  bcaFlag,
  bcaView,
  monthEnds,
  monthFrom,
  spreadNatures,
  spreadType,
} from "../../../shared/budgetActual.js";
import { headOfficeView } from "../../../shared/finCentres.js";
import { can } from "../../platform/authz/index.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import {
  collect,
  costLines,
  openOn,
  shared,
  sharesOf,
  vouchersOf,
} from "./accrualSources.js";
import { bcaScope } from "./budgetActual.js";
import { dimensionFields, newBook, PostingFault } from "./engine.js";
import { journalOf, reverseJournal, writeJournal } from "./journals.js";
import { paperLinks } from "./trace.js";
// The accruals of a month: what was used and has no approved bill on the last
// day. One run for each project and month, one numbered line for each source. The
// Accounts Manager or the CFO confirms it. The entry of a line counts on the last
// day of the month and is taken back on the first day of the next one.
const table = "fin_accruals",
  runs = "fin_accrual_runs",
  spreads = "fin_spreads";
const monthOf = (v) => {
  check(typeof v === "string" && date(v + "-01"), 422, "Choose the month");
  return v;
};
const text = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
const reasonIn = (v) => {
  const words = text(v);
  check(
    words.length >= 5 && words.length <= 300,
    422,
    "Give the reason in 5 letters or more",
  );
  return words;
};
// The run of the clock has no person, so a number of a line names nobody.
function numberOf(s, series, day, asked = {}) {
  ensureSeries(s.deps.db, {
    companyId: s.c,
    series,
    format: "{PREFIX}-{SEQ:4}",
    reset: "NEVER",
    createPermission: accrualRun,
  });
  return issueNumber(s.deps.db, {
    companyId: s.c,
    series,
    ...asked,
    at: new Date(day + "T06:30:00Z"),
  });
}
const runOf = (s, projectId, month) =>
  s.one(
    `SELECT * FROM ${runs} WHERE company_id=? AND project_id=? AND month=? AND deleted_at IS NULL`,
    s.c,
    projectId,
    month,
  );
const linesOf = (s, run) =>
  run
    ? s.all(
        `SELECT * FROM ${table} WHERE company_id=? AND run_id=? AND deleted_at IS NULL ORDER BY number`,
        s.c,
        run.id,
      )
    : [];
const keyOf = (x) =>
  [
    x.kind,
    x.source_type ?? x.sourceType,
    x.source_id ?? x.sourceId,
  ].join("|");
/** The cost lines of an entry by the accounts and the dimensions in force, and
 * what is missing. Nothing is guessed. */
function costEntry(b, day, entry) {
  const missing = new Set(),
    lines = entry.map((l) => {
      const account = (l.ownAccount && b.costAccount(l.costCode)) || l.account,
        rules = b.dimensions(account, day),
        place = { ...l };
      for (const [dimension, field] of Object.entries(dimensionFields)) {
        if (rules[dimension] === "MANDATORY" && !place[field])
          missing.add(dimension);
        if (rules[dimension] === "NOT_ALLOWED") place[field] = null;
      }
      if (rules.WBS === "MANDATORY" && !place.costCode)
        missing.add("COST_CODE");
      return { ...place, account, accountId: b.account(account, day) };
    });
  return { lines, missing: [...missing] };
}
/** Reads the sources again and keeps the lines of the run with them. What a
 * person left out or changed stays so. */
function sync(s, run) {
  const end = monthEnds(run.month)[1],
    old = new Map(linesOf(s, run).map((l) => [keyOf(l), l])),
    found = collect(s, run.project_id, run.month);
  for (const x of found) {
    const row = old.get(keyOf(x)),
      fields = {
        posted: x.posted,
        source_no: x.sourceNo,
        source_on: x.sourceOn ?? null,
        partner_code: x.partner?.code ?? null,
        partner_name: x.partner?.name ?? null,
        title: x.title,
        basis: x.basis,
        commitment_id: x.commitment ?? null,
        quantity_milli: x.quantityMilli ?? null,
        unit: x.unit ?? null,
        rate_paise: x.ratePaise ?? null,
        found_paise: x.paise,
      },
      // The work and the cost code that a person gave stay.
      given = row?.changed_by,
      own = {
        wbs_code: given ? row.wbs_code : (x.wbs ?? null),
        cost_code: given ? row.cost_code : (x.costCode ?? null),
        amount_paise:
          given && row.amount_paise !== row.found_paise
            ? row.amount_paise
            : x.paise,
        entry: given ? row.entry : x.entry ? JSON.stringify(x.entry) : null,
      };
    old.delete(keyOf(x));
    if (!row) {
      s.save(table, {
        project_id: run.project_id,
        run_id: run.id,
        number: numberOf(s, "ACR", end),
        kind: x.kind,
        source_type: x.sourceType,
        source_id: x.sourceId,
        ...fields,
        ...own,
      });
      continue;
    }
    const next = { ...fields, ...own };
    // A line that the papers took away and brought back counts again.
    if (row.state === "DROPPED" && !row.changed_by)
      Object.assign(next, { state: "PROPOSED", reason: null });
    if (Object.entries(next).some(([k, v]) => row[k] !== v))
      s.save(table, next, row);
  }
  for (const row of old.values())
    if (row.state === "PROPOSED")
      s.save(
        table,
        { state: "DROPPED", reason: "No longer open", changed_by: null },
        row,
      );
}
/** The run of a month. It starts on the last day; before that the month is not
 * over and its accrual would be a guess. */
export function makeRun(s, projectId, month) {
  const day = today(s.deps),
    [, end] = monthEnds(month);
  check(day >= end, 422, "The accruals run on the last day of the month");
  let run = runOf(s, projectId, month);
  check(
    run?.state !== "CONFIRMED",
    409,
    "The accruals of this month are confirmed already",
  );
  if (!run)
    run = s.find(
      runs,
      s.save(runs, { project_id: projectId, month, run_on: day }),
    );
  sync(s, run);
  return run.id;
}
const project = (deps, a, b, right) => {
  check(
    typeof b?.projectId === "string" && b.projectId !== "all",
    422,
    "Choose a project",
  );
  return bcaScope(deps, a, b.projectId, right);
};
/** POST /fin/accruals/run */
export function runAccruals(deps, a, b) {
  const g = project(deps, a, b, accrualRun),
    month = monthOf(b.month);
  return atomic(deps.db, () => {
    makeRun(g.s, g.projectId, month);
    return listAccruals(deps, a, { project: g.projectId, month });
  });
}
function lineFor(deps, a, id, version) {
  const s = store(deps, a),
    row = s.find(table, String(id));
  check(row, 404, "Accrual not found");
  bcaScope(deps, a, row.project_id, accrualRun);
  check(
    row.state !== "CONFIRMED" &&
      s.find(runs, row.run_id).state === "PROPOSED",
    409,
    "The accruals of this month are confirmed already",
  );
  check(version === row.version, 409, "Record changed");
  return { s, row };
}
const answer = (deps, a, row) => {
  const { month, project_id } = store(deps, a).find(runs, row.run_id);
  return listAccruals(deps, a, { project: project_id, month });
};
/** PUT /fin/accruals/:id: another amount, or the work and the cost code. What a
 * receipt or a measurement says is changed there, not here. */
export function changeAccrual(deps, a, id, b) {
  return atomic(deps.db, () => {
    const { s, row } = lineFor(deps, a, id, b?.version);
    check(
      row.posted === "RUN" && row.kind !== "SPREAD",
      409,
      "This amount comes from its paper. Change it there",
    );
    const reason = reasonIn(b.reason),
      paise = b.amountPaise ?? row.amount_paise,
      wbs = b.wbsCode === undefined ? row.wbs_code : text(b.wbsCode) || null,
      code =
        b.costCode === undefined ? row.cost_code : text(b.costCode) || null;
    check(
      Number.isSafeInteger(paise) && paise > 0,
      422,
      "Check the amount",
    );
    check(
      !wbs ||
        s.one(
          "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          row.project_id,
          wbs,
        ),
      422,
      "Choose a WBS item of the project",
    );
    check(
      !code ||
        s.one(
          "SELECT 1 FROM fin_cost_codes WHERE company_id=? AND code=? AND state='ACTIVE' AND deleted_at IS NULL",
          s.c,
          code,
        ),
      422,
      "Choose a cost code",
    );
    const entry = shared(JSON.parse(row.entry), paise).map((l) =>
      // The head office has no work of a project.
      l.project && (b.wbsCode !== undefined || b.costCode !== undefined)
        ? { ...l, wbs: wbs ?? l.wbs, costCode: code ?? l.costCode }
        : l,
    );
    s.save(
      table,
      {
        state: "PROPOSED",
        amount_paise: paise,
        wbs_code: wbs,
        cost_code: code,
        entry: JSON.stringify(entry),
        reason,
        changed_by: a.userId,
      },
      row,
    );
    return answer(deps, a, row);
  });
}
/** POST /fin/accruals/:id/drop: the line is left out, with its reason. */
export function dropAccrual(deps, a, id, b) {
  return atomic(deps.db, () => {
    const { s, row } = lineFor(deps, a, id, b?.version);
    check(
      row.posted === "RUN",
      409,
      "This cost is in the books already. Its paper takes it out",
    );
    check(row.state === "PROPOSED", 409, "The line is left out already");
    s.save(
      table,
      { state: "DROPPED", reason: reasonIn(b.reason), changed_by: a.userId },
      row,
    );
    return answer(deps, a, row);
  });
}
const narration = (s, row, projectId, month) =>
  [
    row.number,
    row.partner_name,
    "Accrual",
    row.kind === "SPREAD" ? spreadNatures[row.title] : row.title,
    s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      projectId,
    )?.name,
    month,
  ]
    .filter(Boolean)
    .join(" · ");
function bookLine(s, b, run, row) {
  const [, end] = monthEnds(run.month),
    { lines } = costEntry(b, end, JSON.parse(row.entry));
  const spread = row.kind === "SPREAD",
    credit = spread ? accrualAccounts.prepaid : accrualAccounts.due;
  return writeJournal(s, {
    projectId: run.project_id,
    voucherType: "JV",
    kind: "POSTING",
    postingDate: end,
    module: "fin",
    sourceType: accrualType,
    sourceId: row.id,
    sourceNo: row.number,
    sourceKey: accrualType + ":" + row.id,
    narration: narration(s, row, run.project_id, run.month),
    lines: [
      ...lines
        .filter((l) => l.paise)
        .map(({ paise, ...l }) => ({ ...l, debitPaise: paise })),
      {
        accountId: b.account(credit, end),
        creditPaise: row.amount_paise,
        project: lines[0].project ?? null,
        ...(row.partner_code && {
          partner: { code: row.partner_code, name: row.partner_name },
        }),
      },
    ],
  });
}
const firstOfNext = (month) => monthFrom(month, 1) + "-01";
function takeBackLine(s, row, month) {
  return reverseJournal(s, row.journal_id, {
    reason: "Accrual taken back on the first day of the next month",
    postingDate: firstOfNext(month),
  });
}
// A rule or an account that is missing is an answer for the person, not a fault.
const plainly = (run) => {
  try {
    return run();
  } catch (e) {
    if (e instanceof PostingFault)
      check(false, 409, e.message + " " + (e.facts.account ?? ""));
    throw e;
  }
};
/** POST /fin/accruals/confirm: `totalPaise` is the sum that the person saw. */
export function confirmAccruals(deps, a, b) {
  const g = project(deps, a, b, accrualConfirm),
    month = monthOf(b.month),
    { s } = g;
  return atomic(deps.db, () => {
    const id = makeRun(s, g.projectId, month),
      run = s.find(runs, id),
      all = linesOf(s, run),
      lines = all.filter((l) => l.state === "PROPOSED"),
      day = today(deps);
    check(
      b.totalPaise === lines.reduce((n, l) => n + l.amount_paise, 0),
      409,
      "The figures changed. Look at them again",
    );
    // To leave a line out is a change too.
    check(
      !all.some((l) => l.changed_by === a.userId),
      403,
      "Another person confirms the lines that you changed",
    );
    const book = newBook(s),
      end = monthEnds(month)[1],
      open = lines.find(
        (l) =>
          l.posted === "RUN" &&
          plainly(() => costEntry(book, end, JSON.parse(l.entry))).missing
            .length,
      );
    check(
      !open,
      409,
      "Give the work and the cost code of " + open?.number,
    );
    for (const row of lines) {
      const journal =
        row.posted === "RUN"
          ? plainly(() => bookLine(s, book, run, row)).id
          : null;
      s.save(
        table,
        {
          state: "CONFIRMED",
          confirmed_by: a.userId,
          confirmed_on: day,
          journal_id: journal,
        },
        row,
      );
      if (journal && row.kind !== "SPREAD" && day >= firstOfNext(month))
        takeBackLine(s, { ...row, journal_id: journal }, month);
    }
    s.save(
      runs,
      { state: "CONFIRMED", confirmed_by: a.userId, confirmed_on: day },
      run,
    );
    for (const row of lines)
      if (row.posted === "RUN" && row.kind !== "SPREAD")
        for (const l of new Map(
          JSON.parse(row.entry)
            .filter((l) => l.project && l.wbs && l.costCode)
            .map((l) => [l.wbs + "|" + l.costCode, l]),
        ).values())
          hear(g, {
            wbsCode: l.wbs,
            costCode: l.costCode,
            item: null,
            docNo: row.number,
          });
    return listAccruals(deps, a, { project: g.projectId, month });
  });
}
/** @type {Set<(g:any,place:{wbsCode:string,costCode:string,item:null,docNo:string})=>void>} */
const listeners = new Set();
/** Hears of each work and cost code that a confirmed line brings a cost to. */
export const onAccrual = (fn) => listeners.add(fn);
const hear = (g, place) => {
  for (const fn of listeners) fn(g, place);
};
const names = (s) => {
  const kept = new Map();
  return (id) => {
    if (!id) return null;
    if (!kept.has(id))
      kept.set(
        id,
        id === "system"
          ? null
          : (s.one(
              "SELECT name FROM iam_users WHERE company_id=? AND id=?",
              s.c,
              id,
            )?.name ?? null),
      );
    return kept.get(id);
  };
};
const isOffice = (row) =>
  !!row.entry && JSON.parse(row.entry).every((l) => !l.project);
/** GET /fin/accruals: the run of a month with its lines by kind. */
export function listAccruals(deps, a, q = {}) {
  const g = bcaScope(deps, a, q.project),
    { s, projectId } = g,
    day = today(deps),
    ended = monthEnds(day.slice(0, 7))[1] === day,
    // The last month that is over, or this one on its last day.
    newest = ended ? day.slice(0, 7) : monthFrom(day.slice(0, 7), -1),
    month = q.month ? monthOf(q.month) : newest,
    run = runOf(s, projectId, month),
    place = { projectId },
    office = can(a, headOfficeView, place),
    name = names(s),
    [, end] = monthEnds(month),
    book = newBook(s),
    all = linesOf(s, run),
    seen = all.filter((l) => office || !isOffice(l)),
    link = paperLinks(
      s,
      a,
      seen.map((l) => paperOf(s, l)),
    ),
    journals = new Map(
      seen
        .filter((l) => l.journal_id)
        .map((l) => [l.id, s.find("fin_journals", l.journal_id)]),
    ),
    rows = seen.map((l) => {
      const paper = paperOf(s, l),
        journal =
          journals.get(l.id) ??
          (l.posted === "SOURCE" && l.source_type === "INV_GRN"
            ? journalOf(s, "INV_GRN", paper.id)[0]
            : null),
        back =
          l.journal_id &&
          s.one(
            "SELECT number,posting_date FROM fin_journals WHERE company_id=? AND reverses_id=?",
            s.c,
            l.journal_id,
          );
      return {
        id: l.id,
        version: l.version,
        number: l.number,
        kind: l.kind,
        state: l.state,
        posted: l.posted,
        basis: l.basis,
        sourceNo: l.source_no,
        sourceOn: l.source_on,
        party: l.partner_name,
        title: l.title,
        office: isOffice(l),
        wbs: l.wbs_code,
        costCode: l.cost_code,
        quantityMilli: l.quantity_milli,
        unit: l.unit,
        ratePaise: l.rate_paise,
        foundPaise: l.found_paise,
        amountPaise: l.amount_paise,
        reason: l.reason,
        changedBy: name(l.changed_by),
        confirmedBy: name(l.confirmed_by),
        confirmedOn: l.confirmed_on,
        // The bill of this cost is not in the books.
        billOpen: l.kind === "EXPENSE" && !billCame(s, l, month),
        missing:
          l.posted === "RUN" && l.state === "PROPOSED"
            ? missingOf(book, end, l)
            : [],
        journal: journal && {
          number: journal.number,
          day: journal.posting_date,
        },
        // A receipt that has no journal waits on the page Postings.
        waitsInPostings:
          l.source_type === "INV_GRN" && l.basis !== "RATE_OPEN" && !journal,
        back: back ? { number: back.number, day: back.posting_date } : null,
        paper: link(paper.type, paper.id),
      };
    }),
    counted = rows.filter((r) => r.state !== "DROPPED"),
    hidden = all.length - seen.length,
    mayConfirm = can(a, accrualConfirm, place);
  return {
    project: projectId,
    projects: g.projects,
    month,
    newest,
    asOf: end,
    run: run && {
      state: run.state,
      runOn: run.run_on,
      confirmedBy: name(run.confirmed_by),
      confirmedOn: run.confirmed_on,
    },
    rows,
    totalPaise: counted.reduce((n, r) => n + r.amountPaise, 0),
    hidden,
    backOn: firstOfNext(month),
    vouchers: vouchersOf(s, projectId, month).map((v) => ({
      number: v.number,
      day: v.voucher_on,
      narration: v.narration,
      reverseOn: v.reverse_on,
      amountPaise: v.total_paise,
      costCode: v.lines[0]?.cost_code ?? null,
    })),
    spreads: office || can(a, accrualRun, place) ? spreadRows(s, a, projectId, name) : [],
    spreadBills: can(a, accrualRun, place) ? spreadable(s, projectId) : [],
    can: {
      run: can(a, accrualRun, place) && run?.state !== "CONFIRMED",
      confirm: mayConfirm && !hidden && run?.state === "PROPOSED",
      spread: can(a, accrualRun, place),
      confirmSpread: mayConfirm,
    },
  };
}
const missingOf = (book, day, l) => {
  try {
    return costEntry(book, day, JSON.parse(l.entry)).missing;
  } catch (e) {
    if (e instanceof PostingFault) return ["ACCOUNT"];
    throw e;
  }
};
// The paper that a person opens for a line.
function paperOf(s, l) {
  const id = l.source_id.split(":")[0];
  if (l.source_type === "INV_GRN")
    return { type: "INV_GRN", id: s.find("inv_grn_lines", id)?.grn_id ?? id };
  if (l.source_type === "CTR_WO")
    return {
      type: "CTR_WO",
      id: s.find("ctr_work_order_items", id)?.work_order_id ?? id,
    };
  if (l.source_type === "FIN_AP_BILL")
    return {
      type: "FIN_AP_BILL",
      id: s.find("fin_ap_bill_lines", id)?.bill_id ?? id,
    };
  if (l.source_type === spreadType)
    return { type: "FIN_AP_DIRECT", id: s.find(spreads, id)?.bill_id ?? id };
  return { type: l.source_type, id };
}
// Whether the bill of an expense has reached the books since.
function billCame(s, l, month) {
  const b = s.find("fin_ap_bills", l.source_id.split(":")[0]);
  if (!b) return false;
  return l.basis === "BILL_WAITS"
    ? b.state === "APPROVED"
    : !!s.one(
        "SELECT 1 FROM fin_ap_bills WHERE company_id=? AND project_id=? AND partner_code IS ? AND expense_head IS ? AND place IS ? AND state='APPROVED' AND substr(invoice_date,1,7)=? AND deleted_at IS NULL",
        s.c,
        b.project_id,
        b.partner_code,
        b.expense_head,
        b.place,
        month,
      );
}
// ---------- a cost that belongs to several months ----------
const spreadable = (s, projectId) =>
  s
    .all(
      `SELECT b.id,b.number,b.partner_name,b.invoice_date,b.expense_head FROM fin_ap_bills b WHERE b.company_id=? AND b.project_id=? AND b.kind='DIRECT' AND b.state='APPROVED' AND b.deleted_at IS NULL
       AND NOT EXISTS(SELECT 1 FROM fin_spreads x WHERE x.bill_id=b.id AND x.state<>'DROPPED' AND x.deleted_at IS NULL) ORDER BY b.invoice_date DESC,b.number DESC LIMIT 200`,
      s.c,
      projectId,
    )
    .flatMap((b) => {
      const paise = costLines(s, b.id).reduce((n, l) => n + l.paise, 0);
      return paise
        ? [
            {
              id: b.id,
              number: b.number,
              party: b.partner_name,
              day: b.invoice_date,
              amountPaise: paise,
            },
          ]
        : [];
    });
const spreadRows = (s, a, projectId, name) => {
  const rows = s.all(
      "SELECT x.*,b.number bill_no,b.partner_name FROM fin_spreads x JOIN fin_ap_bills b ON b.id=x.bill_id WHERE x.company_id=? AND x.project_id=? AND x.deleted_at IS NULL ORDER BY x.number DESC",
      s.c,
      projectId,
    ),
    link = paperLinks(
      s,
      a,
      rows.map((x) => ({ type: "FIN_AP_DIRECT", id: x.bill_id })),
    );
  return rows.map((x) => {
    const shares = sharesOf(x),
      taken = s.one(
        "SELECT count(*) n,coalesce(sum(amount_paise),0) paise FROM fin_accruals WHERE company_id=? AND kind='SPREAD' AND state='CONFIRMED' AND substr(source_id,1,36)=? AND deleted_at IS NULL",
        s.c,
        x.id,
      );
    return {
      id: x.id,
      version: x.version,
      number: x.number,
      state: x.state,
      nature: x.nature,
      billNo: x.bill_no,
      party: x.partner_name,
      firstMonth: x.first_month,
      months: x.months,
      amountPaise: x.amount_paise,
      sharePaise: shares[0],
      monthsTaken: taken.n,
      leftPaise: x.amount_paise - taken.paise,
      madeBy: name(x.created_by),
      mine: x.created_by === a.userId,
      confirmedBy: name(x.confirmed_by),
      paper: link("FIN_AP_DIRECT", x.bill_id),
    };
  });
};
/** POST /fin/spreads: the cost of an approved bill over its months. */
export function createSpread(deps, a, b, key) {
  const g = project(deps, a, b, accrualRun),
    { s } = g;
  return atomic(deps.db, () => {
    const bill = s.find("fin_ap_bills", text(b.billId));
    check(
      bill &&
        bill.project_id === g.projectId &&
        spreadable(s, g.projectId).some((x) => x.id === bill.id),
      422,
      "Choose an approved bill that is in the books",
    );
    check(
      Object.hasOwn(spreadNatures, b.nature ?? ""),
      422,
      "Choose what the cost is",
    );
    check(
      Number.isInteger(b.months) && b.months >= 2 && b.months <= 60,
      422,
      "Spread the cost over 2 to 60 months",
    );
    const first = monthOf(b.firstMonth),
      entry = costLines(s, bill.id);
    check(
      first >= monthFrom(bill.invoice_date.slice(0, 7), -12),
      422,
      "Choose the first month of the cost",
    );
    s.save(spreads, {
      project_id: g.projectId,
      number: numberOf(s, "PPD", today(deps), {
        projectId: g.projectId,
        actor: a,
        requestKey: key,
      }),
      bill_id: bill.id,
      nature: b.nature,
      first_month: first,
      months: b.months,
      amount_paise: entry.reduce((n, l) => n + l.paise, 0),
      entry: JSON.stringify(entry),
    });
    return listAccruals(deps, a, { project: g.projectId, month: b.month });
  });
}
/** POST /fin/spreads/:id/confirm and /drop. The confirmation takes the whole cost
 * out of this month; each run brings the share of its month back. */
export function decideSpread(deps, a, id, b, confirm) {
  return atomic(deps.db, () => {
    const s = store(deps, a),
      x = s.find(spreads, String(id));
    check(x, 404, "Spread cost not found");
    bcaScope(deps, a, x.project_id, confirm ? accrualConfirm : accrualRun);
    check(x.state === "PROPOSED", 409, "The spread cost is decided already");
    check(b?.version === x.version, 409, "Record changed");
    if (!confirm) s.save(spreads, { state: "DROPPED" }, x);
    else {
      check(x.created_by !== a.userId, 403, "The maker cannot approve");
      const day = today(deps),
        book = newBook(s),
        bill = s.find("fin_ap_bills", x.bill_id),
        { id: journal } = plainly(() =>
          writeJournal(s, {
            projectId: x.project_id,
            voucherType: "JV",
            kind: "POSTING",
            postingDate: day,
            module: "fin",
            sourceType: spreadType,
            sourceId: x.id,
            sourceNo: x.number,
            sourceKey: spreadType + ":" + x.id,
            narration: [
              x.number,
              bill.partner_name,
              spreadNatures[x.nature],
              bill.number,
            ].join(" · "),
            lines: [
              {
                accountId: book.account(accrualAccounts.prepaid, day),
                debitPaise: x.amount_paise,
                partner: { code: bill.partner_code, name: bill.partner_name },
              },
              ...costEntry(book, day, JSON.parse(x.entry)).lines.map(
                ({ paise, ...l }) => ({ ...l, creditPaise: paise }),
              ),
            ],
          }),
        );
      s.save(
        spreads,
        {
          state: "CONFIRMED",
          journal_id: journal,
          confirmed_by: a.userId,
          confirmed_on: day,
        },
        x,
      );
    }
    return listAccruals(deps, a, { project: x.project_id, month: b.month });
  });
}
// ---------- the lines behind "Accruals in actual" ----------
/** The cost of a day that has no bill yet: the goods and the work from their
 * papers, and the lines of the run that stand in the books on that day. */
export function standingOn(g, day) {
  const { s, projectId } = g,
    line = (x) => ({
      kind: x.kind,
      number: x.number ?? null,
      sourceNo: x.sourceNo,
      sourceOn: x.sourceOn,
      party: x.partner?.name ?? null,
      title: x.title,
      quantityMilli: x.quantityMilli ?? null,
      unit: x.unit ?? null,
      ratePaise: x.ratePaise ?? null,
      amountPaise: x.paise,
    }),
    // The number that the run of this month gave to the line.
    numbers = new Map(
      linesOf(s, runOf(s, projectId, day.slice(0, 7)))
        .filter((l) => l.state !== "DROPPED")
        .map((l) => [keyOf(l), l.number]),
    );
  return [
    ...openOn(s, projectId, day).map((x) =>
      line({ ...x, number: numbers.get(keyOf(x)) }),
    ),
    ...s
      .all(
        `SELECT x.* FROM ${table} x JOIN fin_journals j ON j.id=x.journal_id WHERE x.company_id=?1 AND x.project_id=?2 AND j.posting_date<=?3 AND x.kind<>'SPREAD'
         AND EXISTS(SELECT 1 FROM fin_journal_lines l WHERE l.journal_id=j.id AND l.profit_centre=?2)
         AND NOT EXISTS(SELECT 1 FROM fin_journals r WHERE r.reverses_id=j.id AND r.posting_date<=?3) ORDER BY x.number`,
        s.c,
        projectId,
        day,
      )
      .map((l) =>
        line({
          kind: l.kind,
          number: l.number,
          sourceNo: l.source_no,
          sourceOn: l.source_on,
          partner: { name: l.partner_name },
          title: l.title,
          quantityMilli: l.quantity_milli,
          unit: l.unit,
          ratePaise: l.rate_paise,
          paise: l.amount_paise,
        }),
      ),
  ];
}
// ---------- the clock ----------
/** On the last day of a month the run of each project is made, and on the first
 * day of the next one the entries are taken back, each once. */
export function scheduledAccruals(deps) {
  let done = 0;
  for (const { id } of deps.db
    .prepare(
      "SELECT id FROM core_companies c WHERE EXISTS(SELECT 1 FROM fin_posting_rules r WHERE r.company_id=c.id AND r.deleted_at IS NULL)",
    )
    .all()) {
    if (!isEnabled(deps.db, bcaFlag, deps.config.mode, id)) continue;
    const s = store(deps, { companyId: id, userId: "system" }),
      day = today(deps),
      month = day.slice(0, 7);
    if (monthEnds(month)[1] === day)
      for (const p of s.all(
        "SELECT code FROM proj_projects WHERE company_id=? AND done<100 AND deleted_at IS NULL",
        id,
      ))
        if (!runOf(s, p.code, month))
          done += apart(() => {
            makeRun(s, p.code, month);
            tell(s, p.code, month);
          }, s);
    for (const l of s.all(
      `SELECT x.*,r.month FROM ${table} x JOIN ${runs} r ON r.id=x.run_id WHERE x.company_id=? AND x.journal_id IS NOT NULL AND x.kind<>'SPREAD' AND r.month<? AND NOT EXISTS(SELECT 1 FROM fin_journals b WHERE b.reverses_id=x.journal_id)`,
      id,
      month,
    ))
      done += apart(() => takeBackLine(s, l, l.month), s);
  }
  return done;
}
// One project or one line never holds up the next. A closed period is tried again.
function apart(run, s) {
  try {
    atomic(s.deps.db, run);
    return 1;
  } catch (e) {
    if (e.status !== 409) console.error("Accrual", e.message);
    return 0;
  }
}
function tell(s, projectId, month) {
  const who = s.role("ACCMGR", projectId);
  if (who && can(s.person(who.id), accrualConfirm, { projectId }))
    s.assign(
      "accruals-" + projectId + "-" + month,
      who.id,
      projectId,
      "fin",
      "Accruals of the month to confirm: " + projectId,
      month,
      monthFrom(month, 1) + "-01",
      "/finance/budget-actual?" +
        new URLSearchParams({ project: projectId, q: "accruals" }),
      bcaView,
    );
}
