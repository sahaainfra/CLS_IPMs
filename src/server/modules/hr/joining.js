// The pay of a new member of staff and every later change of pay go through
// the shared approval protocol: entry, HR check, then any one of management.
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { listComponents } from "../pay/components.js";
import { store, instant } from "../updates/store.js";
import { date } from "./validators.js";

export const enter = "hr.joining.create";
const table = "hr_staff_pay",
  salary = "pay.salary.view",
  waitingWord = "Waiting for approval";
const docTypes = { JOINING: "HR_JOINING", PAY_CHANGE: "HR_PAY_CHANGE" };
export const joiningSteps = ["Entry", "HR check", "Management"];

const paise = (n) => Number.isSafeInteger(n) && n > 0;
export function parsePay(pay) {
  if (pay == null) return null;
  const { grossPaise, parts = [], effectiveOn } = pay;
  check(paise(grossPaise), 422, "Enter the monthly gross pay");
  check(date(effectiveOn), 422, "Enter the date the pay starts");
  check(
    Array.isArray(parts) &&
      parts.length <= 50 &&
      parts.every((p) => valid(p?.code) && paise(p.amountPaise)) &&
      new Set(parts.map((p) => p.code)).size === parts.length,
    422,
    "Check the parts of the pay",
  );
  return {
    grossPaise,
    effectiveOn,
    parts: parts.map(({ code, amountPaise }) => ({ code, amountPaise })),
  };
}
// The earnings of the pay components master that are in force on a day.
export function payParts(deps, a, projectId, day = "9999-12-31") {
  if (!isEnabled(deps.db, "ff.mdm.p16608", deps.config.mode, a.companyId))
    return [];
  return listComponents(deps, a, { projectId, type: "earning" })
    .rows.filter((r) => r.active && r.effectiveFrom <= day)
    .map(({ code, name, effectiveFrom }) => ({
      code,
      name,
      effectiveFrom,
      project: projectId,
    }));
}
function payFields(deps, a, projectId, pay) {
  const master = payParts(deps, a, projectId, pay.effectiveOn);
  const parts = pay.parts.map((part) => {
    const item = master.find((m) => m.code === part.code);
    check(item, 422, "Choose pay parts from the pay components master");
    return { ...part, name: item.name };
  });
  check(
    parts.length
      ? parts.reduce((n, p) => n + p.amountPaise, 0) === pay.grossPaise
      : !master.length,
    422,
    "The parts must add up to the monthly gross pay",
  );
  return {
    gross_paise: pay.grossPaise,
    parts: JSON.stringify(parts),
    effective_on: pay.effectiveOn,
  };
}
const rows = (s, person, kind) =>
  s.all(
    "SELECT * FROM hr_staff_pay WHERE company_id=? AND person_id=? AND kind=? AND deleted_at IS NULL ORDER BY created_at,rowid",
    s.c,
    person,
    kind,
  );
// The entry that decides whether the person may be paid. Nothing for people
// who were on the rolls before this approval began.
export function joiningOf(s, person) {
  const list = rows(s, person, "JOINING");
  return list.find((r) => r.state === "APPROVED") ?? list.at(-1);
}
const isWaiting = (row) => !!row && row.state !== "APPROVED";
const personOf = (s, projectId, code) =>
  s.one(
    "SELECT id FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    projectId,
    code,
  );
export function waitingApproval(s, projectId, code) {
  const person = personOf(s, projectId, code);
  return !!person && isWaiting(joiningOf(s, person.id));
}
export function requireApproved(s, projectId, code) {
  check(!waitingApproval(s, projectId, code), 409, waitingWord);
}
// Payroll may use only a pay that was in force during the run's month.
export function requireApprovedPay(s, projectId, code, day, monthlyPaise) {
  requireApproved(s, projectId, code);
  const person = personOf(s, projectId, code);
  const approved = [
    ...rows(s, person.id, "JOINING"),
    ...rows(s, person.id, "PAY_CHANGE"),
  ]
    .filter((r) => r.state === "APPROVED" && r.effective_on <= day)
    .sort(byForce);
  const start = day.slice(0, 7) + "-01",
    before = approved.filter((r) => r.effective_on <= start).at(-1);
  if (!before && !approved.some((r) => r.kind === "JOINING")) return;
  check(
    approved
      .filter((r) => r === before || r.effective_on > start)
      .some((r) => r.gross_paise === monthlyPaise),
    422,
    "Use the approved monthly pay",
  );
}
const byForce = (a, b) =>
  a.effective_on.localeCompare(b.effective_on) ||
  a.approved_at.localeCompare(b.approved_at);
