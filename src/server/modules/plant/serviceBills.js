// Invoices and cash spent for service visits. Every rupee is on a machine. A
// bill can be entered on the day it comes; what is missing holds it, in words.
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  billEntity,
  billEvent,
  billFlag,
  billKinds,
  billLink,
  billRight,
  billStates,
  billTabs,
  billType,
  firmKey,
  holdWords,
  invoiceKey,
  msme,
  paidModes,
  readinessRows,
} from "../../../shared/serviceBills.js";
import {
  callType,
  certificateType,
  visitLink,
  visitView,
} from "../../../shared/serviceVisits.js";
import { financialYear } from "../../../shared/numbering.js";
import { availability } from "../bud/ledger.js";
import { current, effective } from "../bud/service.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { guardCash } from "../fin/cashLimit.js";
import { field } from "./entries.js";
import { plantScope } from "./service.js";
import {
  cameAgain,
  coverOf,
  filesOf,
  holdersOf,
  linkedFiles,
  missingFiles,
  stateOf,
  visitDay,
  visitRow,
  visitsOf,
} from "./serviceVisits.js";

const table = "plant_service_bills",
  linesTable = "plant_service_bill_lines",
  costs = "plant.fleet.costs";
defineEvent(billEvent, {
  module: "plant",
  money: true,
  fields: [
    "docId",
    "docType",
    "docNo",
    "projectId",
    "amountPaise",
    "postingDate",
  ],
});
const enabled = (deps, a) =>
  isEnabled(deps.db, billFlag, deps.config.mode, a.companyId);
function billScope(deps, a, projectId, permission = visitView) {
  const scope = plantScope(deps, a, projectId, false, permission);
  check(enabled(deps, a), 404, "Page unavailable");
  return scope;
}
const select = `SELECT b.*,u.name AS maker,w.id AS instance,w.status AS approval
 FROM plant_service_bills b LEFT JOIN iam_users u ON u.id=b.created_by AND u.company_id=b.company_id
 LEFT JOIN wf_instances w ON w.company_id=b.company_id AND w.doc_type='${billType}' AND w.doc_id=b.id AND w.deleted_at IS NULL
 WHERE b.company_id=? AND b.deleted_at IS NULL`;
const billRow = (s, id) => s.one(select + " AND b.id=?", s.c, id);
const live = (b) => !["REJECTED", "WITHDRAWN"].includes(b.approval);
const linesOf = (s, id) =>
  s.all(
    `SELECT l.*,m.name||' '||m.site_tag AS machine,m.project_id FROM plant_service_bill_lines l
 JOIN plant_machines m ON m.id=l.machine_id AND m.company_id=l.company_id
 WHERE l.company_id=? AND l.bill_id=? AND l.deleted_at IS NULL ORDER BY l.position`,
    s.c,
    id,
  );
