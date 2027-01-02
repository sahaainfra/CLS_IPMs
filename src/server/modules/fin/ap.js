import { randomUUID } from "node:crypto";
import {
  apCreate,
  apAnswer,
  apHold,
  apView,
  billEntity,
  billFilters,
  billType,
  directType,
  grniOptionKey,
  itcWords,
  limitOptionKey,
  matchWords,
  payablesFlag as flag,
} from "../../../shared/payables.js";
import { financialYear } from "../../../shared/numbering.js";
import { invoiceKey } from "../../../shared/serviceBills.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { apart } from "../inv/noPo.js";
import { itemOf } from "../inv/grns.js";
import { share, valueOf } from "../inv/posting.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { orderLineOf, matchBill, receivedParts, billedOf } from "./apMatch.js";
import {
  creditOf,
  defaultSection,
  lineTax,
  ourRegistration,
  supplierFacts,
  tdsOf,
} from "./apTax.js";
import { readDirect } from "./directBills.js";
import { optionValue } from "./options.js";
import { ruleOn } from "./gst/rules.js";
// Supplier bills: entered on the day they come, matched with the order and the
// receipt, held in words when something differs, approved by Accounts and
// posted once. A person sees the bills of the own projects only.
export const table = "fin_ap_bills",
  linesTable = "fin_ap_bill_lines";
const denied = "Supplier bills access denied";
export function apProjects(deps, a, right = apView) {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, a.companyId),
    404,
    "Page unavailable",
  );
  const projects = store(deps, a)
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      a.companyId,
    )
    .filter((p) => can(a, right, { projectId: p.code }));
  check(projects.length, 403, denied);
  return projects;
}
export function apScope(deps, a, projectId, right = apView) {
  const projects = apProjects(deps, a, right);
  check(
    valid(projectId) && projectId !== "all",
    422,
    "Choose one project",
  );
  check(
    projects.some((p) => p.code === projectId),
    403,
    denied,
  );
  return { deps, actor: a, s: store(deps, a), projectId };
}
function chosen(deps, a, q, right) {
  const projects = apProjects(deps, a, right),
    asked = q?.projectId && q.projectId !== "all" ? q.projectId : null;
  check(!asked || projects.some((p) => p.code === asked), 403, denied);
  return {
    s: store(deps, a),
    projects,
    codes: asked ? [asked] : projects.map((p) => p.code),
  };
}
export const typeOf = (b) => (b.kind === "DIRECT" ? directType : billType);
export const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM fin_ap_bill_lines WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
export const noteOf = (s, id) =>
  s.one(
    "SELECT * FROM fin_ap_debit_notes WHERE company_id=? AND bill_id=? AND state<>'CANCELLED' AND deleted_at IS NULL",
    s.c,
    id,
  ) ?? null;
export const instanceOf = (s, b) =>
  s.one(
    "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    s.c,
    typeOf(b),
    b.id,
  ) ?? null;
export const hasFile = (s, id) =>
  !!s.one(
    "SELECT 1 FROM core_files f JOIN core_file_meta m ON m.file_id=f.id AND m.company_id=f.company_id WHERE f.company_id=? AND m.entity_type=? AND m.entity_id=? AND f.deleted_at IS NULL LIMIT 1",
    s.c,
    billEntity,
    id,
  );
/** One bill, with a right in its project. The people who answer a question
 * open it too, without its money. */
export function billOf(deps, a, id, right = null) {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, a.companyId),
    404,
    "Page unavailable",
  );
  check(
    [apView, apAnswer].some((r) => can(a, r)),
    403,
    denied,
  );
  const s = store(deps, a),
    b = s.find(table, String(id));
  check(b, 404, "Bill not found");
  const at = { projectId: b.project_id };
  check(
    right
      ? can(a, right, at)
      : can(a, apView, at) || can(a, apAnswer, at),
    403,
    denied,
  );
  return { g: { deps, actor: a, s, projectId: b.project_id }, s, b };
}
// ---------- what the bill says of itself ----------
/** The match, the holds, the credit and the TDS of a bill, read now. */
export function stand(s, b, lines = linesOf(s, b.id)) {
  const match = matchBill(s, b, lines),
    note = noteOf(s, b.id),
    noted = new Map(
      note ? JSON.parse(note.lines_json).map((x) => [x.lineId, x]) : [],
    ),
    claims = new Map(
      match.map((m) => [
        m.lineId,
        m.overPaise && noted.get(m.lineId)?.taxablePaise === m.overPaise
          ? m.overPaise
          : 0,
      ]),
    ),
    holds = [],
    facts = supplierFacts(s, b.partner_code, b.invoice_date),
    gstin = facts?.gstins.find((g) => g.gstin === b.partner_gstin),
    taxed = b.cgst_paise + b.sgst_paise + b.igst_paise > 0;
  for (const m of match) {
    const over = claims.get(m.lineId);
    for (const w of m.words)
      if (matchWords[w.key].hold && !(over && matchWords[w.key].claim))
        holds.push({ ...w, lineId: m.lineId });
  }
  if (!hasFile(s, b.id)) holds.push({ key: "FILE" });
  if (taxed && gstin && !["ACTIVE", "COMPOSITION"].includes(gstin.status))
    holds.push({ key: "GSTIN_STOPPED" });
  if (taxed && gstin?.status === "COMPOSITION")
    holds.push({ key: "COMPOSITION" });
  if (taxed && !b.our_gstin) holds.push({ key: "NO_REGISTRATION" });
  const claimPaise = [...claims.values()].reduce((n, x) => n + x, 0),
    orderId = match.find((m) => m.orderId)?.orderId ?? null,
    tds = tdsOf(s, {
      projectId: b.project_id,
      partnerCode: b.partner_code,
      code: b.tds_code,
      day: b.invoice_date,
      amountPaise: b.taxable_paise - claimPaise,
      orderId,
    });
  if (tds.missing) holds.push({ key: "TDS_RATE" });
  if (b.hold_reason) holds.push({ key: "HAND", reason: b.hold_reason });
  return { match, note, claims, holds, tds, orderId, gstin, facts };
}
// An approved bill keeps what it was approved with.
export const standOf = (s, b, lines) =>
  b.state === "APPROVED"
    ? {
        ...JSON.parse(b.match_json),
        note: noteOf(s, b.id),
        claims: new Map(lines.map((l) => [l.id, l.claim_paise])),
        holds: [],
        tds: JSON.parse(b.tds_json),
      }
    : stand(s, b, lines);
