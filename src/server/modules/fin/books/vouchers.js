import {
  attachOption,
  booksFlag,
  cfoOption,
  controlAccounts,
  ledgerView,
  manualReasons,
  takenBack,
  voucherEntity,
  vouchersCreate,
  vouchersPath,
  vouchersView,
  voucherType,
} from "../../../../shared/finBooks.js";
import { can } from "../../../platform/authz/index.js";
import { workflow } from "../../../platform/workflow/service.js";
import { isEnabled } from "../../core/flags.js";
import { ensureSeries, issueNumber } from "../../core/numbering/index.js";
import { check } from "../../eng/validators.js";
import { projectRows } from "../../proj/index.js";
import { date } from "../../hr/validators.js";
import { atomic, instant, store, today } from "../../updates/store.js";
import { costCodes } from "../directBills.js";
import { closedPeriod, reverseJournal, writeJournal } from "../journals.js";
import { optionValue } from "../options.js";
import { cfoDecides } from "../protocolLimits.js";
import { valuesOn } from "../revisions.js";
import { salaryFree } from "../salary.js";
import { bookScope, seen } from "./access.js";
import { partiesOf } from "../parties/ledgers.js";
import { placeChoices, placedType, placement } from "./party.js";
// The manual voucher: the few entries that no module makes. It needs a reason of
// the list, a narration that reads well and, from an amount on, its paper. It
// never touches a control account, except to give a line there its party. The Accounts Manager approves it, the CFO
// from the own limit, and only then it is a journal.
const table = "fin_vouchers",
  linesTable = "fin_voucher_lines",
  open = ["DRAFT", "RETURNED"];
const enabled = (deps, a) =>
  isEnabled(deps.db, booksFlag, deps.config.mode, a.companyId);
const text = (v) => (typeof v === "string" ? v.trim() : "");
// The dimensions that a line of a manual voucher can name, with its field.
const fields = {
  WBS: ["wbs", "its work"],
  COST_CENTRE: ["costCentre", "its cost centre"],
  DEPARTMENT: ["department", "its department"],
};
/** What an account asks of a manual line on a day, or why it takes none. */
function demands(s, code, on) {
  const { values, startsOn } = valuesOn(s, "ACCOUNT", code, on),
    rules = valuesOn(s, "DIMENSIONS", code, on).values ?? {},
    refused =
      controlAccounts[code] ??
      // The employee and the machine come with the paper of their module.
      (Object.keys(rules).some(
        (k) =>
          rules[k] === "MANDATORY" &&
          k !== "PROJECT" &&
          !Object.hasOwn(fields, k),
      )
        ? "Accounts"
        : null);
  return {
    active: values?.state === "ACTIVE" && !startsOn,
    keeper: refused,
    rules,
  };
}
function readLine(g, project, on, l, i) {
  const { s } = g,
    no = i + 1 + ": ",
    account = s.one(
      "SELECT id,code,name FROM fin_accounts WHERE company_id=? AND code=? AND level='ACCOUNT' AND deleted_at IS NULL",
      s.c,
      text(l?.account),
    );
  check(account, 422, "Choose the account of each line");
  const { active, keeper, rules } = demands(s, account.code, on);
  check(
    !keeper,
    422,
    "Line " +
      no +
      account.code +
      " is a control account. Only its module writes there",
  );
  check(active, 422, "Line " + no + account.code + " is not open on this day");
  const debit = l.debitPaise ?? 0,
    credit = l.creditPaise ?? 0;
  check(
    Number.isSafeInteger(debit) &&
      Number.isSafeInteger(credit) &&
      debit >= 0 &&
      credit >= 0 &&
      (debit === 0) !== (credit === 0),
    422,
    "Enter a debit or a credit on each line",
  );
  const given = {
    wbs: text(l.wbs) || null,
    costCode: text(l.costCode) || null,
    costCentre: text(l.costCentre) || null,
    department: text(l.department) || null,
  };
  const need = (ok, what) =>
    check(ok, 422, "Line " + no + account.code + " needs " + what);
  need(rules.PROJECT !== "MANDATORY" || project, "a project");
  for (const [key, [field, what]] of Object.entries(fields)) {
    need(rules[key] !== "MANDATORY" || given[field], what);
    if (rules[key] === "NOT_ALLOWED") given[field] = null;
  }
  // A cost that needs its work needs its cost code, or no budget line meets it.
  need(rules.WBS !== "MANDATORY" || given.costCode, "its cost code");
  check(
    !given.wbs || project?.wbs.some((x) => x.code === given.wbs),
    422,
    "Choose a WBS item of the project",
  );
  check(
    !given.costCentre ||
      project?.stores.some((x) => x.code === given.costCentre),
    422,
    "Choose a cost centre of the project",
  );
  check(
    !given.costCode || costCodes(s).some((c) => c.code === given.costCode),
    422,
    "Choose the cost code",
  );
  check(
    !given.department ||
      (given.department.length >= 2 && given.department.length <= 80),
    422,
    "Enter the department",
  );
  return {
    project_id:
      rules.PROJECT === "NOT_ALLOWED" ? null : (project?.code ?? null),
    account_id: account.id,
    debit_paise: debit,
    credit_paise: credit,
    wbs_code: given.wbs,
    cost_code: given.costCode,
    cost_centre: given.costCentre,
    department: given.department,
  };
}
/** The whole voucher, checked. The same check runs when it is sent and again
 * when the last approver agrees, because masters and periods can change. */