const settings = (s) => {
  const r = s.one(
    "SELECT * FROM plant_rate_settings WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  );
  return {
    billDays: r?.bill_after_days ?? 7,
    stepHours: r?.bill_step_hours ?? 48,
    dueDays: r?.bill_due_days ?? 7,
  };
};

// --- What holds a bill ----------------------------------------------------
// The other invoices on one visit. Cash spent for a visit is no second invoice.
const otherBills = (s, visitId, billId) =>
  s
    .all(
      select +
        " AND b.kind='VISIT' AND b.id<>? AND EXISTS(SELECT 1 FROM plant_service_bill_lines l WHERE l.bill_id=b.id AND l.visit_id=? AND l.deleted_at IS NULL) ORDER BY b.number",
      s.c,
      billId,
      visitId,
    )
    .filter(live);
function holdsOf(s, b, lines) {
  const holds = [],
    add = (key, l, more = {}) =>
      holds.push({
        key,
        word: holdWords[key],
        line: l.position,
        machine: l.machine,
        ...more,
      });
  if (b.kind === "AMC") return holds;
  for (const l of lines) {
    const v = l.visit_id && visitRow(s, l.visit_id);
    if (!v) {
      add("NO_VISIT", l);
      continue;
    }
    if (v.call_state !== "APPROVED") add("CALL", l, { visit: v });
    if (v.certificate_state !== "APPROVED") add("CERTIFICATE", l, { visit: v });
    const earlier = otherBills(s, v.id, b.id).filter(
      (x) => x.number.localeCompare(b.number, "en", { numeric: true }) < 0,
    );
    if (b.kind === "VISIT" && earlier.length && !l.part_reason)
      add("TWICE", l, { bills: earlier.map((x) => x.number) });
    if (v.result === "NOT" && l.labour_paise + l.parts_paise > 0)
      add("CHARGE", l);
    if (["PARTLY", "NOT"].includes(v.result) && !l.pm_reason)
      add("PM_REASON", l);
    if (coverOf(s, l.machine_id, visitDay(v)).length && !l.reason)
      add("COVER", l);
    if (v.payer === "OWNER" && !l.recover) add("OWNER", l);
  }
  return holds;
}
function stateWord(b, holds) {
  if (b.paid_at) return "PAID";
  if (b.approval) return b.approval;
  return holds.length ? "HELD" : "DRAFT";
}

// --- One answer to "what is holding the payment" --------------------------
const unique = (list) => [...new Set(list.filter(Boolean))];
const people = (s, role, projectId) =>
  holdersOf(s, role, projectId).map((p) => p.name);
// Names of the people an approval waits with. The maker can always see it.
function waitingNames(deps, s, instanceId) {
  const d =
      instanceId && s.one("SELECT * FROM wf_instances WHERE id=?", instanceId),
    maker = d && s.person(d.submitted_by);
  return maker
    ? (workflow(deps).describe(maker, d.id).waitingWith?.names ?? [])
    : [];
}
const taskSince = (s, instanceId) =>
  s.one(
    "SELECT created_at FROM wf_tasks WHERE instance_id=? AND action IS NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    instanceId,
  )?.created_at;
export function serviceReadiness(deps, s, billId, held = null) {
  const b = billRow(s, billId),
    lines = linesOf(s, billId),
    holds = held ?? holdsOf(s, b, lines),
    p = b.project_id,
    made = b.created_at;
  const visits = lines
    .map((l) => l.visit_id && visitRow(s, l.visit_id))
    .filter(Boolean);
  const maker = [b.maker],
    done = { state: "DONE", names: [], since: null };
  const missing = (names, since = made) => ({
    state: "MISSING",
    names: unique(names),
    since,
  });
  const waiting = (names, since) => ({
    state: "WAITING",
    names: unique(names),
    since,
  });
  // The call and the certificate: with an approver, or still with the recorder.
  const approvalOf = (list, state, instance) => {
    const open = list.filter((v) => v[state] !== "APPROVED");
    if (!open.length) return done;
    const v = open.find((x) => x[state] === "SUBMITTED") ?? open[0];
    return v[state] === "SUBMITTED"
      ? waiting(waitingNames(deps, s, v[instance]), taskSince(s, v[instance]))
      : missing([v.maker], v.left_at ?? v.created_at);
  };
  const reasons = holds.filter((h) =>
      ["TWICE", "CHARGE", "PM_REASON", "COVER", "OWNER"].includes(h.key),
    ),
    query =
      b.instance &&
      s.one(
        "SELECT q.*,u.name AS person FROM wf_queries q LEFT JOIN iam_users u ON u.id=q.recipient AND u.company_id=q.company_id WHERE q.company_id=? AND q.instance_id=? AND q.answer IS NULL AND q.deleted_at IS NULL ORDER BY q.created_at LIMIT 1",
        s.c,
        b.instance,
      );
  const proof = visits.find((v) => missingFiles(s, v).length);
  const values = {
    FILE: linkedFiles(s, b.id, billEntity).length ? done : missing(maker),
    VISIT: holds.some((h) => h.key === "NO_VISIT") ? missing(maker) : done,
    CALL: approvalOf(visits, "call_state", "call_instance"),
    PROOF: proof
      ? missing([proof.maker], proof.left_at ?? proof.created_at)
      : done,
    CERTIFIED: approvalOf(visits, "certificate_state", "certificate_instance"),
    AMOUNTS:
      lines.length &&
      lines.reduce((n, l) => n + l.total_paise, 0) === b.total_paise
        ? done
        : missing(maker),
    QUESTIONS: query
      ? waiting([query.person], query.created_at)
      : reasons.length
        ? missing(
            reasons.some((h) => h.key !== "PM_REASON")
              ? maker
              : people(s, "PM", p),
          )
        : done,
    APPROVED:
      b.approval === "APPROVED"
        ? done
        : b.approval === "SUBMITTED"
          ? waiting(waitingNames(deps, s, b.instance), taskSince(s, b.instance))
          : missing(maker, b.approval ? b.updated_at : made),
    ACCOUNTS: s.one(
      "SELECT id FROM core_posting_queue WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      billType,
      b.id,
    )
      ? done
      : missing([], b.approved_at),
    PAID: b.paid_at ? done : missing(people(s, "ACCMGR", p), b.approved_at),
  };
  // Nobody can be asked for the last steps before the bill is approved.
  if (b.approval !== "APPROVED")
    for (const key of ["ACCOUNTS", "PAID"])
      values[key] = { state: "WAITING", names: [], since: null };
  const rows = Object.entries(readinessRows).map(([key, label]) => ({
    key,
    label,
    ...values[key],
  }));
  return { rows, waiting: rows.find((r) => r.state !== "DONE") ?? null };
}

// --- Money of a machine ---------------------------------------------------
const buckets = ["labour", "parts", "travel", "tax", "total"];
export function machineServiceCost(s, machineId, from = "", to = "9999") {
  const row = s.one(
    `SELECT ${buckets.map((k) => `COALESCE(SUM(l.${k}_paise),0) AS ${k}`).join()} FROM plant_service_bill_lines l
 JOIN plant_service_bills b ON b.id=l.bill_id AND b.company_id=l.company_id
 WHERE l.company_id=? AND l.machine_id=? AND l.deleted_at IS NULL AND b.deleted_at IS NULL
 AND b.approved_at IS NOT NULL AND b.invoice_date BETWEEN ? AND ?`,
    s.c,
    machineId,
    from,
    to,
  );
  const visits = visitsOf(s, "machine_id", machineId).filter((v) => {
    const day = visitDay(v);
    return v.arrived_at && day >= from && day <= to;
  });
  return {
    ...row,
    visits: visits.length,
    cameAgain: visits.filter((v) => cameAgain(s, v)).length,
  };
}
const yearStart = (day) =>
  (+day.slice(5, 7) > 3 ? +day.slice(0, 4) : day.slice(0, 4) - 1) + "-04-01";
export function machineCostPage(deps, a, id, projectId) {
  const { s, projects } = billScope(deps, a, projectId ?? "all", costs);
  const m = valid(id) && s.find("plant_machines", id);
  check(
    m && projects.some((p) => p.code === m.project_id),
    403,
    "Machine access denied",
  );
  const day = today(deps);
  let running = 0;
  const lines = s
    .all(
      select +
        " AND EXISTS(SELECT 1 FROM plant_service_bill_lines l WHERE l.bill_id=b.id AND l.machine_id=? AND l.deleted_at IS NULL) ORDER BY b.invoice_date,b.number",
      s.c,
      id,
    )
    .filter(live)
    .flatMap((b) =>
      linesOf(s, b.id)
        .filter((l) => l.machine_id === id)
        .map((l) => ({ b, l })),
    );
  const show = ({ b, l }) => ({
    id: b.id,
    projectId: b.project_id,
    number: b.number,
    day: b.invoice_date,
    kind: b.kind,
    firm: b.firm_name ?? b.spent_by,
    invoiceNo: b.invoice_no,
    totalPaise: l.total_paise,
  });
  return {
    year: machineServiceCost(s, id, yearStart(day), day),
    all: machineServiceCost(s, id),
    lines: lines
      .filter(({ b }) => b.approved_at)
      .map((x) => ({
        ...show(x),
        runningPaise: (running += x.l.total_paise),
      })),
    open: lines
      .filter(({ b }) => !b.approved_at)
      .map((x) => ({
        ...show(x),
        waiting: serviceReadiness(deps, s, x.b.id).waiting,
      })),
  };
}

// --- The budget word ------------------------------------------------------
// It informs. It never stops an entry.
const repairLine = (l) =>
  l.category === "EQUIPMENT" &&
  (/^PLT-REP/i.test(l.cost_code) || /repair/i.test(l.resource));
function repairBudget(deps, a, s, projectId, except = "") {
  if (!isEnabled(deps.db, "ff.bud.p1203", deps.config.mode, s.c)) return null;
  const g = { deps, actor: a, s, projectId },
    d = current(g),
    lines = d ? effective(g, d).filter(repairLine) : [];
  if (!lines.length) return null;
  const keys = new Map(
    lines.map((l) => [
      [l.wbs_code, l.cost_code, l.resource].join("\n"),
      { wbsCode: l.wbs_code, costCode: l.cost_code, item: l.resource },
    ]),
  );
  const rows = [...keys.values()].map((q) => availability(g, q)),
    sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  // Approved service bills are not in the budget ledger until Accounts posts.
  const bills = s.one(
    "SELECT COALESCE(SUM(total_paise),0) AS n FROM plant_service_bills WHERE company_id=? AND project_id=? AND approved_at IS NOT NULL AND deleted_at IS NULL AND id<>?",
    s.c,
    projectId,
    except,
  ).n;
  return { budget: sum("budget"), used: sum("used") + bills };
}
function budgetWord(deps, a, s, b) {
  const line = repairBudget(deps, a, s, b.project_id, b.id);
  if (!line) return "No budget line";
  return line.used + b.total_paise <= line.budget
    ? "Within budget"
    : "Over budget";
}

// --- Files ----------------------------------------------------------------
export function billFiles(deps) {
  return {
    [billEntity](a, id) {
      const s = store(deps, a),
        b = billRow(s, id);
      if (!b) return null;
      const projectId = b.project_id,
        own = b.created_by === s.me && can(a, billRight, { projectId });
      return {
        projectId,
        name: b.number,
        link: billLink(projectId, id),
        // The amounts are printed on the paper.
        canView: enabled(deps, a) && can(a, costs, { projectId }),
        canAttach: own && [null, "RETURNED"].includes(b.approval),
        canRemove: own && !b.approval,
        attachmentKinds: ["INVOICE"],
      };
    },
  };
}
export function addBillFile(deps, a, id, body, key) {
  const { b } = billOf(deps, a, id, body?.projectId, billRight);
  check(b.created_by === a.userId, 403, "Only the maker can add files");
  check(valid(body.fileId), 422, "Choose a photo or PDF");
  const service = files(deps),
    f = service.get(a, body.fileId);
  check(
    f.mime.startsWith("image/") || f.mime === "application/pdf",
    422,
    "Choose a photo or PDF",
  );
  return service.attach(
    a,
    {
      entityType: billEntity,
      entityId: id,
      fileId: body.fileId,
      kind: "INVOICE",
      caption: billKinds[b.kind],
      purpose: "OTHER",
    },
    key,
  );
}

// --- Write ----------------------------------------------------------------
export function billOf(deps, a, id, projectId, permission = visitView) {
  check(valid(id), 422, "Choose a bill");
  const { s, projects } = billScope(deps, a, projectId ?? "all", permission);
  const b = billRow(s, id);
  check(b, 404, "Bill not found");
  check(
    projects.some((p) => p.code === b.project_id),
    403,
    "Bill access denied",
  );
  return { s, b };
}
const words = {
  firmName: ["firm_name", 200],
  invoiceNo: ["invoice_no", 60],
  spentBy: ["spent_by", 200],
  purpose: ["purpose", 200],
};
const money = {
  taxablePaise: "taxable_paise",
  cgstPaise: "cgst_paise",
  sgstPaise: "sgst_paise",
  igstPaise: "igst_paise",
  roundingPaise: "rounding_paise",
  totalPaise: "total_paise",
};
const paise = (n) => Number.isSafeInteger(n) && n >= 0;
function parse(deps, s, b, old) {
  const kind = old?.kind ?? b.kind,
    r = {};
  field(Object.hasOwn(billKinds, kind), "kind", "Choose the kind of bill");
  const cash = kind === "CASH",
    value = (key, column) =>
      Object.hasOwn(b, key) ? b[key] : (old?.[column] ?? null);
  const text = (key, needed, message) => {
    const [column, max] = words[key],
      v = value(key, column);
    field(
      v == null || (typeof v === "string" && v.trim().length <= max),
      key,
      "Enter up to " + max + " characters",
    );
    r[column] = v?.trim() || null;
    field(!needed || r[column], key, message);
  };
  text("firmName", !cash, "Enter the firm");
  text("invoiceNo", !cash, "Enter the invoice number");
  text("spentBy", cash, "Enter who paid");
  text("purpose", cash, "Say what the money was for");
  r.firm_key = r.firm_name && firmKey(r.firm_name);
  r.invoice_key = r.invoice_no && invoiceKey(r.invoice_no);
  field(
    cash || (r.firm_key && r.invoice_key),
    "invoiceNo",
    "Enter the invoice number",
  );
  const gstin = value("firmGstin", "firm_gstin");
  r.firm_gstin = gstin ? String(gstin).trim().toUpperCase() : null;
  field(
    !r.firm_gstin ||
      /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(r.firm_gstin),
    "firmGstin",
    "Check the GSTIN",
  );
  r.msme = cash ? null : (value("msme", "msme") ?? "UNKNOWN");
  field(cash || Object.hasOwn(msme, r.msme), "msme", "Choose from the list");
  const now = today(deps),
    day = (key, column, needed, message) => {
      const v = value(key, column) || null;
      field(v ? date(v) : !needed, key, message);
      r[column] = v;
    };
  day("invoiceDate", "invoice_date", true, "Choose the date");
  field(
    r.invoice_date <= now,
    "invoiceDate",
    "The date cannot be in the future",
  );
  if (cash) Object.assign(r, { received_on: null, due_on: null });
  else {
    if (!old && !b.receivedOn) b = { ...b, receivedOn: now };
    day("receivedOn", "received_on", true, "Choose the day it came");
    field(
      r.received_on <= now && r.received_on >= r.invoice_date,
      "receivedOn",
      "Check the day it came",
    );
    day("dueOn", "due_on", false, "Choose the due date");
    field(
      !r.due_on || r.due_on >= r.invoice_date,
      "dueOn",
      "The due date is before the invoice",
    );
  }
  r.financial_year = financialYear(r.invoice_date);
  for (const [key, column] of Object.entries(money)) {
    r[column] = value(key, column) ?? 0;
    field(
      key === "roundingPaise"
        ? Number.isSafeInteger(r[column]) && Math.abs(r[column]) <= 10000
        : paise(r[column]),
      key,
      "Enter the amount as printed",
    );
  }
  field(r.total_paise > 0, "totalPaise", "Enter the total");
  field(
    r.taxable_paise +
      r.cgst_paise +
      r.sgst_paise +
      r.igst_paise +
      r.rounding_paise ===
      r.total_paise,
    "totalPaise",
    "Taxable, tax and rounding must add up to the total",
  );
  return { kind, ...r };
}
const lineText = (v, message) => {
  field(
    v == null || (typeof v === "string" && v.trim().length <= 500),
    "lines",
    message,
  );
  return v?.trim() || null;
};
function parseLines(s, projectId, bill, list) {
  field(
    Array.isArray(list) && list.length && list.length <= 50,
    "lines",
    "Every cost needs a machine",
  );
  const rows = list.map((l) => {
    const machine =
      valid(l?.machineId) && s.find("plant_machines", l.machineId);
    field(
      machine?.project_id === projectId,
      "lines",
      "Every cost needs a machine",
    );
    const r = {
      machine_id: machine.id,
      visit_id: null,
      paper_id: null,
      period_from: null,
      period_to: null,
      labour_paise: l.labourPaise ?? 0,
      parts_paise: l.partsPaise ?? 0,
      travel_paise: l.travelPaise ?? 0,
      tax_paise: l.taxPaise ?? 0,
      recover: Number(l.recover === true),
      part_reason: lineText(l.partReason, "Check the reason"),
      reason: lineText(l.reason, "Check the reason"),
    };
    field(
      [r.labour_paise, r.parts_paise, r.travel_paise].every(paise) &&
        Number.isSafeInteger(r.tax_paise),
      "lines",
      "Enter the amounts of the machine",
    );
    r.total_paise =
      r.labour_paise + r.parts_paise + r.travel_paise + r.tax_paise;
    field(r.total_paise > 0, "lines", "Enter the amounts of the machine");
    if (bill.kind === "AMC") {
      const paper = valid(l.paperId) && s.find("plant_documents", l.paperId);
      field(
        paper?.machine_id === machine.id && paper.type === "AMC",
        "lines",
        "Choose the AMC paper of the machine",
      );
      field(
        date(l.periodFrom) && date(l.periodTo) && l.periodFrom <= l.periodTo,
        "lines",
        "Choose the period of the AMC",
      );
      Object.assign(r, {
        paper_id: paper.id,
        period_from: l.periodFrom,
        period_to: l.periodTo,
      });
    } else if (l.visitId || bill.kind === "CASH") {
      const visit =
        valid(l.visitId) && s.find("plant_service_visits", l.visitId);
      field(
        visit?.machine_id === machine.id,
        "lines",
        "Choose a visit of this machine",
      );
      r.visit_id = visit.id;
    }
    return r;
  });
  const sum = (keys) =>
    rows.reduce((n, r) => n + keys.reduce((m, k) => m + r[k], 0), 0);
  field(
    sum(["total_paise"]) === bill.total_paise &&
      sum(["labour_paise", "parts_paise", "travel_paise"]) ===
        bill.taxable_paise,
    "lines",
    "The machine lines must add up to the bill",
  );
  return rows;
}
function saveLines(deps, s, id, rows) {
  const old = linesOf(s, id);
  for (const [position, row] of rows.entries()) {
    const prior = old[position],
      changed = prior && Object.keys(row).filter((k) => row[k] !== prior[k]);
    if (prior && !changed.length) continue;
    // The Project Manager's reason was given for the earlier amounts.
    const again =
      prior?.pm_reason &&
      changed.some((k) => k.endsWith("_paise") || k === "visit_id");
    s.save(
      linesTable,
      {
        ...row,
        bill_id: id,
        position,
        ...(again
          ? { pm_reason: null, pm_reason_by: null, pm_reason_at: null }
          : {}),
      },
      prior ? s.find(linesTable, prior.id) : null,
    );
  }
  for (const prior of old.slice(rows.length))
    s.save(
      linesTable,
      { deleted_at: instant(deps) },
      s.find(linesTable, prior.id),
    );
}
function refuseTwice(s, r, id) {
  if (r.kind === "CASH") return;
  const twin = s
    .all(
      select + " AND b.invoice_key=? AND b.financial_year=? AND b.id<>?",
      s.c,
      r.invoice_key,
      r.financial_year,
      id,
    )
    .find(
      (b) =>
        live(b) &&
        (b.firm_key === r.firm_key ||
          (r.firm_gstin && b.firm_gstin === r.firm_gstin)),
    );
  check(!twin, 409, "This invoice is already entered: " + twin?.number);
  // A bill of the firm that Accounts entered.
  const other = s.one(
    "SELECT number FROM fin_ap_bills WHERE company_id=? AND invoice_key=? AND financial_year=? AND (lower(partner_name)=lower(trim(?)) OR partner_gstin=?) AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
    s.c,
    r.invoice_key,
    r.financial_year,
    r.firm_name,
    r.firm_gstin ?? "",
  );
  check(!other, 409, "This invoice is already entered: " + other?.number);
}
const taskName = (...parts) => parts.join(":");
function closeTasks(s, prefix) {
  for (const row of s.all(
    "SELECT id FROM ui_work_items WHERE company_id=? AND deleted_at IS NULL AND completed_at IS NULL AND substr(id,1,?)=?",
    s.c,
    prefix.length + 1,
    prefix + ":",
  ))
    s.finish(row.id);
}
// The Project Manager gives the reason for work that is not finished.
function askReason(deps, s, id) {
  const b = billRow(s, id),
    holds = holdsOf(s, b, linesOf(s, id)),
    prefix = taskName("plant-bill-reason", id);
  if (!live(b) || !holds.some((h) => h.key === "PM_REASON"))
    return closeTasks(s, prefix);
  for (const p of holdersOf(s, "PM", b.project_id))
    s.assign(
      taskName(prefix, p.id),
      p.id,
      b.project_id,
      "plant",
      "Give the reason for the service bill",
      b.number + " · " + linesOf(s, id)[0].machine,
      today(deps),
      billLink(b.project_id, id),
      costs,
    );
}
const brief = (b) => ({ id: b.id, number: b.number, version: b.version });
export function createBill(deps, a, b) {
  const { s } = billScope(deps, a, b?.projectId, billRight);
  check(b.projectId !== "all", 422, "Select one project");
  field(
    b.id === undefined ||
      (typeof b.id === "string" && /^[0-9a-f-]{36}$/.test(b.id)),
    "id",
    "Check the record key",
  );
  const id = b.id ?? randomUUID();
  check(
    !s.one("SELECT id FROM plant_service_bills WHERE id=?", id),
    409,
    "Already saved",
  );
  const r = parse(deps, s, b, null),
    lines = parseLines(s, b.projectId, r, b.lines);
  refuseTwice(s, r, id);
  ensureSeries(deps.db, {
    series: "MSB",
    companyId: s.c,
    createPermission: "plant.machine.create",
    userId: s.me,
  });
  // The bill right was checked above; the series belongs to machinery.
  const number = issueNumber(deps.db, {
    companyId: s.c,
    series: "MSB",
    projectId: b.projectId,
    requestKey: id,
  });
  s.save(table, { ...r, project_id: b.projectId, number }, null, id);
  saveLines(deps, s, id, lines);
  askReason(deps, s, id);
  for (const l of lines)
    if (l.visit_id) closeTasks(s, taskName("plant-no-bill", l.visit_id));
  return brief(billRow(s, id));
}
const isPm = (a, projectId) =>
  a.roles.some(
    (r) => r.code === "PM" && [null, projectId].includes(r.projectId),
  );
export function changeBill(deps, a, id, body) {
  if (body?.pmReasons) return giveReason(deps, a, id, body);
  const { s, b } = billOf(deps, a, id, body?.projectId, billRight);
  check(b.created_by === s.me, 403, "Only the maker can edit");
  check(
    [null, "RETURNED"].includes(b.approval),
    409,
    "The bill is with the approvers",
  );
  check(body.version === b.version, 409, "Record changed");
  const old = s.find(table, id),
    { kind, ...r } = parse(deps, s, body, old);
  const lines = parseLines(
    s,
    b.project_id,
    { ...r, kind },
    body.lines ?? linesOf(s, id).map(lineBody),
  );
  refuseTwice(s, { ...r, kind }, id);
  s.save(table, r, old);
  saveLines(deps, s, id, lines);
  askReason(deps, s, id);
  return brief(billRow(s, id));
}
function giveReason(deps, a, id, body) {
  const { s, b } = billOf(deps, a, id, body.projectId, costs);
  check(isPm(a, b.project_id), 403, "Only the Project Manager can give this");
  check(b.created_by !== s.me, 403, "The maker cannot give this reason");
  check(
    [null, "RETURNED"].includes(b.approval),
    409,
    "The bill is with the approvers",
  );
  check(body.version === b.version, 409, "Record changed");
  field(
    Array.isArray(body.pmReasons) && body.pmReasons.length,
    "pmReasons",
    "Write the reason",
  );
  const lines = linesOf(s, id);
  for (const { position, reason } of body.pmReasons) {
    const line = lines.find((l) => l.position === position);
    field(
      line && typeof reason === "string" && reason.trim(),
      "pmReasons",
      "Write the reason",
    );
    s.save(
      linesTable,
      {
        pm_reason: lineText(reason, "Check the reason"),
        pm_reason_by: a.name,
        pm_reason_at: instant(deps),
      },
      s.find(linesTable, line.id),
    );
  }
  // A new version, so that an open copy of the maker is not saved over it.
  s.save(table, { invoice_date: b.invoice_date }, s.find(table, id));
  askReason(deps, s, id);
  return brief(billRow(s, id));
}
function refuseHeld(s, b) {
  check(
    linkedFiles(s, b.id, billEntity).length,
    409,
    "Still needed: " + readinessRows.FILE,
  );
  const holds = holdsOf(s, b, linesOf(s, b.id));
  check(
    !holds.length,
    409,
    "Held: " + unique(holds.map((h) => h.word)).join(", "),
  );
}
export function submitBill(deps, a, id, body, key) {
  const { s, b } = billOf(deps, a, id, body?.projectId, billRight);
  check(b.created_by === s.me, 403, "Only the maker can submit");
  check([null, "RETURNED"].includes(b.approval), 409, "Already sent");
  refuseHeld(s, b);
  if (b.kind === "CASH")
    guardCash(deps, a, {
      projectId: b.project_id,
      kind: "MACHINE",
      payee: b.firm_name ?? b.spent_by,
      purpose: b.purpose,
      amountPaise: b.total_paise,
      day: b.invoice_date,
      sourceType: billType,
      sourceId: id,
      sourceNo: b.number,
    });
  s.save(table, { budget_word: budgetWord(deps, a, s, b) }, s.find(table, id));
  const flow = workflow(deps);
  if (b.instance) flow.transition(a, b.instance, "resubmit", {}, key);
  else
    flow.submit(
      a,
      {
        projectId: b.project_id,
        docType: billType,
        docNo: b.number,
        docId: id,
        amount: b.total_paise,
      },
      key,
    );
  closeTasks(s, taskName("plant-bill-ready", id));
  return { ...brief(billRow(s, id)), state: "SUBMITTED" };
}
// A payment that was already made elsewhere. No money moves here.
export function payOutside(deps, a, id, body) {
  const { s, b } = billOf(deps, a, id, body?.projectId, costs);
  check(
    a.roles.some(
      (r) => r.code === "ACCMGR" && [null, b.project_id].includes(r.projectId),
    ),
    403,
    "Only the Accounts Manager can mark this",
  );
  check(b.approval === "APPROVED", 409, "The bill is not approved");
  check(!b.paid_at, 409, "Already marked as paid");
  field(
    date(body.paidOn) &&
      body.paidOn <= today(deps) &&
      body.paidOn >= b.invoice_date,
    "paidOn",
    "Choose the day of payment",
  );
  field(
    typeof body.mode === "string" && Object.hasOwn(paidModes, body.mode),
    "mode",
    "Choose how it was paid",
  );
  field(
    typeof body.reference === "string" &&
      body.reference.trim() &&
      body.reference.trim().length <= 100,
    "reference",
    "Enter the payment reference",
  );
  field(
    Number.isSafeInteger(body.amountPaise) &&
      body.amountPaise > 0 &&
      body.amountPaise <= b.total_paise,
    "amountPaise",
    "Enter the amount paid",
  );
  if (body.mode === "CASH")
    guardCash(deps, a, {
      projectId: b.project_id,
      kind: "MACHINE",
      payee: b.firm_name ?? b.spent_by,
      purpose: "Service bill " + b.number,
      amountPaise: body.amountPaise,
      day: body.paidOn,
      sourceType: billType,
      sourceId: id,
      sourceNo: b.number,
    });
  s.save(
    table,
    {
      paid_on: body.paidOn,
      paid_mode: body.mode,
      paid_reference: body.reference.trim(),
      paid_paise: body.amountPaise,
      paid_by: a.name,
      paid_at: instant(deps),
    },
    s.find(table, id),
  );
  return brief(billRow(s, id));
}
export function billResolvers(deps) {
  return {
    [billType]: {
      chain: "STANDARD_PROJECT",
      // The approval shows the amount, so it needs the right to see costs.
      canView: (a, id, projectId) =>
        enabled(deps, a) &&
        can(a, costs, { projectId }) &&
        store(deps, a).find(table, id)?.project_id === projectId,
      beforeAction(a, d, _task, action) {
        const s = store(deps, a),
          b = billRow(s, d.doc_id);
        check(b.created_by !== a.userId, 403, "The maker cannot approve");
        if (action !== "approve") return;
        refuseHeld(s, b);
      },
      details(d) {
        const s = store(deps, { companyId: d.company_id }),
          b = billRow(s, d.doc_id);
        return {
          plant: [
            billKinds[b.kind],
            b.kind === "CASH"
              ? b.spent_by + " · " + b.purpose
              : b.firm_name + " · " + b.invoice_no,
            b.invoice_date,
            ...linesOf(s, b.id).map((l) => l.machine),
            b.budget_word,
          ].filter(Boolean),
        };
      },
      // Also reached from the approval itself, so the same rules hold there.
      resubmitAmount(a, d) {
        const s = store(deps, a),
          b = billRow(s, d.doc_id);
        refuseHeld(s, b);
        return b.total_paise;
      },
      onDecision(a, d) {
        const s = store(deps, a),
          b = billRow(s, d.doc_id);
        if (d.status !== "SUBMITTED") {
          closeTasks(s, taskName("plant-bill-step", b.instance));
          closeTasks(s, taskName("plant-bill-due", b.id));
        }
        if (d.status !== "APPROVED") return;
        check(b.total_paise === d.amount, 409, "The bill amount changed");
        s.save(table, { approved_at: instant(deps) }, s.find(table, b.id));
        emit(deps, a, billEvent, {
          docType: billType,
          docId: b.id,
          docNo: b.number,
          projectId: b.project_id,
          amountPaise: b.total_paise,
          postingDate: b.invoice_date,
          party: b.firm_name ?? b.spent_by,
        });
      },
    },
  };
}
// A visit moved on. Its held bills may be ready to send now.
export function visitDecided(deps, a, visitId) {
  if (!enabled(deps, a)) return;
  const s = store(deps, a);
  for (const b of s.all(
    select +
      " AND w.id IS NULL AND EXISTS(SELECT 1 FROM plant_service_bill_lines l WHERE l.bill_id=b.id AND l.visit_id=? AND l.deleted_at IS NULL)",
    s.c,
    visitId,
  )) {
    if (holdsOf(s, b, linesOf(s, b.id)).length) continue;
    const maker = s.person(b.created_by);
    if (maker && can(maker, billRight, { projectId: b.project_id }))
      s.assign(
        taskName("plant-bill-ready", b.id, "send"),
        maker.userId,
        b.project_id,
        "plant",
        "Send the service bill for approval",
        b.number,
        today(deps),
        billLink(b.project_id, b.id),
        billRight,
      );
  }
}

// --- Read -----------------------------------------------------------------
const lineBody = (l) => ({
  machineId: l.machine_id,
  visitId: l.visit_id,
  paperId: l.paper_id,
  periodFrom: l.period_from,
  periodTo: l.period_to,
  labourPaise: l.labour_paise,
  partsPaise: l.parts_paise,
  travelPaise: l.travel_paise,
  taxPaise: l.tax_paise,
  recover: !!l.recover,
  partReason: l.part_reason,
  reason: l.reason,
});
// Every key with an amount leaves the answer for people without the right.
function hide(value) {
  if (Array.isArray(value)) return value.map(hide);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !k.endsWith("Paise"))
      .map(([k, v]) => [k, hide(v)]),
  );
}
const holdView = ({ visit, ...h }) => ({
  ...h,
  ...(visit ? { visitId: visit.id, visitNumber: visit.number } : {}),
});
function summary(deps, a, s, b) {
  const lines = linesOf(s, b.id),
    holds = live(b) ? holdsOf(s, b, lines) : [];
  const state = stateWord(b, holds);
  const row = {
    id: b.id,
    number: b.number,
    projectId: b.project_id,
    kind: b.kind,
    firm: b.firm_name ?? b.spent_by,
    invoiceNo: b.invoice_no,
    invoiceDate: b.invoice_date,
    dueOn: b.due_on,
    machines: unique(lines.map((l) => l.machine)),
    machineIds: unique(lines.map((l) => l.machine_id)),
    totalPaise: b.total_paise,
    state,
    stateWord: billStates[state],
    holds: holds.map(holdView),
    waiting:
      live(b) && !b.paid_at
        ? serviceReadiness(deps, s, b.id, holds).waiting
        : null,
  };
  return can(a, costs, { projectId: b.project_id }) ? row : hide(row);
}
const billed = (s, visitId) => otherBills(s, visitId, "").length > 0;
// Certified work that we pay for and that has no invoice yet.
const unbilledOf = (s, projectId) =>
  visitsOf(s, "project_id", projectId)
    .filter(
      (v) =>
        v.certificate_state === "APPROVED" &&
        v.payer === "WE" &&
        !billed(s, v.id),
    )
    .map((v) => ({
      id: v.id,
      number: v.number,
      projectId: v.project_id,
      machineId: v.machine_id,
      machine: v.machine + " " + v.tag,
      firm: v.firm_name,
      result: v.result,
      date: visitDay(v),
      certifiedAt: v.certified_at,
      maker: v.maker,
      makerId: v.created_by,
      link: visitLink(v.project_id, v.id),
    }));