export function stateOf(b, x) {
  if (b.state === "SUBMITTED") return x.holds.length ? "HELD" : "MATCHED";
  if (b.state === "DRAFT") return x.holds.length ? "HELD" : "DRAFT";
  return b.state;
}
// What became of an approved bill: in a proposal, or paid in full.
function payState(s, b, x) {
  const state = stateOf(b, x);
  if (state !== "APPROVED") return state;
  const r = s.one(
    "SELECT coalesce(sum(state='OPEN'),0) open,coalesce(sum(CASE state WHEN 'PAID' THEN settled_paise END),0) paid FROM fin_pay_lines WHERE company_id=? AND source=? AND source_id=? AND deleted_at IS NULL",
    s.c,
    billType,
    b.id,
  );
  return r.open ? "PROPOSED" : r.paid >= netOf(b, x) ? "PAID" : state;
}
// The same amount on the same day with another number: shown, never refused.
const twinOf = (s, b) =>
  s.one(
    "SELECT invoice_no FROM fin_ap_bills WHERE company_id=? AND partner_code=? AND invoice_date=? AND total_paise=? AND id<>? AND invoice_key<>? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL LIMIT 1",
    s.c,
    b.partner_code,
    b.invoice_date,
    b.total_paise,
    b.id ?? "",
    b.invoice_key,
  )?.invoice_no ?? null;
export const netOf = (b, x) =>
  b.total_paise - x.tds.tdsPaise - (x.note?.total_paise ?? 0);
const msmeOf = (facts) => facts?.msme?.category ?? null;
// The money leaves the answer for the people who only answer a question.
export function hideMoney(value) {
  if (Array.isArray(value)) return value.map(hideMoney);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      // The difference of a rate is money too.
      .filter(
        ([k]) => !/paise$/i.test(k) && !(k === "by" && value.key === "RATE"),
      )
      .map(([k, v]) => [k, hideMoney(v)]),
  );
}
const worst = (x) =>
  x.match.flatMap((m) => m.words).find((w) => matchWords[w.key].hold) ??
  x.match[0]?.words[0] ?? { key: "MATCHED" };
export function summary(s, b, x, lines) {
  const day = today(s.deps),
    facts = x.facts ?? supplierFacts(s, b.partner_code, b.invoice_date);
  return {
    id: b.id,
    number: b.number,
    kind: b.kind,
    project: b.project_id,
    supplier: b.partner_name,
    invoiceNo: b.invoice_no,
    invoiceDate: b.invoice_date,
    taxablePaise: b.taxable_paise,
    gstPaise: b.cgst_paise + b.sgst_paise + b.igst_paise,
    tdsPaise: x.tds.tdsPaise,
    totalPaise: b.total_paise,
    netPaise: netOf(b, x),
    dueOn: b.due_on,
    lateDays: b.due_on && b.due_on < day ? apart(b.due_on, day) : 0,
    msme: msmeOf(facts),
    state: payState(s, b, x),
    word: worst(x),
    holds: x.holds.map(({ key, by, reason }) => ({ key, by, reason })),
    twin: twinOf(s, b),
    item: lines[0]?.description ?? "",
    orderNo: x.match.find((m) => m.orderNo)?.orderNo ?? null,
  };
}
// ---------- entering a bill ----------
const words = (v, word, max, min = 0) => {
  const t = typeof v === "string" ? v.trim() : v == null ? "" : null;
  check(t !== null && t.length >= min && t.length <= max, 422, word);
  return t;
};
const amount = (v, word, min = 0) => {
  check(Number.isSafeInteger(v) && v >= min, 422, word);
  return v;
};
export const supplierOf = (s, code) =>
  s.one(
    "SELECT code,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND code=? AND deleted_at IS NULL ORDER BY project_id LIMIT 1",
    s.c,
    String(code ?? ""),
  );
const sameSupplier = (x, code) =>
  check(
    x.vendor_code === code,
    422,
    "The order is with another supplier",
  );