function read(g, b, voucherId = "") {
  const { s, deps } = g,
    placed = b?.placesLine
      ? placement(g, { placesLine: b.placesLine, party: b.party, voucherId })
      : null;
  // The line says the project and what is corrected.
  if (placed)
    b = {
      ...b,
      projectId: placed.line.project_id,
      reason: "CORRECTION",
      corrects: placed.line.journal_id,
      reverseOn: null,
    };
  const wanted = text(b?.projectId),
    project = wanted ? g.projects.find((p) => p.code === wanted) : null,
    now = today(deps);
  check(wanted ? project : g.company, 403, "Project access denied");
  check(date(b.day) && b.day <= now, 422, "Choose a day up to today");
  const closed = closedPeriod(s, project?.code ?? null, b.day);
  check(!closed, 409, "The period of " + b.day + " is closed");
  check(
    Object.hasOwn(manualReasons, b.reason ?? ""),
    422,
    "Choose the reason of the voucher",
  );
  const words = b.reason === "OTHER" ? text(b.reasonWords) : null;
  check(
    b.reason !== "OTHER" || (words.length >= 5 && words.length <= 200),
    422,
    "Say the other reason in 5 letters or more",
  );
  let wrong = null;
  if (b.reason === "CORRECTION") {
    wrong = s.one(
      "SELECT * FROM fin_journals WHERE company_id=? AND (id=?2 OR number=?2)",
      s.c,
      text(b.corrects),
    );
    check(
      wrong &&
        (wrong.project_id
          ? g.projects.some((p) => p.code === wrong.project_id)
          : g.company),
      422,
      "Choose the voucher that is wrong",
    );
  }
  const narration = text(b.narration).replace(/\s+/g, " ");
  check(
    narration.length >= 20 && narration.length <= 500,
    422,
    "Write the narration in 20 letters or more",
  );
  const back = text(b.reverseOn) || null;
  check(
    !back || (takenBack.includes(b.reason) && date(back) && back > b.day),
    422,
    "An accrual or a provision is taken back on a later day",
  );
  const head = {
    project_id: project?.code ?? null,
    voucher_on: b.day,
    reason: b.reason,
    reason_words: words,
    corrects_id: wrong?.id ?? null,
    narration,
    reverse_on: back,
    places_line_id: placed?.line.id ?? null,
    party_code: placed?.party.code ?? null,
  };
  if (placed) {
    check(
      demands(s, placed.line.account, b.day).active,
      422,
      placed.line.account + " is not open on this day",
    );
    return {
      head: { ...head, total_paise: placed.amount },
      placed,
      lines: placed.lines.map((l) => ({
        project_id: l.project,
        account_id: l.accountId,
        debit_paise: l.debitPaise ?? 0,
        credit_paise: l.creditPaise ?? 0,
        wbs_code: l.wbs,
        cost_code: l.costCode,
        cost_centre: l.costCentre,
        department: l.department,
      })),
    };
  }
  check(
    Array.isArray(b.lines) && b.lines.length >= 2 && b.lines.length <= 50,
    422,
    "A voucher has 2 to 50 lines",
  );
  const lines = b.lines.map((l, i) => readLine(g, project, b.day, l, i)),
    sum = (k) => lines.reduce((n, l) => n + l[k], 0),
    total = sum("debit_paise");
  check(
    total === sum("credit_paise") && Number.isSafeInteger(total),
    422,
    "Debit and credit of a journal are equal",
  );
  return {
    head: { ...head, total_paise: total },
    placed,
    lines,
  };
}
const linesOf = (s, id) =>
  s.all(
    `SELECT l.*,a.code account,a.name account_name FROM ${linesTable} l JOIN fin_accounts a ON a.id=l.account_id WHERE l.company_id=? AND l.voucher_id=? AND l.deleted_at IS NULL ORDER BY l.position`,
    s.c,
    id,
  );