const byDue = (x, y) =>
  (x.dueOn ?? "9999").localeCompare(y.dueOn ?? "9999") ||
  x.invoiceDate.localeCompare(y.invoiceDate) ||
  x.number.localeCompare(y.number);
const tabOf = (r) =>
  r.state === "PAID"
    ? "paid"
    : r.state === "APPROVED"
      ? "approved"
      : ["REJECTED", "WITHDRAWN"].includes(r.state)
        ? null
        : "waiting";
const projectBills = (deps, a, s, projects) =>
  projects
    .flatMap((p) => s.all(select + " AND b.project_id=?", s.c, p.code))
    .map((b) => summary(deps, a, s, b));
export function listBills(deps, a, q) {
  const { s, projects } = billScope(deps, a, q.projectId);
  const {
    tab = "waiting",
    search = "",
    machineId = "",
    page = "1",
    size = "50",
  } = q;
  check(
    Object.hasOwn(billTabs, tab) &&
      [search, machineId].every(
        (x) => typeof x === "string" && x.length <= 250,
      ) &&
      /^[1-9]\d{0,5}$/.test(page) &&
      /^[1-9]\d?$|^100$/.test(size),
    422,
    "Invalid filter",
  );
  const word = search.trim().toLowerCase(),
    bills = projectBills(deps, a, s, projects),
    unbilled = projects
      .flatMap((p) => unbilledOf(s, p.code))
      .sort((x, y) => x.date.localeCompare(y.date));
  const counts = Object.fromEntries(
    Object.keys(billTabs).map((k) => [
      k,
      k === "unbilled"
        ? unbilled.length
        : bills.filter((r) => tabOf(r) === k).length,
    ]),
  );
  const rows = (
    tab === "unbilled"
      ? unbilled.filter((v) => !machineId || v.machineId === machineId)
      : bills
          .filter(
            (r) =>
              tabOf(r) === tab &&
              (!machineId || r.machineIds.includes(machineId)),
          )
          .sort(tab === "waiting" ? byDue : (x, y) => byDue(y, x))
  ).filter(
    (r) =>
      !word ||
      [r.number, r.firm, r.invoiceNo, r.machine, ...(r.machines ?? [])]
        .join(" ")
        .toLowerCase()
        .includes(word),
  );
  const first = (+page - 1) * +size,
    rights = projects
      .filter((p) => can(a, billRight, { projectId: p.code }))
      .map((p) => p.code);
  return {
    rows: rows.slice(first, first + +size).map(({ makerId, ...r }) => r),
    counts,
    page: +page,
    size: +size,
    total: rows.length,
    canBill: rights,
    machines: projects.flatMap((p) => machinesOf(s, p.code)),
    ...(q.form === "1"
      ? { choices: rights.flatMap((code) => choicesOf(s, code)) }
      : {}),
  };
}
const machinesOf = (s, projectId) =>
  s
    .all(
      "SELECT id,name,site_tag FROM plant_machines WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY name,site_tag",
      s.c,
      projectId,
    )
    .map((m) => ({ id: m.id, projectId, title: m.name + " " + m.site_tag }));