// One line of the paper, on what we ordered and received.
function readLine(g, kind, code, l) {
  const { s, projectId } = g,
    base = {
      quantity_milli: amount(l?.quantityMilli, "Enter the quantity", 1),
      rate_paise: amount(l.ratePaise, "Enter the rate"),
      gst_code: l.gstCode ? words(l.gstCode, "Choose the GST code", 20) : null,
      hsn: words(l.hsn, "Check the HSN", 12) || null,
      itc_blocked: +(l.itcBlocked === true),
      itc_reason: words(l.itcReason, "The reason is too long", 200) || null,
    };
  check(
    !base.itc_blocked || base.itc_reason,
    422,
    "Say why the credit is blocked",
  );
  const mine = (row) =>
    check(row?.project_id === projectId, 422, "Choose a paper of this project");
  if (kind === "GOODS") {
    const line = l.grnLineId && s.find("inv_grn_lines", String(l.grnLineId));
    if (l.grnLineId) {
      mine(line);
      const { grn, parts } = receivedParts(s, line),
        vendor = grn.vendor_id && s.find("mdm_catalog", grn.vendor_id),
        asked = l.orderLineId
          ? parts.find((p) => p.order?.id === l.orderLineId)
          : grn.kind === "AWAITED"
            ? null
            : parts[0];
      check(!l.orderLineId || asked, 422, "The receipt is on another order");
      check(
        !vendor || vendor.code === code,
        422,
        "The receipt is of another supplier",
      );
      return {
        ...base,
        grn_line_id: line.id,
        order_line_id: asked?.order?.id ?? null,
        description: itemOf(s, line.item_id).name,
        unit: parts[0]?.unit ?? line.unit,
        wbs_code: line.wbs_code,
        cost_code: line.cost_code,
        budget_line_id: line.budget_line_id,
      };
    }
    const x = orderLineOf(s, l.orderLineId);
    if (x) {
      mine(x);
      sameSupplier(x, code);
    }
    return {
      ...base,
      order_line_id: x?.id ?? null,
      description: x
        ? (itemOf(s, x.item_id)?.name ?? x.description)
        : words(l.description, "Say what was billed", 200, 3),
      unit: x?.unit ?? words(l.unit, "Enter the unit", 20, 1),
      wbs_code: x?.wbs_code ?? null,
      cost_code: x?.cost_code ?? null,
      budget_line_id: x?.budget_line_id ?? null,
    };
  }
  const x = orderLineOf(s, l.orderLineId);
  if (x) {
    mine(x);
    sameSupplier(x, code);
    check(x.type === kind, 422, "Choose an order of this kind");
  }
  if (kind === "SERVICE")
    return {
      ...base,
      order_line_id: x?.id ?? null,
      description: x?.description
        ? words(l.description, "Say what was billed", 200) || x.description
        : words(l.description, "Say what was billed", 200, 3),
      unit: x?.unit ?? words(l.unit, "Enter the unit", 20, 1),
      wbs_code: x?.wbs_code ?? null,
      cost_code: x?.cost_code ?? null,
      budget_line_id: x?.budget_line_id ?? null,
    };
  const ag = l.agreementId && s.find("plant_actions", String(l.agreementId));
  if (l.agreementId) {
    mine(ag);
    check(ag.kind === "hire-agreements", 422, "Choose a hire agreement");
    // Machinery writes the name of the owner, not the code of the partner.
    const own = supplierOf(s, code).name;
    check(
      [own.toLowerCase(), code.toLowerCase()].includes(
        ag.note.trim().toLowerCase(),
      ),
      422,
      "The agreement is with another supplier",
    );
  }
  const machine =
    s.find("plant_machines", String(l.machineId ?? ag?.machine_id ?? "")) ??
    null;
  check(machine || !(x || ag), 422, "Choose the machine");
  if (machine) mine(machine);
  check(!ag || machine.id === ag.machine_id, 422, "Choose the machine");
  check(
    typeof l.month === "string" && date(l.month + "-01"),
    422,
    "Choose the month of the hire",
  );
  const basis =
      x?.hire_unit ?? (ag ? s.find("plant_hire_terms", ag.id)?.basis : null),
    unit = { HOUR: "hour", DAY: "day", MONTH: "month" }[basis];
  return {
    ...base,
    order_line_id: x?.id ?? null,
    agreement_id: ag?.id ?? null,
    machine_id: machine?.id ?? null,
    month: l.month,
    description: machine
      ? machine.name + " " + machine.site_tag
      : words(l.description, "Say what was billed", 200, 3),
    unit: unit ?? x?.unit ?? "day",
    wbs_code: x?.wbs_code ?? (words(l.wbsCode, "Choose the work", 60) || null),
    cost_code: x?.cost_code ?? "PLT-HIRE",
    budget_line_id: x?.budget_line_id ?? null,
  };
}
const adds = (list, key) => list.reduce((n, r) => n + r[key], 0);
// The day the money is due, by the payment term of the order.
function dueOf(s, lines, invoiceDate) {
  const orderLine = lines.find((l) => l.order_line_id || l.grn_line_id);
  if (!orderLine) return { due_on: null, due_word: null };
  const order = orderLineOf(s, orderLine.order_line_id),
    grns = lines
      .filter((l) => l.grn_line_id)
      .map(
        (l) =>
          s.find("inv_grns", s.find("inv_grn_lines", l.grn_line_id).grn_id),
      ),
    // A receipt whose order came later takes the term of that order.
    linked =
      order ??
      (orderLine.grn_line_id &&
        receivedParts(s, s.find("inv_grn_lines", orderLine.grn_line_id))
          .parts[0]?.order),
    term =
      linked?.payment_term_id &&
      s.find("mdm_payment_terms", linked.payment_term_id);
  if (!term || term.days == null) return { due_on: null, due_word: null };
  const from =
    term.from_event === "GOODS_RECEIVED" && grns.length
      ? grns.map((g) => g.received_on).sort().at(-1)
      : invoiceDate;
  return { due_on: offset(from, term.days), due_word: term.name };
}
function readBill(g, b, old) {
  const { s, projectId, deps } = g,
    kind = old?.kind ?? b?.kind;
  check(
    ["GOODS", "HIRE", "SERVICE", "DIRECT"].includes(kind),
    422,
    "Choose the kind of bill",
  );
  const partner = supplierOf(s, b.supplier);
  check(partner, 422, "Choose a supplier of the partner master");
  const invoice_no = words(b.invoiceNo, "Enter the invoice number", 40, 1),
    invoice_key = invoiceKey(invoice_no),
    invoice_date = b.invoiceDate,
    day = today(deps);
  check(invoice_key, 422, "Enter the invoice number");
  check(
    date(invoice_date) && invoice_date <= day,
    422,
    "Check the date of the invoice",
  );
  const received_on = b.receivedOn ?? day;
  check(
    date(received_on) && received_on <= day && received_on >= invoice_date,
    422,
    "Check the day the bill came",
  );
  check(
    Array.isArray(b.lines) && b.lines.length && b.lines.length <= 100,
    422,
    "Add the lines of the bill",
  );
  const facts = supplierFacts(s, partner.code, invoice_date),
    direct = kind === "DIRECT" ? readDirect(g, b) : null,
    ours = ourRegistration(s, projectId, invoice_date),
    registered = facts.gstins,
    gstin = b.gstin
      ? registered.find((r) => r.gstin === b.gstin)
      : (registered.find((r) => r.stateCode === ours?.gstin.slice(0, 2)) ??
        registered[0]);
  check(!b.gstin || gstin, 422, "Choose a GSTIN of this supplier");
  // Without a registration of the supplier the tax is ours to pay.
  const interstate = +(
      !!gstin && !!ours && gstin.stateCode !== ours.gstin.slice(0, 2)
    ),
    lines = (direct?.lines ?? b.lines.map((l) => readLine(g, kind, partner.code, l))).map(
      (l, i) => {
        const taxable_paise = valueOf(l.quantity_milli, l.rate_paise);
        check(taxable_paise > 0, 422, "Enter the rate");
        const tax = lineTax(s, {
          projectId,
          day: invoice_date,
          code: l.gst_code,
          taxablePaise: taxable_paise,
          interstate,
        });
        return { ...l, position: i + 1, taxable_paise, tax };
      },
    ),
    taxes = lines.some((l) => l.tax.total > l.taxable_paise),
    // A head under reverse charge starts with it. A supplier that charges the GST on
    // the invoice, as a transporter may, is entered so by the person.
    advised = !!direct && (ruleOn(s, "RCM_HEADS", invoice_date) ?? []).includes(direct.head),
    reverse = taxes && ((b.reverseCharge ?? advised) === true || !gstin);
  const rows = lines.map(({ tax, ...l }) => ({
      ...l,
      cgst_paise: reverse ? 0 : tax.cgst,
      sgst_paise: reverse ? 0 : tax.sgst,
      igst_paise: reverse ? 0 : tax.igst,
      reverse_paise: reverse ? tax.total - l.taxable_paise : 0,
    })),
    sums = Object.fromEntries(
      ["taxable_paise", "cgst_paise", "sgst_paise", "igst_paise", "reverse_paise"].map(
        (k) => [k, adds(rows, k)],
      ),
    ),
    worked =
      sums.taxable_paise + sums.cgst_paise + sums.sgst_paise + sums.igst_paise,
    total_paise = amount(b.totalPaise, "Enter the total of the invoice", 1),
    rounding_paise = total_paise - worked;
  // A supplier rounds the total to the rupee, not more.
  if (Math.abs(rounding_paise) >= 100)
    throw Object.assign(
      Error("The total of the invoice differs from its lines and its GST"),
      { status: 422, fieldErrors: { totalPaise: String(worked) } },
    );
  return {
    head: {
      kind,
      partner_code: partner.code,
      partner_name: partner.name,
      partner_gstin: gstin?.gstin ?? null,
      our_gstin: ours?.gstin ?? null,
      interstate,
      invoice_no,
      invoice_key,
      invoice_date,
      received_on,
      financial_year: financialYear(invoice_date + "T06:30:00Z"),
      ...dueOf(s, rows, invoice_date),
      ...(b.dueOn && {
        due_on: (check(date(b.dueOn), 422, "Check the due date"), b.dueOn),
        due_word: null,
      }),
      place: direct?.place ?? "PROJECT",
      department: direct?.department ?? null,
      expense_head: direct?.head ?? null,
      note: words(b.note, "The note is too long", 500) || null,
      reverse_charge: +reverse,
      ...sums,
      rounding_paise,
      total_paise,
      tds_code:
        b.tdsCode === undefined
          ? (direct?.section ?? defaultSection(s, kind, facts)) || null
          : sectionOf(s, b.tdsCode),
    },
    lines: rows,
  };
}
function sectionOf(s, code) {
  if (!code) return null;
  check(
    s.one(
      "SELECT 1 FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND code=? AND deleted_at IS NULL",
      s.c,
      String(code),
    ),
    422,
    "Choose an active TDS section",
  );
  return code;
}
// The same invoice once: here and among the service bills of Machinery.
function refuseTwice(s, head, id) {
  const same = s.one(
    "SELECT number FROM fin_ap_bills WHERE company_id=? AND partner_code=? AND financial_year=? AND invoice_key=? AND id<>? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
    s.c,
    head.partner_code,
    head.financial_year,
    head.invoice_key,
    id,
  );
  check(!same, 409, "This invoice is entered already: " + same?.number);
  const other = s.one(
    `SELECT b.number FROM plant_service_bills b LEFT JOIN wf_instances w ON w.company_id=b.company_id AND w.doc_type='PLANT_SERVICE_BILL' AND w.doc_id=b.id AND w.deleted_at IS NULL
     WHERE b.company_id=? AND b.invoice_key=? AND b.financial_year=? AND lower(trim(b.firm_name)) IN (lower(?),lower(?)) AND coalesce(w.status,'') NOT IN ('REJECTED','WITHDRAWN') AND b.deleted_at IS NULL`,
    s.c,
    head.invoice_key,
    head.financial_year,
    head.partner_name,
    head.partner_code,
  );
  check(!other, 409, "This invoice is entered already: " + other?.number);
  // The bill of a hirer of shuttering is checked there (ERP-390).
  const hire = s
    .all(
      "SELECT h.reference,h.bill_no,h.bill_on FROM shut_hire_bills h JOIN mdm_catalog p ON p.id=h.vendor_id WHERE h.company_id=? AND p.code=? AND h.deleted_at IS NULL",
      s.c,
      head.partner_code,
    )
    .find(
      (h) =>
        invoiceKey(h.bill_no) === head.invoice_key &&
        financialYear(h.bill_on + "T06:30:00Z") === head.financial_year,
    );
  check(!hire, 409, "This invoice is entered already: " + hire?.reference);
}
function saveLines(g, id, rows) {
  const { s, projectId } = g,
    old = linesOf(s, id),
    kept = new Map(old.map((l) => [l.position, l]));
  // The old rows leave their places before the new ones take them.
  for (const l of old)
    if (l.position > rows.length)
      s.save(linesTable, { deleted_at: instant(g.deps) }, l);
  for (const r of rows) {
    const before = kept.get(r.position),
      fields = {
        order_line_id: null,
        grn_line_id: null,
        agreement_id: null,
        machine_id: null,
        month: null,
        ...r,
        // Another service or quantity is confirmed again.
        ...(before &&
          (before.order_line_id !== (r.order_line_id ?? null) ||
            before.quantity_milli !== r.quantity_milli) && {
            done_milli: null,
            done_by: null,
            done_on: null,
            done_note: null,
          }),
      };
    s.save(
      linesTable,
      before ? fields : { ...fields, bill_id: id, project_id: projectId },
      before ?? null,
    );
  }
}
// The estimate of the TDS and the match stand on the bill, so that the list
// reads them. The approval works both out again.
export function keepMatch(g, id) {
  const { s } = g,
    b = s.find(table, id),
    x = stand(s, b);
  s.save(
    table,
    {
      match_json: JSON.stringify({ match: x.match, orderId: x.orderId }),
      matched_at: instant(g.deps),
      tds_json: JSON.stringify(x.tds),
      tds_base_paise: x.tds.basePaise,
      tds_paise: x.tds.tdsPaise,
    },
    b,
  );
  return x;
}
const numberOf = (g, series, key) => {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series,
    format: "{PREFIX}/{YY}/{SEQ:4}",
    reset: "YEARLY",
    createPermission: apCreate,
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    series,
    projectId: g.projectId,
    actor: g.actor,
    requestKey: key,
    at: new Date(instant(g.deps)),
  });
};
export const nextNumber = numberOf;
export function createBill(deps, a, b, key) {
  const g = apScope(deps, a, b?.projectId, apCreate),
    { s } = g;
  return atomic(deps.db, () => {
    const id = randomUUID(),
      { head, lines } = readBill(g, b, null);
    refuseTwice(s, head, id);
    const number = numberOf(g, "APB", key);
    s.save(table, { ...head, number, project_id: g.projectId }, null, id);
    saveLines(g, id, lines);
    keepMatch(g, id);
    return readBillPage(deps, a, id);
  });
}
const mineToChange = (a, b) => {
  check(b.created_by === a.userId, 403, "Only the maker can change the bill");
  check(
    ["DRAFT", "RETURNED"].includes(b.state),
    409,
    "The bill is with the approvers",
  );
};
export function changeBill(deps, a, id, body) {
  const { g, s, b } = billOf(deps, a, id, apCreate);
  mineToChange(a, b);
  check(body?.version === b.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const { head, lines } = readBill(g, body, b);
    refuseTwice(s, head, b.id);
    s.save(table, head, b);
    saveLines(g, b.id, lines);
    const note = noteOf(s, b.id);
    // A debit note of other figures is made again.
    if (note) s.save("fin_ap_debit_notes", { state: "CANCELLED" }, note);
    keepMatch(g, b.id);
    return readBillPage(deps, a, b.id);
  });
}
export const needsFile = (s, b) =>
  check(hasFile(s, b.id), 409, "Add the photo or PDF of the bill");
