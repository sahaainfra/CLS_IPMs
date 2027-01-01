import {
  blockedWords,
  cashByHand,
  cashCreate,
  cashStates,
  cashView,
  exceptionType,
  paymentsFlag as flag,
  paymentsPath,
  receiptKinds,
  receiptWords,
  splitWords,
} from "../../../shared/payments.js";
import { formats } from "../../../shared/partners.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { caseOf, limitOn, limitsPage } from "./payLimits.js";
import { optionValue } from "./options.js";
import { payablesPath } from "../../../shared/payables.js";
// The limits of the Income-tax Act on cash. Every cash payment and receipt is
// checked at the moment of its entry against what the same person had in cash
// that day. Nothing here pays anybody and nothing enters the books: the voucher
// of the imprest or of the module does, and asks here first.
export const table = "fin_cash_entries";
const on = (deps, a) =>
    isEnabled(deps.db, flag, deps.config.mode, a.companyId),
  optionOf = { OUT: "fin.opt.cash_payment_limit", IN: "fin.opt.cash_receipt_limit" },
  words = (v, word, max, min = 1) => {
    const t = typeof v === "string" ? v.trim() : "";
    check(t.length >= min && t.length <= max, 422, word);
    return t;
  };
export const personKey = (name) =>
  name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const phoneKey = (v) => String(v ?? "").replace(/\D/g, "").slice(-10) || null;
export function cashProjects(deps, a, right = cashView) {
  check(a?.userId, 401, "Sign in required");
  check(on(deps, a), 404, "Page unavailable");
  const projects = store(deps, a)
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      a.companyId,
    )
    .filter((p) => can(a, right, { projectId: p.code }));
  check(projects.length, 403, "Cash payments access denied");
  return projects;
}
// The same person: by PAN, by phone, and by the name where nothing says that
// they are two people.
const samePerson = (e) => (r) =>
  (e.pan && r.pan === e.pan) ||
  (e.phone && r.phone === e.phone) ||
  (r.payee_key === e.payee_key &&
    !(e.pan && r.pan && e.pan !== r.pan) &&
    !(e.phone && r.phone && e.phone !== r.phone));
/** What the limit says of an entry. It writes nothing. */
export function assessCash(s, e) {
  const code = e.direction === "IN"
      ? "CASH_RECEIPT"
      : e.kind === "TRANSPORT"
        ? "CASH_TRANSPORT"
        : "CASH_PAYMENT",
    limit = limitOn(s, code, e.day),
    counted = s.all(
      `SELECT * FROM fin_cash_entries WHERE company_id=? AND direction=? AND (day=? OR (? IS NOT NULL AND event_ref=?)) AND state IN ('ALLOWED','EXCEPTION') AND deleted_at IS NULL AND id<>?`,
      s.c,
      e.direction,
      e.day,
      e.event_ref ?? null,
      e.event_ref ?? null,
      e.id ?? "",
    ),
    is = samePerson(e),
    others =
      e.direction === "IN"
        ? counted.filter(
            (r) => (e.event_ref && r.event_ref === e.event_ref) || (r.day === e.day && is(r)),
          )
        : counted.filter(is),
    day_paise = others.reduce((n, r) => n + r.amount_paise, e.amount_paise),
    stopped =
      optionValue(s, optionOf[e.direction]).on &&
      limit !== null &&
      (e.direction === "IN" ? day_paise >= limit : day_paise > limit),
    alone =
      limit !== null &&
      (e.direction === "IN" ? e.amount_paise >= limit : e.amount_paise > limit);
  return {
    limit_paise: limit,
    day_paise,
    state: stopped ? "BLOCKED" : "ALLOWED",
    split: +(stopped && !alone),
  };
}
const numberOf = (deps, a, project, key) => {
  ensureSeries(deps.db, {
    companyId: a.companyId,
    series: "CSH",
    format: "{PREFIX}/{YY}/{SEQ:4}",
    reset: "YEARLY",
    createPermission: cashCreate,
  });
  return issueNumber(deps.db, {
    companyId: a.companyId,
    series: "CSH",
    projectId: project,
    // The right was checked before; a storekeeper's cash purchase is numbered too.
    requestKey: key,
    at: new Date(instant(deps)),
  });
};
const stopWords = (e) =>
  e.direction === "IN" ? receiptWords : e.split ? splitWords : blockedWords;