// What a line of a bill can name, machine by machine.
const choicesOf = (s, projectId) =>
  machinesOf(s, projectId).map((m) => ({
    ...m,
    visits: visitsOf(s, "machine_id", m.id).map((v) => ({
      id: v.id,
      title: v.number + " · " + v.fault,
      firm: v.firm_name,
      firmGstin: v.firm_gstin,
      payer: v.payer,
      result: v.result,
      jobId: v.job_id,
    })),
    papers: s
      .all(
        "SELECT id,number,issuer,issued,valid_to FROM plant_documents WHERE company_id=? AND machine_id=? AND type='AMC' AND deleted_at IS NULL ORDER BY valid_to DESC",
        s.c,
        m.id,
      )
      .map((d) => ({
        id: d.id,
        title: d.number + " · " + d.issuer,
        from: d.issued,
        to: d.valid_to,
      })),
  }));
export function waitingBills(deps, a, q) {
  const { s, projects } = billScope(deps, a, q.projectId),
    rows = projectBills(deps, a, s, projects)
      .filter((r) => tabOf(r) === "waiting")
      .sort(byDue),
    unbilled = projects.flatMap((p) => unbilledOf(s, p.code)),
    day = today(deps);
  const oldest = rows.toSorted((x, y) =>
    x.invoiceDate.localeCompare(y.invoiceDate),
  )[0];
  const spend = projects
    .filter((p) => can(a, costs, { projectId: p.code }))
    .map((p) => {
      const line = repairBudget(deps, a, s, p.code),
        used = s.one(
          "SELECT COALESCE(SUM(total_paise),0) AS n FROM plant_service_bills WHERE company_id=? AND project_id=? AND approved_at IS NOT NULL AND deleted_at IS NULL AND invoice_date>=?",
          s.c,
          p.code,
          yearStart(day),
        ).n;
      return {
        projectId: p.code,
        yearPaise: used,
        budgetPaise: line?.budget ?? null,
        word: !line
          ? "No budget line"
          : line.used <= line.budget
            ? "Within budget"
            : "Over budget",
      };
    });
  return {
    count: rows.length,
    unbilled: unbilled.length,
    oldest: oldest ?? null,
    rows: rows.slice(0, 10),
    spend,
  };
}
export function readBill(deps, a, id, projectId) {
  const { s, b } = billOf(deps, a, id, projectId),
    p = { projectId: b.project_id },
    lines = linesOf(s, id),
    holds = live(b) ? holdsOf(s, b, lines) : [],
    seesCosts = can(a, costs, p),
    editable = [null, "RETURNED"].includes(b.approval),
    own = b.created_by === s.me && can(a, billRight, p),
    day = today(deps);
  const result = {
    ...summary(deps, { ...a }, s, b),
    version: b.version,
    maker: b.maker,
    madeAt: b.created_at,
    firmName: b.firm_name,
    firmGstin: b.firm_gstin,
    msme: b.msme,
    receivedOn: b.received_on,
    spentBy: b.spent_by,
    purpose: b.purpose,
    ...Object.fromEntries(
      Object.entries(money).map(([key, column]) => [key, b[column]]),
    ),
    budgetWord: b.budget_word ?? budgetWord(deps, a, s, b),
    lines: lines.map((l) => {
      const v = l.visit_id && visitRow(s, l.visit_id),
        twins = v ? otherBills(s, v.id, id) : [];
      return {
        ...lineBody(l),
        position: l.position,
        machine: l.machine,
        totalPaise: l.total_paise,
        pmReason: l.pm_reason,
        pmReasonBy: l.pm_reason_by,
        yearPaise: machineServiceCost(s, l.machine_id, yearStart(day), day)
          .total,
        otherBills: twins.map((x) => ({
          id: x.id,
          number: x.number,
          totalPaise: x.total_paise,
        })),
        visit: v
          ? {
              id: v.id,
              number: v.number,
              fault: v.fault,
              result: v.result,
              date: visitDay(v),
              certified: v.certificate_state === "APPROVED",
              cameAgain: cameAgain(s, v),
              cover: coverOf(s, v.machine_id, visitDay(v)),
              payer: v.payer,
              estimatePaise: v.estimate_paise,
              overEstimatePaise:
                v.estimate_paise == null
                  ? null
                  : Math.max(0, l.total_paise - v.estimate_paise),
              files: filesOf(deps, a, v.id),
              link: visitLink(v.project_id, v.id),
            }
          : null,
        amcVisits:
          b.kind === "AMC"
            ? visitsOf(s, "machine_id", l.machine_id)
                .filter(
                  (x) =>
                    x.certificate_state === "APPROVED" &&
                    visitDay(x) >= l.period_from &&
                    visitDay(x) <= l.period_to,
                )
                .map((x) => ({ id: x.id, number: x.number, date: visitDay(x) }))
            : null,
      };
    }),
    files: seesCosts ? filesOf(deps, a, id, billEntity) : [],
    readiness: live(b) ? serviceReadiness(deps, s, id, holds).rows : [],
    paid: b.paid_at
      ? {
          on: b.paid_on,
          mode: b.paid_mode,
          reference: b.paid_reference,
          amountPaise: b.paid_paise,
          by: b.paid_by,
        }
      : null,
    canEdit: own && editable,
    canSubmit: own && editable,
    canReason:
      editable &&
      seesCosts &&
      b.created_by !== s.me &&
      isPm(a, b.project_id) &&
      holds.some((h) => h.key === "PM_REASON"),
    canPay:
      b.approval === "APPROVED" &&
      !b.paid_at &&
      seesCosts &&
      a.roles.some(
        (r) =>
          r.code === "ACCMGR" && [null, b.project_id].includes(r.projectId),
      ),
    canSeeCosts: seesCosts,
    choices: own && editable ? choicesOf(s, b.project_id) : null,
  };
  return seesCosts ? result : hide(result);
}