function status(s, row) {
  const seq =
    row.state === "SUBMITTED"
      ? s.one(
          "SELECT t.seq FROM wf_instances w JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL WHERE w.company_id=? AND w.doc_type=? AND w.doc_id=?",
          s.c,
          docTypes[row.kind],
          row.id,
        )?.seq
      : 0;
  return {
    word: waitingWord,
    state: row.state,
    steps: joiningSteps,
    at: seq || 0,
  };
}
export function approvalOf(deps, a, person) {
  const s = store(deps, a),
    row = joiningOf(s, person);
  return isWaiting(row) ? status(s, row) : null;
}
// A new person may be changed only by the one who entered them, and only
// while the entry is not with an approver.
export const canChange = (a, row) =>
  row.created_by === a.userId && row.state !== "SUBMITTED";
export function requireOpen(s, person) {
  const row = joiningOf(s, person);
  if (!isWaiting(row)) return null;
  check(row.state !== "SUBMITTED", 409, waitingWord);
  check(
    canChange({ userId: s.me }, row),
    403,
    "Only the person who made the entry can change it",
  );
  return row;
}
const closed = ["WITHDRAWN", "REJECTED"];
export function saveJoining(deps, a, person, pay) {
  const s = store(deps, a),
    old = joiningOf(s, person.id),
    // An entry that was withdrawn or refused stays in the history.
    open = old && !closed.includes(old.state) ? old : null;
  if (old && !pay && open) return old;
  const fields = pay
    ? payFields(deps, a, person.project_id, pay)
    : old
      ? {
          gross_paise: old.gross_paise,
          parts: old.parts,
          effective_on: old.effective_on,
        }
      : {};
  const id = s.save(
    table,
    open
      ? fields
      : {
          person_id: person.id,
          project_id: person.project_id,
          kind: "JOINING",
          ...fields,
        },
    open,
  );
  return s.find(table, id);
}
function requireComplete(s, row) {
  const person = s.find("hr_people", row.person_id),
    joined = s.find("hr_employee_profiles", person.id)?.joined_on;
  check(
    row.kind !== "JOINING" ||
      (person.designation_code && joined && row.gross_paise),
    422,
    "Enter the designation, joining date and pay before you submit",
  );
  check(
    !joined || row.effective_on >= joined,
    422,
    "The pay cannot start before the joining date",
  );
  return person;
}
export function submitPay(deps, a, row, key) {
  const s = store(deps, a);
  check(
    ["DRAFT", "RETURNED"].includes(row.state) && row.created_by === s.me,
    409,
    "Already submitted",
  );
  const person = requireComplete(s, row);
  const flow = workflow(deps),
    docType = docTypes[row.kind],
    sent = s.one(
      "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      docType,
      row.id,
    );
  return sent
    ? flow.transition(a, sent.id, "resubmit", {}, key)
    : flow.submit(
        a,
        {
          docType,
          docId: row.id,
          docNo: person.code + " · " + person.name,
          projectId: person.project_id,
          amount: row.gross_paise,
        },
        key,
      );
}
export function changePay(deps, a, person, body, key) {
  const pay = parsePay(body.pay);
  check(pay, 422, "Enter the monthly gross pay");
  check(valid(body.reason) && body.reason.length <= 200, 422, "Enter a reason");
  const reason = body.reason.trim();
  return workflow(deps).idempotent(
    a,
    key,
    ["staff-pay", person.id, pay, reason, body.version ?? null],
    () => {
      const s = store(deps, a);
      check(!isWaiting(joiningOf(s, person.id)), 409, waitingWord);
      const old = rows(s, person.id, "PAY_CHANGE").find((r) =>
        ["DRAFT", "SUBMITTED", "RETURNED"].includes(r.state),
      );
      if (old)
        check(
          old.state !== "SUBMITTED" &&
            old.created_by === s.me &&
            old.version === body.version,
          409,
          "Another change of pay is open",
        );
      const id = s.save(
        table,
        {
          ...payFields(deps, a, person.project_id, pay),
          reason,
          ...(old
            ? {}
            : {
                person_id: person.id,
                project_id: person.project_id,
                kind: "PAY_CHANGE",
              }),
        },
        old,
      );
      submitPay(deps, a, s.find(table, id), key + ":send");
      return { id: person.code, project: person.project_id };
    },
  );
}
const inForce = (s, person, day) =>
  [...rows(s, person, "JOINING"), ...rows(s, person, "PAY_CHANGE")]
    .filter((r) => r.state === "APPROVED" && r.effective_on <= day)
    .sort(byForce)
    .at(-1);