const personName = (s, id) => s.find("iam_users", id)?.name ?? null;
function show(s, a, e) {
  const own = { projectId: e.project_id },
    may = can(a, cashCreate, own);
  return {
    id: e.id,
    number: e.number,
    version: e.version,
    direction: e.direction,
    kind: e.kind,
    project: e.project_id,
    day: e.day,
    payee: e.payee,
    // The PAN shows its last four places only.
    pan: e.pan ? "XXXXXX" + e.pan.slice(-4) : null,
    purpose: e.purpose,
    eventRef: e.event_ref,
    imprestNo: e.imprest_no,
    amountPaise: e.amount_paise,
    dayPaise: e.day_paise,
    limitPaise: e.limit_paise,
    state: e.state,
    split: !!e.split,
    words: ["BLOCKED", "ASKED", "EXCEPTION"].includes(e.state) ? stopWords(e) : null,
    case: e.case_code ? (caseOf(s, e.case_code)?.name ?? e.case_code) : null,
    reason: e.reason,
    sourceNo: e.source_no,
    by: personName(s, e.created_by),
    docType: exceptionType,
    can: {
      ask: may && e.state === "BLOCKED" && e.direction === "OUT",
      bank: may && e.state === "BLOCKED" && e.direction === "OUT" && !e.source_id,
      cancel: may && e.state === "ALLOWED" && e.created_by === a.userId && !e.source_id,
    },
  };
}
// A salary that was paid in cash shows to people with the right on salaries only.
const shown = (a, e) =>
  !e.source_type?.startsWith("PAY_") ||
  can(a, "pay.salary.view", { projectId: e.project_id });
const entryOf = (deps, a, id, right = cashView) => {
  cashProjects(deps, a, right);
  const s = store(deps, a),
    e = s.find(table, String(id));
  check(e, 404, "Cash entry not found");
  check(
    can(a, right, { projectId: e.project_id }) && shown(a, e),
    403,
    "Cash payments access denied",
  );
  return { s, e };
};
export function readCash(deps, a, id) {
  const { s, e } = entryOf(deps, a, id);
  return show(s, a, e);
}
/** A cash payment or receipt entered by hand. What is above the limit is kept
 * as Blocked, so that the tax audit sees it, and is no voucher. */
export function enterCash(deps, a, b, key) {
  const projects = cashProjects(deps, a, cashCreate),
    s = store(deps, a),
    direction = b?.direction === "IN" ? "IN" : "OUT",
    day = b?.day ?? today(deps);
  check(
    projects.some((p) => p.code === b?.projectId),
    b?.projectId && b.projectId !== "all" ? 403 : 422,
    b?.projectId && b.projectId !== "all"
      ? "Cash payments access denied"
      : "Choose one project",
  );
  check(
    direction === "IN"
      ? Object.hasOwn(receiptKinds, b.kind ?? "")
      : cashByHand.includes(b.kind),
    422,
    "Choose what the cash is for",
  );
  check(date(day) && day <= today(deps), 422, "Check the date");
  check(
    Number.isSafeInteger(b.amountPaise) && b.amountPaise > 0,
    422,
    "Enter the amount",
  );
  const payee = words(b.payee, "Enter the name of the person", 120),
    pan = b.pan ? String(b.pan).trim().toUpperCase() : null,
    phone = phoneKey(b.phone);
  check(!pan || formats.pan.test(pan), 422, "Check the PAN");
  check(!b.phone || phone?.length === 10, 422, "Check the phone number");
  const e = {
    project_id: b.projectId,
    direction,
    kind: b.kind,
    day,
    payee,
    payee_key: personKey(payee),
    pan,
    phone,
    purpose: words(b.purpose, "Say what the cash is for", 200, 3),
    event_ref: b.eventRef ? words(b.eventRef, "Check the event", 80) : null,
    imprest_no: b.imprestNo ? words(b.imprestNo, "Check the imprest number", 40) : null,
    amount_paise: b.amountPaise,
  };
  check(e.payee_key, 422, "Enter the name of the person");
  return atomic(deps.db, () => {
    const found = assessCash(s, e);
    check(
      found.limit_paise !== null || !optionValue(s, optionOf[direction]).on,
      409,
      "The limit on cash is not in the master. Accounts enters it first",
    );
    const id = s.save(table, {
      ...e,
      ...found,
      number: numberOf(deps, a, e.project_id, key),
    });
    return show(s, a, s.find(table, id));
  });
}
/** A module asks here before its own paper pays cash. Above the limit its step
 * is refused and the try is kept for the tax audit. An exception that the CFO
 * approved for the paper lets the same amount pass.
 * `entry`: projectId, kind, payee, pan, phone, purpose, amountPaise, day,
 * sourceType, sourceId, sourceNo. */