function saveLines(s, id, lines) {
  for (const old of linesOf(s, id)) {
    const row = s.find(linesTable, old.id);
    s.save(linesTable, { deleted_at: row.updated_at }, row);
  }
  lines.forEach((l, i) =>
    s.save(linesTable, { ...l, voucher_id: id, position: i + 1 }),
  );
}
// The body that made a voucher, to check it again later.
const bodyOf = (s, v) => ({
  projectId: v.project_id,
  day: v.voucher_on,
  reason: v.reason,
  reasonWords: v.reason_words,
  corrects: v.corrects_id,
  narration: v.narration,
  reverseOn: v.reverse_on,
  placesLine: v.places_line_id,
  party: v.party_code,
  lines: linesOf(s, v.id).map((l) => ({
    account: l.account,
    debitPaise: l.debit_paise,
    creditPaise: l.credit_paise,
    wbs: l.wbs_code,
    costCode: l.cost_code,
    costCentre: l.cost_centre,
    department: l.department,
  })),
});
/** POST /fin/journals: a voucher in draft. Its paper is added before it is sent. */
export function createVoucher(deps, a, b, key) {
  const g = bookScope(deps, a, null, vouchersCreate),
    { s } = g;
  return atomic(deps.db, () => {
    const { head, lines } = read(g, b),
      filed = head.project_id ?? g.projects[0]?.code;
    check(filed, 403, "Project access denied");
    ensureSeries(deps.db, {
      companyId: s.c,
      series: "MV",
      format: "{PREFIX}/{YY}/{SEQ:4}",
      reset: "YEARLY",
      createPermission: vouchersCreate,
    });
    const number = issueNumber(deps.db, {
        companyId: s.c,
        series: "MV",
        projectId: filed,
        actor: a,
        requestKey: key,
        at: new Date(instant(deps)),
      }),
      id = s.save(table, { ...head, number, filed_under: filed });
    saveLines(s, id, lines);
    return readVoucher(deps, a, id);
  });
}
const placeOf = (v) => ({ projectId: v.project_id });
function voucherOf(deps, a, id, right = vouchersView) {
  const g = bookScope(deps, a, null, right),
    v = g.s.find(table, String(id));
  check(v, 404, "Voucher not found");
  check(can(a, right, placeOf(v)), 403, "Project access denied");
  return { g, s: g.s, v };
}
function mine(deps, a, id) {
  const x = voucherOf(deps, a, id, vouchersCreate);
  check(x.v.created_by === a.userId, 403, "Only the maker can change it");
  check(open.includes(x.v.state), 409, "The voucher is not open for a change");
  return x;
}
export function changeVoucher(deps, a, id, b) {
  const { g, s, v } = mine(deps, a, id);
  check(b?.version === v.version, 409, "Record changed");
  check(!v.places_line_id, 409, "Drop this voucher and make a new one");
  return atomic(deps.db, () => {
    const { head, lines } = read(g, {
      ...b,
      placesLine: null,
      // A voucher that the approvers know stays with its project.
      ...(v.state === "RETURNED" && { projectId: v.project_id }),
    });
    s.save(
      table,
      { ...head, filed_under: head.project_id ?? v.filed_under },
      v,
    );
    saveLines(s, v.id, lines);
    return readVoucher(deps, a, v.id);
  });
}
/** A draft that nobody needs. It keeps its number. */
export function dropVoucher(deps, a, id) {
  const { s, v } = mine(deps, a, id);
  check(v.state === "DRAFT", 409, "Withdraw it from the approval");
  s.save(table, { state: "WITHDRAWN" }, v);
  return readVoucher(deps, a, v.id);
}
const filesOf = (s, id) =>
  s.one(
    "SELECT count(*) n FROM core_files f JOIN core_file_meta m ON m.file_id=f.id AND m.company_id=f.company_id WHERE f.company_id=? AND m.entity_type=? AND m.entity_id=? AND f.deleted_at IS NULL",
    s.c,
    voucherEntity,
    id,
  ).n;