const amounts = (r) => ({
  grossPaise: r.gross_paise,
  parts: JSON.parse(r.parts),
  effectiveOn: r.effective_on,
});
export function payRecord(deps, a, person) {
  const s = store(deps, a),
    scope = { projectId: person.project },
    canSee = can(a, salary, scope),
    entry = joiningOf(s, person.recordId),
    waiting = isWaiting(entry),
    today = new Date(instant(deps)).toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    });
  const all = [
    ...rows(s, person.recordId, "JOINING"),
    ...rows(s, person.recordId, "PAY_CHANGE"),
  ];
  const open = rows(s, person.recordId, "PAY_CHANGE").find((r) =>
    ["SUBMITTED", "RETURNED"].includes(r.state),
  );
  const current = inForce(s, person.recordId, today);
  const canEnter = can(a, enter, scope);
  return {
    approval: waiting ? status(s, entry) : null,
    canSubmit: waiting && canEnter && canChange(a, entry),
    canChangePay:
      canSee &&
      canEnter &&
      !waiting &&
      (!open || (open.state === "RETURNED" && open.created_by === s.me)),
    ...(canSee
      ? {
          pay: {
            current: current ? amounts(current) : null,
            entry: waiting && entry.gross_paise ? amounts(entry) : null,
            open: open
              ? {
                  ...amounts(open),
                  reason: open.reason,
                  version: open.version,
                  state: open.state,
                }
              : null,
          },
        }
      : {}),
    papers: all
      .filter((r) => r.state !== "DRAFT")
      .reverse()
      .map((r) => ({
        id: r.id,
        docType: docTypes[r.kind],
        state: r.state,
        kind: r.kind === "JOINING" ? "Joining" : "Change of pay",
        ...(canSee ? { effectiveOn: r.effective_on } : {}),
      })),
  };
}
export function joiningResolvers(deps) {
  const resolver = (kind) => ({
    chain: "HR_JOINING",
    canView(a, id, projectId) {
      const r = store(deps, a).find(table, id);
      return (
        isEnabled(deps.db, "ff.hr.p0701", deps.config.mode, a.companyId) &&
        [salary, enter, "hr.employee.view"].some((k) =>
          can(a, k, { projectId }),
        ) &&
        r?.kind === kind &&
        r.project_id === projectId
      );
    },
    // The HR check is left out whenever the HR Manager made the entry.
    submitContext: (a, projectId) =>
      a.roles.some(
        (r) =>
          r.code === "HRMGR" && (!r.projectId || r.projectId === projectId),
      )
        ? { makerRole: "HRMGR" }
        : {},
    resubmitAmount(a, d) {
      const s = store(deps, a),
        row = s.find(table, d.doc_id);
      requireComplete(s, row);
      return row.gross_paise;
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find(table, d.doc_id),
        p = s.find("hr_people", r.person_id),
        job = s.one(
          "SELECT name FROM iam_designations WHERE company_id=? AND code=?",
          s.c,
          p.designation_code,
        ),
        now = kind === "PAY_CHANGE" ? inForce(s, p.id, r.effective_on) : null;
      return {
        staff: {
          kind: kind === "JOINING" ? "Joining" : "Change of pay",
          name: p.name,
          code: p.code,
          project:
            s.one(
              "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
              s.c,
              p.project_id,
            )?.name ?? p.project_id,
          designation: job?.name ?? null,
          joined: s.find("hr_employee_profiles", p.id)?.joined_on ?? null,
          reason: r.reason,
          presentPaise: now && now.id !== r.id ? now.gross_paise : null,
          ...amounts(r),
        },
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find(table, d.doc_id);
      s.save(
        table,
        {
          state: d.status,
          ...(d.status === "APPROVED" ? { approved_at: d.updated_at } : {}),
        },
        r,
      );
    },
  });
  return {
    HR_JOINING: resolver("JOINING"),
    HR_PAY_CHANGE: resolver("PAY_CHANGE"),
  };
}