export function submitBill(deps, a, id, key) {
  const { g, s, b } = billOf(deps, a, id, apCreate);
  mineToChange(a, b);
  needsFile(s, b);
  return atomic(deps.db, () => {
    keepMatch(g, b.id);
    const flow = workflow(deps),
      row = instanceOf(s, b);
    s.save(table, { state: "SUBMITTED" }, s.find(table, b.id));
    if (row) flow.transition(a, row.id, "resubmit", {}, key);
    else
      flow.submit(
        a,
        {
          projectId: b.project_id,
          docType: typeOf(b),
          docNo: b.number,
          docId: b.id,
          amount: b.total_paise,
        },
        key,
      );
    tellAwaited(g, b.id);
    return readBillPage(deps, a, b.id);
  });
}
// Accounts hears once that a bill waits for the order of its material. The
// daily reminder goes to the person whose step the order waits with (Stores).
const awaitedTask = (id) => "fin-ap-po:" + id;
function tellAwaited(g, id) {
  const { s } = g,
    b = s.find(table, id),
    held = matchBill(s, b, linesOf(s, id)).some((m) =>
      m.words.some((w) => w.key === "PO_NOT_READY"),
    );
  if (held)
    s.assign(
      awaitedTask(id),
      b.created_by,
      b.project_id,
      "fin",
      "Bill held: PO not ready",
      b.partner_name + " · " + b.invoice_no,
      today(g.deps),
      billLink(b),
      apView,
    );
  else s.finish(awaitedTask(id));
}
export const billLink = (b) =>
  "/finance/payables?" +
  new URLSearchParams({ project: b.project_id, id: b.id });