export function guardCash(deps, a, entry) {
  if (!on(deps, a)) return;
  const s = store(deps, a),
    payee = String(entry.payee ?? "").trim() || "—",
    row = {
      project_id: entry.projectId,
      direction: "OUT",
      kind: entry.kind,
      day: entry.day ?? today(deps),
      payee: payee.slice(0, 120),
      payee_key: personKey(payee) || "-",
      pan: entry.pan || null,
      phone: phoneKey(entry.phone),
      purpose: entry.purpose,
      amount_paise: entry.amountPaise,
      source_type: entry.sourceType,
      source_id: entry.sourceId,
      source_no: entry.sourceNo,
    },
    old = s.one(
      "SELECT * FROM fin_cash_entries WHERE company_id=? AND source_type=? AND source_id=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 1",
      s.c,
      row.source_type,
      row.source_id,
    );
  if (["ALLOWED", "EXCEPTION"].includes(old?.state) && old.amount_paise === row.amount_paise)
    return;
  const found = assessCash(s, { ...row, id: old?.id });
  // Without a limit in the master the paper goes on as before.
  if (found.limit_paise === null) return;
  const keep = () => {
    const now = old && s.find(table, old.id);
    s.save(
      table,
      {
        ...row,
        ...found,
        ...(!now && {
          number: numberOf(deps, a, row.project_id, row.source_id + ":cash"),
        }),
      },
      now ?? null,
    );
  };
  if (found.state === "ALLOWED") return void atomic(deps.db, keep);
  // The refusal undoes the step of the module, so the try is written after it.
  queueMicrotask(() => {
    try {
      atomic(deps.db, keep);
    } catch (x) {
      console.error("Cash entry not kept", row.source_no, x.message);
    }
  });
  check(false, 409, found.split ? splitWords : blockedWords);
}
export const exceptionOf = (s, id) =>
  s.one(
    "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    s.c,
    exceptionType,
    id,
  ) ?? null;
/** Asks the CFO for an exception that the rules allow. */
export function askException(deps, a, id, b, key) {
  const { s, e } = entryOf(deps, a, id, cashCreate);
  check(e.state === "BLOCKED" && e.direction === "OUT", 409, "Only a blocked payment asks for an exception");
  const c = caseOf(s, b?.caseCode);
  check(c?.state === "ACTIVE", 422, "Choose a case of the list");
  const reason = words(b.reason, "Give the reason in 10 letters or more", 500, 10);
  return atomic(deps.db, () => {
    s.save(table, { state: "ASKED", case_code: c.code, reason }, e);
    const flow = workflow(deps),
      row = exceptionOf(s, e.id);
    if (row && ["RETURNED", "WITHDRAWN"].includes(row.status) && row.submitted_by === a.userId)
      flow.transition(a, row.id, "resubmit", {}, key);
    else {
      check(!row, 409, "This exception was decided already");
      flow.submit(
        a,
        {
          projectId: e.project_id,
          docType: exceptionType,
          docNo: e.number,
          docId: e.id,
          amount: e.amount_paise,
        },
        key,
      );
    }
    return show(s, a, s.find(table, e.id));
  });
}
/** The head office pays it by bank instead: Accounts enters it as a bill
 * without an order, and the payment run pays it into the checked account. */