// --- Reports --------------------------------------------------------------
export function billReportRows(deps, a, s, projectId, key, { from, to, ids }) {
  if (key === "service-register")
    return s
      .all(
        select +
          " AND b.project_id=? AND b.approved_at IS NOT NULL AND b.invoice_date BETWEEN ? AND ? ORDER BY b.invoice_date,b.number",
        s.c,
        projectId,
        from,
        to,
      )
      .flatMap((b) =>
        linesOf(s, b.id)
          .filter((l) => ids.has(l.machine_id))
          .map((l) => ({
            docId: b.id,
            docType: billType,
            day: b.invoice_date,
            tag: l.machine,
            number: b.number,
            visit: l.visit_id && visitRow(s, l.visit_id)?.number,
            supplier: b.firm_name ?? b.spent_by,
            invoice: b.invoice_no ?? billKinds.CASH,
            labour: l.labour_paise,
            parts: l.parts_paise,
            travel: l.travel_paise,
            tax: l.tax_paise,
            total: l.total_paise,
          })),
      )
      .sort((x, y) => x.tag.localeCompare(y.tag) || x.day.localeCompare(y.day));
  return s
    .all(select + " AND b.project_id=?", s.c, projectId)
    .filter((b) => live(b) && !b.paid_at)
    .map((b) => summary(deps, a, s, b))
    .filter((r) => r.machineIds.some((id) => ids.has(id)))
    .sort(byDue)
    .map((r) => ({
      number: r.number,
      supplier: r.firm,
      invoice: r.invoiceNo ?? billKinds.CASH,
      due: r.dueOn,
      tag: r.machines.join(", "),
      missing: r.waiting?.label,
      person: r.waiting?.names.join(", "),
      total: r.totalPaise,
    }));
}