/** Matches a bill again. A held bill is matched by itself when its order, its
 * receipt or its log changes; this keeps the answer on the bill. */
export function matchAgain(deps, a, id) {
  const { g, s, b } = billOf(deps, a, id, apCreate);
  if (b.state === "APPROVED" || ["REJECTED", "WITHDRAWN"].includes(b.state))
    return readBillPage(deps, a, b.id);
  return atomic(deps.db, () => {
    keepMatch(g, b.id);
    if (b.state === "SUBMITTED") tellAwaited(g, b.id);
    return readBillPage(deps, a, b.id);
  });
}
/** The bills of a receipt are matched again, in the transaction of its order. */
export function rematchReceipt(deps, actor, grnId) {
  const s = store(deps, actor);
  for (const { id, project_id } of s.all(
    `SELECT DISTINCT b.id,b.project_id FROM fin_ap_bills b JOIN fin_ap_bill_lines l ON l.bill_id=b.id AND l.deleted_at IS NULL JOIN inv_grn_lines r ON r.id=l.grn_line_id
     WHERE b.company_id=? AND r.grn_id=? AND b.state IN ('DRAFT','SUBMITTED','RETURNED') AND b.deleted_at IS NULL`,
    s.c,
    grnId,
  )) {
    const g = { deps, actor, s, projectId: project_id };
    keepMatch(g, id);
    if (s.find(table, id).state === "SUBMITTED") tellAwaited(g, id);
  }
}
// ---------- hold, ask, confirm ----------
const reasonOf = (v) => words(v, "Give the reason in 10 letters or more", 500, 10);
export function holdBill(deps, a, id, body) {
  const { s, b } = billOf(deps, a, id, apHold);
  check(b.state === "SUBMITTED", 409, "The bill is not waiting");
  check(!b.hold_reason, 409, "The bill is held already");
  s.save(
    table,
    {
      hold_reason: reasonOf(body?.reason),
      held_by: a.userId,
      held_on: today(deps),
    },
    b,
  );
  return readBillPage(deps, a, b.id);
}
export function releaseBill(deps, a, id) {
  const { s, b } = billOf(deps, a, id, apHold);
  check(b.hold_reason, 409, "The bill is not held by hand");
  s.save(table, { hold_reason: null, held_by: null, held_on: null }, b);
  return readBillPage(deps, a, b.id);
}
const questionOf = (b, l, w) =>
  "Bill " +
  b.invoice_no +
  " of " +
  b.partner_name +
  ", " +
  l.description +
  ": " +
  matchWords[w.key].label +
  (w.by && ["HOURS", "DAYS", "MONTHS", "VOLUME", "QUANTITY"].includes(w.key)
    ? " by " + w.by / 1000
    : "");