const attachFrom = (s) => optionValue(s, attachOption).fromPaise;
const needsPaper = (s, v) =>
  check(
    v.total_paise <= attachFrom(s) || filesOf(s, v.id),
    422,
    "Add the paper of the voucher: a photo or a PDF",
  );
const instanceOf = (s, v) =>
  s.one(
    "SELECT id,status FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    s.c,
    voucherType,
    v.id,
  );
export function submitVoucher(deps, a, id, key) {
  const { g, s, v } = mine(deps, a, id);
  needsPaper(s, v);
  return atomic(deps.db, () => {
    read(g, bodyOf(s, v), v.id);
    const row = instanceOf(s, v);
    s.save(table, { state: "SUBMITTED" }, v);
    if (row) workflow(deps).transition(a, row.id, "resubmit", {}, key);
    else
      workflow(deps).submit(
        a,
        {
          projectId: v.filed_under,
          docType: voucherType,
          docNo: v.number,
          docId: v.id,
          amount: v.total_paise,
        },
        key,
      );
    return readVoucher(deps, a, v.id);
  });
}
const numberOf = (s, id) =>
  id ? (s.find("fin_journals", id)?.number ?? null) : null;
function brief(s, v) {
  return {
    id: v.id,
    version: v.version,
    number: v.number,
    state: v.state,
    day: v.voucher_on,
    project: v.project_id,
    reason: v.reason,
    reasonWords: v.reason_words,
    narration: v.narration,
    totalPaise: v.total_paise,
    maker: s.find("iam_users", v.created_by)?.name ?? null,
    journal: v.journal_id && {
      id: v.journal_id,
      number: numberOf(s, v.journal_id),
    },
  };
}
const placedName = (s, v) => {
  const type = placedType(linesOf(s, v.id)[0].account);
  return partiesOf(s, type).get(v.party_code)?.name ?? v.party_code;
};
export function readVoucher(deps, a, id) {
  const { s, v } = voucherOf(deps, a, id),
    own = v.created_by === a.userId && can(a, vouchersCreate, placeOf(v)),
    back =
      v.journal_id &&
      s.one(
        "SELECT id,number,posting_date FROM fin_journals WHERE company_id=? AND reverses_id=?",
        s.c,
        v.journal_id,
      ),
    from = attachFrom(s);
  return {
    ...brief(s, v),
    filedUnder: v.filed_under,
    corrects: v.corrects_id && {
      id: v.corrects_id,
      number: numberOf(s, v.corrects_id),
    },
    reverseOn: v.reverse_on,
    reversedBy: back
      ? { id: back.id, number: back.number, day: back.posting_date }
      : null,
    files: filesOf(s, v.id),
    // A line that gets its party: the account stays as it is.
    party: v.places_line_id && {
      code: v.party_code,
      name: placedName(s, v),
    },
    needsPaper: v.total_paise > from,
    paperFromPaise: from,
    sent: !!instanceOf(s, v),
    lines: linesOf(s, v.id).map((l) => ({
      account: l.account,
      accountName: l.account_name,
      project: l.project_id,
      debitPaise: l.debit_paise,
      creditPaise: l.credit_paise,
      wbs: l.wbs_code,
      costCode: l.cost_code,
      costCentre: l.cost_centre,
      department: l.department,
    })),
    can: {
      edit: own && open.includes(v.state) && !v.places_line_id,
      submit: own && open.includes(v.state),
      drop: own && v.state === "DRAFT",
      copy: !v.places_line_id && can(a, vouchersCreate, placeOf(v)),
    },
  };
}
/** GET /fin/vouchers: the manual vouchers of a month, and how many and how much by
 * reason and by person. */