export function payByBank(deps, a, id) {
  const { s, e } = entryOf(deps, a, id, cashCreate);
  check(e.state === "BLOCKED" && e.direction === "OUT" && !e.source_id, 409, "Only a blocked payment goes to the head office");
  const person = s.role("ACC", e.project_id);
  check(person, 409, "Nobody has this role in the project: ACC");
  return atomic(deps.db, () => {
    s.save(table, { state: "BANK" }, e);
    s.assign(
      "fin-cash-bank:" + e.id,
      person.id,
      e.project_id,
      "fin",
      "Pay by bank in place of cash",
      e.payee + " · " + e.purpose,
      today(deps),
      payablesPath + "?" + new URLSearchParams({ project: e.project_id, id: "new" }),
      "fin.ap.create",
    );
    return show(s, a, s.find(table, e.id));
  });
}
export function cancelCash(deps, a, id) {
  const { s, e } = entryOf(deps, a, id, cashCreate);
  check(e.created_by === a.userId, 403, "Only the maker can do this");
  check(e.state === "ALLOWED" && !e.source_id, 409, "This entry cannot be cancelled");
  s.save(table, { state: "CANCELLED" }, e);
  return show(s, a, s.find(table, e.id));
}
const filters = {
  "": "1=1",
  blocked: "state IN ('BLOCKED','ASKED','BANK')",
  exceptions: "state='EXCEPTION'",
  // The report for the tax audit: blocks, splits and approved exceptions.
  report: "(state IN ('BLOCKED','ASKED','BANK','EXCEPTION') OR split=1)",
};
function rowsOf(deps, a, q) {
  const projects = cashProjects(deps, a),
    asked = q?.projectId && q.projectId !== "all" ? q.projectId : null,
    s = store(deps, a),
    filter = q?.filter ?? "",
    from = q?.from || "0000-01-01",
    to = q?.to || "9999-12-31";
  check(!asked || projects.some((p) => p.code === asked), 403, "Cash payments access denied");
  check(
    Object.hasOwn(filters, filter) &&
      (!q?.from || date(from)) &&
      (!q?.to || date(to)),
    422,
    "Invalid filter",
  );
  return {
    s,
    projects,
    rows: s.all(
      `SELECT * FROM fin_cash_entries WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND day BETWEEN ? AND ? AND ${filters[filter]} AND deleted_at IS NULL ORDER BY day DESC,number DESC`,
      s.c,
      JSON.stringify(asked ? [asked] : projects.map((p) => p.code)),
      from,
      to,
    ).filter((e) => shown(a, e)),
  };
}
export function listCash(deps, a, q = {}) {
  const { s, projects, rows } = rowsOf(deps, a, q),
    page = Number(q.page ?? 1),
    size = 50;
  check(Number.isSafeInteger(page) && page > 0, 422, "Invalid filter");
  return {
    projects,
    day: today(deps),
    total: rows.length,
    page,
    size,
    totals: {
      paise: rows.reduce((n, r) => n + r.amount_paise, 0),
      blocked: rows.filter((r) => r.state === "BLOCKED" && !r.split).length,
      splits: rows.filter((r) => r.split).length,
      exceptions: rows.filter((r) => r.state === "EXCEPTION").length,
    },
    rows: rows.slice((page - 1) * size, page * size).map((r) => show(s, a, r)),
    cases: limitsPage(s, today(deps)).cases.filter((c) => c.state === "ACTIVE"),
    limits: {
      paymentPaise: limitOn(s, "CASH_PAYMENT", today(deps)),
      receiptPaise: limitOn(s, "CASH_RECEIPT", today(deps)),
    },
    canCreate: projects.filter((p) => can(a, cashCreate, { projectId: p.code })).map((p) => p.code),
  };
}
/** A cell of a file that a spreadsheet never reads as a formula. */
export const csvCell = (v) => {
  const t = String(v ?? "");
  return (
    '"' + (/^[=+\-@\t\r]/.test(t) ? "'" + t : t).replaceAll('"', '""') + '"'
  );
};
const decimal = (paise) =>
  (paise < 0 ? "-" : "") +
  Math.floor(Math.abs(paise) / 100) +
  "." +
  String(Math.abs(paise) % 100).padStart(2, "0");
export { decimal };
/** The report cash-payments-over-limit, as a file for the tax audit. */
export function cashReport(deps, a, q = {}) {
  const { s, rows } = rowsOf(deps, a, { ...q, filter: "report" }),
    line = (list) => list.map(csvCell).join(",");
  return [
    line(["Number", "Date", "Project", "Person", "For", "Amount", "Same day", "Limit", "State", "Split", "Case", "Reason", "Entered by"]),
    ...rows.map((r) =>
      line([
        r.number,
        r.day,
        r.project_id,
        r.payee,
        r.purpose,
        decimal(r.amount_paise),
        decimal(r.day_paise),
        r.limit_paise === null ? "" : decimal(r.limit_paise),
        cashStates[r.state],
        r.split ? "Yes" : "No",
        r.case_code ? (caseOf(s, r.case_code)?.name ?? r.case_code) : "",
        r.reason,
        personName(s, r.created_by),
      ]),
    ),
  ].join("\r\n");
}
export const exceptionResolver = (deps) => ({
  chain: exceptionType,
  sendsWithdrawn: true,
  canView(a, id, projectId) {
    const e = store(deps, a).find(table, id);
    return on(deps, a) && e?.project_id === projectId && can(a, cashView, { projectId }) && shown(a, e);
  },
  details(d) {
    const e = store(deps, { companyId: d.company_id }).find(table, d.doc_id);
    return { cash: [e.payee, e.day, e.purpose, e.case_code, e.reason] };
  },
  card(d) {
    const e = store(deps, { companyId: d.company_id }).find(table, d.doc_id);
    return {
      vendor: e.payee,
      note: e.reason,
      link: paymentsPath + "?" + new URLSearchParams({ project: e.project_id, q: "cash", id: e.id }),
    };
  },
  onDecision(a, d) {
    const s = store(deps, a),
      e = s.find(table, d.doc_id);
    if (d.status === "SUBMITTED") {
      check(e.state === "ASKED", 409, "The entry changed");
      return;
    }
    s.save(
      table,
      d.status === "APPROVED"
        ? { state: "EXCEPTION" }
        : { state: "BLOCKED", case_code: d.status === "WITHDRAWN" ? null : e.case_code },
      e,
    );
  },
});
