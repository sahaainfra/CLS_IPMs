import { store } from "../updates/store.js";
import { requireApproved, waitingApproval } from "../hr/joining.js";
import { authorize, payView } from "./index.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { validProject } from "../../../shared/numbering.js";

const groups = {
  BLOCK: "Blocks",
  NO_BANK: "No bank account",
  BIG_CHANGE: "Big change from last month",
  HOLD: "On hold",
};
export function bankPerson(s, project, code) {
  return s.one(
    `SELECT p.name,p.code,p.id AS recordId,p.project_id AS project,p.kind,h.bank_account AS bank
 FROM hr_people p LEFT JOIN hr_employee_profiles h ON h.company_id=p.company_id AND h.id=p.id AND h.deleted_at IS NULL
 WHERE p.company_id=? AND p.project_id=? AND p.code=? AND p.deleted_at IS NULL`,
    s.c,
    project,
    code,
  );
}
export function payable(s, project, d) {
  const person = bankPerson(s, project, d.employee || d.worker);
  return (
    person &&
    !waitingApproval(s, project, person.code) &&
    !d.holdReason &&
    (d.mode === "Cash against receipt" || person.bank === "Verified")
  );
}
export function paymentCheck(s, project, source, method) {
  check(
    source && source.state === "APPROVED" && source.project_id === project,
    422,
    "Payment blocked",
  );
  const d = JSON.parse(source.details);
  requireApproved(s, project, d.employee || d.worker);
  check(!d.holdReason, 422, "Payment blocked");
  check(
    method === (d.mode || "Bank transfer"),
    422,
    "Use the approved payment method",
  );
  check(
    payable(s, project, d),
    422,
    "No verified bank account for a bank transfer",
  );
}
function line(s, r) {
  const d = JSON.parse(r.details),
    code = d.employee || d.worker;
  const person = bankPerson(s, r.project_id, code);
  const mode = d.mode || "Bank transfer",
    flags = [];
  if (!person || !r.amount_paise) flags.push("BLOCK");
  if (person && person.bank !== "Verified" && mode === "Bank transfer")
    flags.push("NO_BANK");
  if (d.holdReason) flags.push("HOLD");
  if (d.varianceLimitPaise != null) {
    const previous = s
      .all(
        "SELECT amount_paise,details FROM pay_documents WHERE company_id=? AND project_id=? AND kind=? AND effective_on<? AND state='APPROVED' AND deleted_at IS NULL ORDER BY effective_on DESC",
        s.c,
        r.project_id,
        r.kind,
        r.effective_on.slice(0, 7) + "-01",
      )
      .find((x) => {
        const y = JSON.parse(x.details);
        return (y.employee || y.worker) === code;
      });
    if (
      previous &&
      Math.abs(previous.amount_paise - r.amount_paise) > d.varianceLimitPaise
    )
      flags.push("BIG_CHANGE");
  }
  return {
    ...person,
    code,
    mode,
    netPaise: r.amount_paise,
    flags,
    holdReason: d.holdReason,
  };
}
export function runWarnings(deps, a, id, group) {
  authorize(deps, a, payView);
  const s = store(deps, a),
    r = s.find("pay_documents", id);
  check(r && ["runs", "wage-runs"].includes(r.kind), 404, "Run not found");
  authorize(deps, a, payView, r.project_id);
  authorize(deps, a, "pay.report.bank", r.project_id);
  const row = line(s, r);
  const all = Object.entries(groups).map(([code, label]) => ({
    code,
    label,
    count: Number(row.flags.includes(code)),
  }));
  check(
    !group || all.some((g) => g.code === group || g.label === group),
    422,
    "Unknown warning group",
  );
  return {
    groups: all,
    total: row.flags.length,
    rows: all
      .filter(
        (g) => g.count && (!group || group === g.code || group === g.label),
      )
      .map((g) => ({
        ...g,
        person: row.name,
        employee: row.code,
        message:
          g.code === "HOLD"
            ? row.holdReason
            : g.code === "NO_BANK"
              ? "No verified bank account for a bank transfer"
              : g.label,
      })),
  };
}
export function noBank(deps, a, project = "all") {
  check(project === "all" || validProject(project), 422, "Check project");
  authorize(deps, a, payView, project === "all" ? undefined : project);
  const s = store(deps, a),
    people = new Map();
  const open = s.all(
    `SELECT r.* FROM pay_documents r WHERE r.company_id=? AND (?='all' OR r.project_id=?) AND r.kind IN ('runs','wage-runs') AND r.deleted_at IS NULL AND r.state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED')
 AND NOT EXISTS (SELECT 1 FROM pay_documents t WHERE t.company_id=r.company_id AND t.source_id=r.id AND t.kind='posting' AND t.state='APPROVED' AND t.deleted_at IS NULL)
 ORDER BY r.project_id,r.effective_on,r.doc_no`,
    s.c,
    project,
    project,
  );
  for (const r of open) {
    if (
      !can(a, payView, { projectId: r.project_id }) ||
      !can(a, "pay.report.bank", { projectId: r.project_id })
    )
      continue;
    const x = line(s, r);
    if (!x.flags.includes("NO_BANK")) continue;
    const key = x.recordId,
      scope = { projectId: x.project };
    const canOpen =
      isEnabled(deps.db, "ff.hr.p0701", deps.config.mode, s.c) &&
      can(a, x.kind === "Staff" ? "hr.employee.view" : "hr.worker.view", scope);
    const canPhoto =
      canOpen &&
      x.bank === "Missing" &&
      isEnabled(deps.db, "ff.core.files", deps.config.mode, s.c) &&
      can(a, "core.file.attach", scope) &&
      can(a, "pay.payroll.create", scope);
    const item = people.get(key) || {
      code: x.code,
      name: x.name,
      project: x.project,
      staff: x.kind === "Staff",
      netPaise: 0,
      mode: x.mode,
      status: x.bank === "Pending" ? "Not verified" : "No account",
      canOpen,
      canPhoto,
      recordId: canPhoto ? key : null,
      cashDraft:
        r.state === "DRAFT" &&
        r.created_by === s.me &&
        can(a, "pay.payroll.create", scope)
          ? { kind: r.kind, id: r.id }
          : null,
    };
    item.netPaise += x.netPaise;
    people.set(key, item);
  }
  const rows = [...people.values()];
  const byProject = {};
  for (const r of rows) byProject[r.project] = (byProject[r.project] || 0) + 1;
  return { rows, total: rows.length, byProject };
}