export function listVouchers(deps, a, q = {}) {
  const g = bookScope(deps, a, q.projectId, vouchersView),
    { s } = g,
    month = q.month || today(deps).slice(0, 7),
    mineOnly = seen(g, "v");
  check(
    typeof month === "string" && date(month + "-01"),
    422,
    "Choose the month",
  );
  const rows = s.all(
      `SELECT v.* FROM ${table} v WHERE v.company_id=? AND v.deleted_at IS NULL AND substr(v.voucher_on,1,7)=? AND ${mineOnly.sql} ORDER BY v.voucher_on DESC,v.number DESC`,
      s.c,
      month,
      ...mineOnly.values,
    ),
    list = rows.map((v) => brief(s, v)),
    groups = new Map();
  for (const v of list.filter((x) => x.state === "APPROVED")) {
    const key = v.reason + "|" + v.maker,
      x = groups.get(key) ?? {
        reason: v.reason,
        maker: v.maker,
        count: 0,
        paise: 0,
      };
    x.count++;
    x.paise += v.totalPaise;
    groups.set(key, x);
  }
  return {
    month,
    canCreate: can(a, vouchersCreate),
    rows: list,
    // Only what is in the books is counted.
    reasons: [...groups.values()].sort(
      (x, y) =>
        x.reason.localeCompare(y.reason) ||
        String(x.maker).localeCompare(String(y.maker)),
    ),
  };
}
/** What the form offers: the accounts that take a manual line, with what each one
 * asks, and the places of the projects of the person. */