/** Asks the person who knows: the Procurement Manager for a rate, the
 * Storekeeper for a quantity, Procurement for the hours of a hired machine. */
export function askBill(deps, a, id, body, key) {
  const { s, b } = billOf(deps, a, id, apHold);
  check(b.state === "SUBMITTED", 409, "The bill is not waiting");
  const lines = linesOf(s, b.id),
    x = stand(s, b, lines),
    m = body?.lineId
      ? x.match.find((r) => r.lineId === body.lineId)
      : x.match.find((r) => r.words.some((w) => matchWords[w.key].ask)),
    w = m?.words.find((r) => matchWords[r.key].ask);
  check(w, 409, "Nothing differs on this bill");
  const role = matchWords[w.key].ask,
    person = s.role(role, b.project_id, a.userId);
  check(person, 409, "Nobody has this role in the project: " + role);
  const flow = workflow(deps),
    row = instanceOf(s, b),
    { taskId } = flow.describe(a, row.id);
  flow.interact(
    a,
    taskId,
    "query",
    {
      recipient: person.id,
      question:
        words(body?.question, "The question is too long", 500) ||
        questionOf(
          b,
          lines.find((l) => l.id === m.lineId),
          w,
        ),
    },
    key,
  );
  return readBillPage(deps, a, b.id);
}
// The service entry: the Project Manager says how much of a service is done.
export function confirmService(deps, a, id, body) {
  const { g, s, b } = billOf(deps, a, id);
  check(b.kind === "SERVICE", 409, "Only a service is confirmed");
  check(
    a.roles.some(
      (r) => r.code === "PM" && [null, b.project_id].includes(r.projectId),
    ),
    403,
    "Only the Project Manager can confirm the service",
  );
  check(b.created_by !== a.userId, 403, "The maker cannot confirm the service");
  check(
    ["DRAFT", "SUBMITTED", "RETURNED"].includes(b.state),
    409,
    "The bill is closed",
  );
  const l = linesOf(s, b.id).find((r) => r.id === body?.lineId);
  check(l, 422, "Choose a line of the bill");
  return atomic(deps.db, () => {
    s.save(
      linesTable,
      {
        done_milli: amount(body.quantityMilli, "Enter the quantity that is done"),
        done_by: a.userId,
        done_on: today(deps),
        done_note: words(body.note, "The note is too long", 500) || null,
      },
      l,
    );
    keepMatch(g, b.id);
    return readBillPage(deps, a, b.id);
  });
}
// ---------- reading ----------
function decisionOf(deps, a, row) {
  const p = workflow(deps).describe(a, row.id);
  return {
    taskId: p.canAct.length ? p.taskId : null,
    approve: p.canAct.includes("approve"),
    // The maker takes the bill back while nobody has decided on it.
    instanceId: p.canWithdraw ? row.id : null,
    waitingWith: p.waitingWith?.names ?? [],
  };
}
const personName = (s, id) => (id && s.find("iam_users", id)?.name) || null;
export function readBillPage(deps, a, id) {
  const { s, b } = billOf(deps, a, id),
    lines = linesOf(s, b.id),
    x = standOf(s, b, lines),
    at = { projectId: b.project_id },
    row = instanceOf(s, b),
    matches = new Map(x.match.map((m) => [m.lineId, m])),
    waiting = b.state === "SUBMITTED",
    own = b.created_by === a.userId,
    question =
      row &&
      s.one(
        "SELECT q.*,u.name FROM wf_queries q LEFT JOIN iam_users u ON u.company_id=q.company_id AND u.id=q.recipient WHERE q.company_id=? AND q.instance_id=? AND q.deleted_at IS NULL ORDER BY q.created_at DESC,q.rowid DESC LIMIT 1",
        s.c,
        row.id,
      ),
    journals = s.all(
      "SELECT id,number,posting_date day FROM fin_journals WHERE company_id=? AND source_type IN (?,'FIN_AP_DEBIT_NOTE') AND source_id IN (?,?) ORDER BY number",
      s.c,
      typeOf(b),
      b.id,
      x.note?.id ?? "",
    );
  const page = {
    ...summary(s, b, x, lines),
    version: b.version,
    docType: typeOf(b),
    receivedOn: b.received_on,
    dueWord: b.due_word,
    gstin: b.partner_gstin,
    gstinStatus:
      supplierFacts(s, b.partner_code, b.invoice_date)?.gstins.find(
        (r) => r.gstin === b.partner_gstin,
      )?.status ?? null,
    ourGstin: b.our_gstin,
    interstate: !!b.interstate,
    supplierCode: b.partner_code,
    place: b.place,
    department: b.department,
    expenseHead: b.expense_head,
    note: b.note,
    reverseCharge: !!b.reverse_charge,
    cgstPaise: b.cgst_paise,
    sgstPaise: b.sgst_paise,
    igstPaise: b.igst_paise,
    reversePaise: b.reverse_paise,
    roundingPaise: b.rounding_paise,
    tds: x.tds,
    tdsCode: b.tds_code,
    hold: b.hold_reason
      ? {
          reason: b.hold_reason,
          by: personName(s, b.held_by),
          on: b.held_on,
        }
      : null,
    maker: personName(s, b.created_by),
    approvedOn: b.approved_on,
    lines: lines.map((l) => {
      const { taken: _parts, ...m } = matches.get(l.id) ?? {};
      return {
        id: l.id,
        position: l.position,
        description: l.description,
        quantityMilli: l.quantity_milli,
        unit: l.unit,
        ratePaise: l.rate_paise,
        taxablePaise: l.taxable_paise,
        gstCode: l.gst_code,
        gstPaise: l.cgst_paise + l.sgst_paise + l.igst_paise,
        reversePaise: l.reverse_paise,
        hsn: l.hsn,
        credit: creditOf(s, b, l),
        creditWord: itcWords[creditOf(s, b, l)],
        creditReason: l.itc_reason,
        itcBlocked: !!l.itc_blocked,
        orderLineId: l.order_line_id,
        grnLineId: l.grn_line_id,
        agreementId: l.agreement_id,
        machineId: l.machine_id,
        month: l.month,
        wbsCode: l.wbs_code,
        costCode: l.cost_code,
        doneMilli: l.done_milli,
        doneBy: personName(s, l.done_by),
        match: m,
      };
    }),
    debitNote: x.note
      ? {
          id: x.note.id,
          number: x.note.number,
          state: x.note.state,
          reason: x.note.reason,
          totalPaise: x.note.total_paise,
          by: personName(s, x.note.created_by),
        }
      : null,
    overPaise: adds(x.match, "overPaise"),
    // The step that waits, when this person may decide it.
    approval:
      waiting && row ? decisionOf(deps, a, row) : { taskId: null, approve: false, instanceId: null },
    question: question
      ? {
          id: question.id,
          to: question.name,
          words: question.question,
          answer: question.answer,
          mine: question.recipient === a.userId && !question.answer,
        }
      : null,
    journals: can(a, "fin.posting.view", at) ? journals : [],
    sent: !!row,
    can: {
      edit: own && ["DRAFT", "RETURNED"].includes(b.state) && can(a, apCreate, at),
      submit:
        own && ["DRAFT", "RETURNED"].includes(b.state) && can(a, apCreate, at),
      hold: waiting && !b.hold_reason && can(a, apHold, at),
      release: !!b.hold_reason && can(a, apHold, at),
      ask:
        waiting &&
        can(a, apHold, at) &&
        x.match.some((m) => m.words.some((w) => matchWords[w.key].ask)) &&
        !(question && !question.answer),
      note:
        waiting &&
        !x.note &&
        can(a, apCreate, at) &&
        adds(x.match, "overPaise") > 0,
      confirm:
        b.kind === "SERVICE" &&
        !own &&
        ["DRAFT", "SUBMITTED", "RETURNED"].includes(b.state) &&
        a.roles.some(
          (r) => r.code === "PM" && [null, b.project_id].includes(r.projectId),
        ),
      match: can(a, apCreate, at) && ["DRAFT", "SUBMITTED", "RETURNED"].includes(b.state),
    },
  };
  return can(a, apView, at) ? page : hideMoney(page);
}
const rowsOf = (s, codes, where = "1=1", ...v) =>
  s.all(
    `SELECT * FROM fin_ap_bills b WHERE b.company_id=? AND b.project_id IN (SELECT value FROM json_each(?)) AND b.deleted_at IS NULL AND ${where}`,
    s.c,
    JSON.stringify(codes),
    ...v,
  );