// --- Reminders ------------------------------------------------------------
// One My Work item for each matter. A repeated run adds nothing.
export function scheduledServices(deps) {
  for (const { id: companyId } of deps.db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    const a = { companyId, userId: "scheduler" };
    if (enabled(deps, a)) atomic(deps.db, () => remind(deps, store(deps, a)));
  }
}
function remind(deps, s) {
  const day = today(deps),
    now = Date.parse(instant(deps)),
    { billDays, stepHours, dueDays } = settings(s);
  const tell = (name, person, projectId, title, detail, link, right) => {
    const user = s.person(person);
    if (
      user &&
      [right, "ui.home.view"].every((x) => can(user, x, { projectId }))
    )
      s.assign(
        taskName(name, person),
        person,
        projectId,
        "plant",
        title,
        detail,
        day,
        link,
        right,
      );
  };
  // An open reminder keeps its first date; a closed one is not opened again.
  const known = (name) =>
    !!s.one(
      "SELECT id FROM ui_work_items WHERE company_id=? AND substr(id,1,?)=? LIMIT 1",
      s.c,
      name.length + 1,
      name + ":",
    );
  for (const { code } of s.all(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  )) {
    for (const v of unbilledOf(s, code)) {
      const name = taskName("plant-no-bill", v.id);
      if (now - Date.parse(v.certifiedAt) < billDays * 86400000 || known(name))
        continue;
      for (const person of unique([
        v.makerId,
        ...holdersOf(s, "PMSUP", code).map((p) => p.id),
      ]))
        tell(
          name,
          person,
          code,
          "Get the service invoice",
          v.number + " · " + v.machine,
          v.link,
          visitView,
        );
    }
    for (const b of s
      .all(
        select +
          " AND b.project_id=? AND b.approved_at IS NULL AND b.due_on<=?",
        s.c,
        code,
        offset(day, dueDays),
      )
      .filter(live)) {
      const name = taskName("plant-bill-due", b.id);
      if (known(name)) continue;
      for (const role of ["PM", "ACCMGR"])
        for (const p of holdersOf(s, role, code))
          tell(
            name,
            p.id,
            code,
            "Service bill is due and not approved",
            b.number + " · " + b.due_on,
            billLink(code, b.id),
            costs,
          );
    }
  }
  const types = [callType, certificateType, billType];
  const steps = s.all(
    `SELECT t.id AS task,t.created_at AS since,w.* FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id AND w.company_id=t.company_id
 WHERE t.company_id=? AND t.action IS NULL AND t.seq>0 AND t.deleted_at IS NULL AND w.status='SUBMITTED' AND w.deleted_at IS NULL AND w.doc_type IN (?,?,?)`,
    s.c,
    ...types,
  );
  // A step that moved on needs no reminder.
  const open = new Set(steps.map((d) => taskName(d.id, d.task)));
  for (const { id } of s.all(
    "SELECT id FROM ui_work_items WHERE company_id=? AND deleted_at IS NULL AND completed_at IS NULL AND substr(id,1,16)='plant-bill-step:'",
    s.c,
  ))
    if (!open.has(id.split(":").slice(1, 3).join(":"))) s.finish(id);
  for (const d of steps) {
    const hours = (now - Date.parse(d.since)) / 3600000;
    if (hours < stepHours) continue;
    const maker = s.person(d.submitted_by),
      names = maker && workflow(deps).describe(maker, d.id).waitingWith;
    const holders = holdersOf(s, names?.role ?? "", d.project_id).filter((p) =>
      names.names.includes(p.name),
    );
    const bill = d.doc_type === billType,
      link = bill
        ? billLink(d.project_id, d.doc_id)
        : visitLink(d.project_id, d.doc_id);
    const send = (level, ids, title) => {
      const name = taskName("plant-bill-step", d.id, d.task, level);
      if (known(name)) return;
      for (const id of unique(ids))
        tell(
          name,
          id,
          d.project_id,
          title,
          d.doc_no,
          link,
          bill ? costs : visitView,
        );
    };
    send(
      "person",
      holders.map((p) => p.id),
      "Service approval is waiting for you",
    );
    if (hours >= 2 * stepHours)
      send(
        "manager",
        holders.map((p) => s.manager(p.id, d.project_id)),
        "Service approval is late",
      );
  }
}