export function voucherChoices(deps, a, q = {}) {
  const g = bookScope(deps, a, null, vouchersCreate),
    { s } = g,
    on = date(q.day) ? q.day : today(deps);
  return {
    company: g.company,
    paperFromPaise: attachFrom(s),
    projects: g.projects.map((p) => ({
      code: p.code,
      name: p.name,
      works: p.wbs.map((x) => ({ code: x.code, name: x.name })),
      costCentres: p.stores.map((x) => ({ code: x.code, name: x.name })),
    })),
    costCodes: costCodes(s).map(({ code, name }) => ({ code, name })),
    accounts: s
      .all(
        "SELECT code,name FROM fin_accounts WHERE company_id=? AND level='ACCOUNT' AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .map((x) => ({ ...x, ...demands(s, x.code, on) }))
      .filter((x) => x.active)
      .map(({ code, name, keeper, rules }) => ({
        code,
        name,
        keeper,
        asks: Object.fromEntries(
          ["PROJECT", ...Object.keys(fields)].map((k) => [k, rules[k] ?? null]),
        ),
      })),
  };
}
/** A line of a control account, and the parties that it can go to. */
export const voucherParties = (deps, a, id) =>
  placeChoices(bookScope(deps, a, null, vouchersCreate), id);
/** The lines of a voucher the other way round, for its correction. */
export function wrongVoucher(deps, a, q = {}) {
  const g = bookScope(deps, a, null, vouchersCreate),
    { s } = g,
    j = s.one(
      "SELECT * FROM fin_journals WHERE company_id=? AND number=?",
      s.c,
      text(q.number).toUpperCase(),
    );
  check(
    j &&
      salaryFree(a, j.module, j.project_id) &&
      // Who does not read the books sees the lines of manual vouchers only.
      (j.source_type === voucherType ||
        can(a, ledgerView, { projectId: j.project_id })) &&
      (j.project_id
        ? g.projects.some((p) => p.code === j.project_id)
        : g.company),
    404,
    "Voucher not found",
  );
  return {
    number: j.number,
    day: j.posting_date,
    project: j.project_id,
    narration: j.narration,
    lines: s
      .all(
        "SELECT l.*,a.code account FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE l.company_id=? AND l.journal_id=? ORDER BY l.line_no",
        s.c,
        j.id,
      )
      .map((l) => ({
        account: l.account,
        debitPaise: l.credit_paise,
        creditPaise: l.debit_paise,
        wbs: l.wbs_code,
        costCode: l.cost_code,
        department: l.department,
        keeper: controlAccounts[l.account] ?? null,
      })),
  };
}
function post(deps, s, v) {
  // The voucher is checked again, not its maker, who may have left since.
  const g = {
      deps,
      s,
      company: true,
      projects: projectRows(deps.db, s.c, () => true),
    },
    { lines, placed } = read(g, bodyOf(s, v), v.id);
  return writeJournal(s, {
    projectId: v.project_id,
    voucherType: "JV",
    kind: "MANUAL",
    postingDate: v.voucher_on,
    module: "fin",
    sourceType: voucherType,
    sourceId: v.id,
    sourceNo: v.number,
    sourceKey: voucherType + ":" + v.id,
    narration: v.narration,
    lines:
      placed?.lines ??
      lines.map((l) => ({
        accountId: l.account_id,
        debitPaise: l.debit_paise,
        creditPaise: l.credit_paise,
        project: l.project_id,
        wbs: l.wbs_code,
        costCode: l.cost_code,
        costCentre: l.cost_centre,
        department: l.department,
      })),
  });
}
const link = (v) =>
  vouchersPath +
  "?" +
  new URLSearchParams({ project: v.project_id ?? "all", id: v.id });
const context = (s, v) => ({
  cfo: cfoDecides(s, voucherType, v.total_paise, cfoOption, v.project_id),
});
export const voucherResolvers = (deps) => ({
  [voucherType]: {
    chain: voucherType,
    // Every step asks for the code of the person's own authenticator.
    stepUp: true,
    canView(a, id) {
      const v = store(deps, a).find(table, id);
      return !!v && enabled(deps, a) && can(a, vouchersView, placeOf(v));
    },
    submitContext(a, _projectId, id) {
      const s = store(deps, a);
      return context(s, s.find(table, id));
    },
    resubmitContext(a, d) {
      const s = store(deps, a);
      return context(s, s.find(table, d.doc_id));
    },
    resubmitAmount(a, d) {
      const s = store(deps, a),
        v = s.find(table, d.doc_id);
      needsPaper(s, v);
      return v.total_paise;
    },
    beforeAction(a, d, _task, action) {
      const v = store(deps, a).find(table, d.doc_id);
      check(
        action !== "approve" || v.created_by !== a.userId,
        403,
        "The maker cannot approve",
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        v = s.find(table, d.doc_id);
      return {
        voucher: [
          manualReasons[v.reason],
          v.voucher_on,
          v.narration,
          ...(v.places_line_id ? [v.party_code + " " + placedName(s, v)] : []),
          ...linesOf(s, v.id).map((l) =>
            [l.account, l.account_name, l.debit_paise, l.credit_paise].join(
              " ",
            ),
          ),
        ],
      };
    },
    card(d) {
      const s = store(deps, { companyId: d.company_id }),
        v = s.find(table, d.doc_id);
      return {
        vendor: manualReasons[v.reason],
        note: v.narration,
        link: link(v),
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        v = s.find(table, d.doc_id);
      if (v.state === d.status) return;
      if (d.status !== "APPROVED") {
        s.save(table, { state: d.status }, v);
        return;
      }
      check(v.total_paise === d.amount, 409, "The amount changed");
      const { id } = post(deps, s, v);
      s.save(table, { state: "APPROVED", journal_id: id }, v);
    },
  },
});
export const voucherFiles = (deps) => ({
  [voucherEntity](a, id) {
    const v = store(deps, a).find(table, id);
    if (!v) return null;
    const own =
      v.created_by === a.userId &&
      can(a, vouchersCreate, placeOf(v)) &&
      open.includes(v.state);
    return {
      projectId: v.filed_under,
      name: v.number,
      link: link(v),
      canView: enabled(deps, a) && can(a, vouchersView, placeOf(v)),
      canAttach: own,
      canRemove: own,
    };
  },
});
/** Takes back each accrual and provision on its day, once. A closed period stops
 * only its own voucher, and the next run tries it again. */
export function takeBack(deps, companyId) {
  const s = store(deps, { companyId, userId: "system" }),
    due = s.all(
      `SELECT v.* FROM ${table} v WHERE v.company_id=? AND v.state='APPROVED' AND v.reverse_on<=? AND v.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM fin_journals j WHERE j.reverses_id=v.journal_id) ORDER BY v.reverse_on,v.number`,
      companyId,
      today(deps),
    );
  let done = 0;
  for (const v of due)
    try {
      atomic(deps.db, () =>
        reverseJournal(s, v.journal_id, {
          reason: "Taken back on the day that the voucher names",
          postingDate: v.reverse_on,
        }),
      );
      done++;
    } catch (error) {
      if (error.status !== 409) throw error;
    }
  return done;
}
export function scheduledTakeBack(deps) {
  for (const { id } of deps.db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all())
    if (isEnabled(deps.db, booksFlag, deps.config.mode, id)) takeBack(deps, id);
}