const rowOf = (s) => (b) => {
  const lines = linesOf(s, b.id);
  return summary(s, b, standOf(s, b, lines), lines);
};
// The bills that wait, with the words of their match, the held ones first.
export function matchDesk(deps, a, q = {}) {
  const { s, projects, codes } = chosen(deps, a, q, apView),
    rows = rowsOf(
      s,
      codes,
      "b.state='SUBMITTED' ORDER BY b.received_on,b.number",
    ).map(rowOf(s)),
    held = rows.filter((r) => r.state === "HELD"),
    differs = (r) =>
      ["QUANTITY", "RATE", "HOURS", "DAYS", "MONTHS", "VOLUME", "TAX_CODE", "HSN", "NOT_ON_ORDER", "BILLED"].includes(
        r.word.key,
      ),
    old = grniRows(s, codes, today(deps)).filter((r) => r.old).length;
  return {
    projects,
    counts: {
      waiting: rows.length,
      matched: rows.length - held.length,
      held: held.filter((r) => !differs(r)).length,
      differs: held.filter(differs).length,
      oldReceipts: old,
    },
    rows,
    canCreate: codes.some((c) => can(a, apCreate, { projectId: c })),
  };
}
export function listBills(deps, a, q = {}) {
  const { s, projects, codes } = chosen(deps, a, q, apView),
    filter = q.filter ?? "",
    page = Number(q.page ?? 1),
    size = 50,
    search = String(q.search ?? "").trim().toLowerCase();
  check(
    Object.hasOwn(billFilters, filter) &&
      Number.isSafeInteger(page) &&
      page > 0 &&
      search.length <= 100,
    422,
    "Invalid filter",
  );
  const states = {
      "": "1=1",
      open: "b.state IN ('DRAFT','SUBMITTED','RETURNED')",
      held: "b.state='SUBMITTED'",
      approved: "b.state='APPROVED'",
    }[filter],
    where = `${states} AND (?='' OR instr(lower(b.partner_name||' '||b.invoice_no||' '||b.number),?)>0)`,
    all = rowsOf(
      s,
      codes,
      where + " ORDER BY b.invoice_date DESC,b.number DESC",
      search,
      search,
    ),
    // Whether a bill is held is read from its papers now, not from a saved word.
    found = filter === "held" ? all.map(rowOf(s)).filter((r) => r.state === "HELD") : all,
    part = found.slice((page - 1) * size, page * size);
  return {
    projects,
    total: found.length,
    page,
    size,
    totals: {
      taxablePaise: adds(all, "taxable_paise"),
      gstPaise: adds(all, "cgst_paise") + adds(all, "sgst_paise") + adds(all, "igst_paise"),
      totalPaise: adds(all, "total_paise"),
    },
    rows: filter === "held" ? part : part.map(rowOf(s)),
    canCreate: codes.some((c) => can(a, apCreate, { projectId: c })),
  };
}
// ---------- received, not billed ----------
/** What of the value of a received line approved bills have taken, with the
 * lines above `now` on the bill that is approved in this step. */
export const tookOf = (s, lineId, now = null) =>
  s.one(
    "SELECT coalesce(sum(l.received_paise),0) paise,coalesce(sum(l.quantity_milli),0) milli FROM fin_ap_bill_lines l JOIN fin_ap_bills b ON b.id=l.bill_id WHERE l.company_id=? AND l.grn_line_id=? AND (b.state='APPROVED' OR (b.id=? AND l.position<?)) AND l.deleted_at IS NULL AND b.deleted_at IS NULL",
    s.c,
    lineId,
    now?.bill_id ?? "",
    now?.position ?? 0,
  );
/** The part of the value of a receipt for a quantity. The last bill takes what
 * is left, so that nothing stays behind for a rounding. */
export function receivedValue(s, line, milli, billLine = null) {
  const { parts, pending } = receivedParts(s, line),
    took = tookOf(s, line.id, billLine),
    all = adds(parts, "milli") + pending,
    now = Math.min(all, took.milli + milli);
  return now >= all
    ? line.value_paise - took.paise
    : share(line.value_paise, now, all) - took.paise;
}
// In the unit of the store. A bill counts in the unit of the order.
function openOf(s, r) {
  const kept = r.accepted_milli - r.returned_milli;
  if (!r.took_milli) return kept;
  const { parts, pending } = receivedParts(s, r),
    all = adds(parts, "milli") + pending;
  return r.took_milli >= all ? 0 : kept - share(kept, r.took_milli, all);
}
// A bill that was approved after the day had not taken its receipt yet.
export function grniRows(s, codes, day) {
  return s
    .all(
      `SELECT l.*,d.reference,d.received_on,d.posted_on,d.kind,coalesce(p.name,d.supplier_name,'') supplier,i.name item,
       coalesce((SELECT sum(x.received_paise) FROM fin_ap_bill_lines x JOIN fin_ap_bills b ON b.id=x.bill_id WHERE x.grn_line_id=l.id AND b.state='APPROVED' AND b.approved_on<=?3 AND x.deleted_at IS NULL AND b.deleted_at IS NULL),0) took,
       coalesce((SELECT sum(x.quantity_milli) FROM fin_ap_bill_lines x JOIN fin_ap_bills b ON b.id=x.bill_id WHERE x.grn_line_id=l.id AND b.state='APPROVED' AND b.approved_on<=?3 AND x.deleted_at IS NULL AND b.deleted_at IS NULL),0) took_milli,
       (SELECT group_concat(DISTINCT b.invoice_no) FROM fin_ap_bill_lines x JOIN fin_ap_bills b ON b.id=x.bill_id WHERE x.grn_line_id=l.id AND b.state IN ('DRAFT','SUBMITTED','RETURNED') AND x.deleted_at IS NULL AND b.deleted_at IS NULL) waiting,
       (SELECT o.reference FROM proc_order_lines ol JOIN proc_orders o ON o.id=ol.order_id WHERE ol.id=l.order_line_id) order_no
       FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id LEFT JOIN mdm_catalog p ON p.id=d.vendor_id
       WHERE l.company_id=?1 AND d.state='POSTED' AND d.project_id IN (SELECT value FROM json_each(?2)) AND d.posted_on<=?3 AND l.accepted_milli>0 AND l.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.posted_on,d.reference,l.position`,
      s.c,
      JSON.stringify(codes),
      day,
    )
    .map((r) => {
      const days = apart(r.posted_on, day),
        limit = optionValue(s, grniOptionKey, { projectId: r.project_id }).days;
      return {
        id: r.id,
        grnId: r.grn_id,
        grnNo: r.reference,
        orderNo: r.order_no,
        project: r.project_id,
        supplier: r.supplier,
        item: r.item,
        unit: r.unit,
        receivedOn: r.received_on,
        openMilli: openOf(s, r),
        openPaise: r.value_paise - r.took,
        waitingBills: r.waiting,
        days,
        old: days > limit,
      };
    })
    .filter((r) => r.openPaise !== 0);
}
export function grni(deps, a, q = {}) {
  const { s, projects, codes } = chosen(deps, a, q, apView),
    day = q.day ?? today(deps);
  check(date(day) && day <= today(deps), 422, "Check the date");
  const rows = grniRows(s, codes, day);
  return {
    projects,
    day,
    rows,
    totalPaise: adds(rows, "openPaise"),
    old: rows.filter((r) => r.old).length,
  };
}
/** Whether a bill may go into a payment. The payment page (ERP-166) asks here:
 * no route pays a bill that is not approved, held, or whose order is not there. */
export function assertPayable(s, id) {
  const b = s.find(table, id);
  check(b, 404, "Bill not found");
  if (b.state !== "APPROVED") {
    const held = stand(s, b).match.some((m) =>
      m.words.some((w) => w.key === "PO_NOT_READY"),
    );
    check(!held, 409, "PO not ready");
    check(false, 409, "The bill is not approved");
  }
  const x = standOf(s, b, linesOf(s, id));
  return {
    id: b.id,
    number: b.number,
    partnerCode: b.partner_code,
    projectId: b.project_id,
    dueOn: b.due_on,
    netPaise: netOf(b, x),
  };
}
export const limitOf = (s, projectId) =>
  optionValue(s, limitOptionKey, { projectId }).fromPaise;
export { billedOf };
