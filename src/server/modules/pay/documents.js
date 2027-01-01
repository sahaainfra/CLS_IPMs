import { runComponents } from "./components.js";
import { bankPerson, payable, paymentCheck } from "./bank.js";
import { randomUUID } from "node:crypto";
import { pages, fields, formatField } from "../../../shared/payPages.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import {
  requireApproved,
  requireApprovedPay,
  waitingApproval,
} from "../hr/joining.js";
import { can } from "../../platform/authz/index.js";
import { authorize, payView, payFlag } from "./index.js";
import { issueNumber } from "../core/numbering/index.js";
import { store } from "../updates/store.js";
import { guardCash } from "../fin/cashLimit.js";
import { workflow } from "../../platform/workflow/service.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
const table = "pay_documents",
  create = "pay.payroll.create";
const events = {
  fnf: "pay.settlement.approved",
  runs: "pay.run.approved",
  "wage-runs": "pay.wages.approved",
  "contractor-wages": "pay.contractor.approved",
  compliance: "pay.filing.approved",
  registers: "pay.benefit.approved",
  posting: "pay.payment.approved",
};
for (const name of Object.values(events))
  defineEvent(name, {
    module: "pay",
    fields: [
      "docType",
      "docId",
      "docNo",
      "projectId",
      "postingDate",
      "amountPaise",
    ],
    money: true,
  });
const docType = (k) => "PAY_" + k.replaceAll("-", "_").toUpperCase();
const positive = (v) => Number.isSafeInteger(v) && v >= 0;
function ensureOpen(s, p, day) {
  const period = day.slice(0, 7);
  check(
    !s.one(
      "SELECT 1 FROM mis_periods WHERE company_id=? AND period=? AND state='CLOSED'",
      s.c,
      period,
    ) &&
      !s.one(
        "SELECT 1 FROM mis_close_items WHERE company_id=? AND project_id=? AND period=? AND module='pay' AND state='Final'",
        s.c,
        p,
        period,
      ),
    409,
    "Payroll month closed",
  );
}
function validate(s, k, p, day, input, submit, id) {
  check(
    input && typeof input === "object" && date(day),
    422,
    "Check effective date",
  );
  const details = {};
  for (const [name, type] of Object.entries(pages[k].fields)) {
    const v = input[name] ?? (name === "mode" ? "Bank transfer" : null);
    if (
      (String(type).startsWith("optional") ||
        type === "rate" ||
        type === "source") &&
      v == null
    ) {
      details[name] = null;
      continue;
    }
    check(
      Array.isArray(type)
        ? type.includes(v)
        : ["text", "optionalText", "source"].includes(type)
          ? valid(v)
          : type === "date" || type === "optionalDate"
            ? date(v)
            : type === "staff" || type === "worker"
              ? valid(v) &&
                s.one(
                  "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND (kind='Staff')=? AND deleted_at IS NULL",
                  s.c,
                  p,
                  v,
                  Number(type === "staff"),
                )
              : positive(v),
      422,
      "Check " + fields[name],
    );
    details[name] = v;
  }
  const d = details;
  let amount = d.amountPaise ?? d.monthlyPaise ?? null;
  if (k === "statutory") {
    check(!d.endOn || d.endOn >= day, 422, "Check valid until");
    check(
      !submit || d.rateMilli != null || d.fixedPaise != null,
      422,
      "HR must enter a rate or amount",
    );
    check(
      d.rateMilli == null || d.rateMilli <= 100000,
      422,
      "Invalid percentage",
    );
  }
  if (k === "calendar")
    check(d.cutoff <= d.payOn, 422, "Check cutoff and pay date");
  if (k === "fnf") requireApproved(s, p, d.employee);
  if (k === "runs") {
    requireApprovedPay(s, p, d.employee, day, d.monthlyPaise);
    check(
      d.periodDays > 0 &&
        d.periodDays <= 31 &&
        d.paidDaysMilli <= d.periodDays * 1000 &&
        positive(d.monthlyPaise * d.paidDaysMilli),
      422,
      "Check paid days",
    );
    amount =
      Math.round((d.monthlyPaise * d.paidDaysMilli) / (d.periodDays * 1000)) +
      d.extrasPaise -
      d.deductionsPaise;
  }
  if (k === "fnf") {
    const total = d.unpaidPaise + d.leavePaise + d.otherPaise;
    check(d.lastDay <= day && positive(total), 422, "Check last day and dues");
    amount = total - d.recoveriesPaise;
  }
  if (k === "declarations") {
    const start =
      Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 4 ? 1 : 0);
    check(
      d.financialYear === start + "-" + String(start + 1).slice(-2),
      422,
      "Enter the financial year as YYYY-YY for this date",
    );
  }
  let source_id = null;
  if (k === "wage-runs") {
    const days = (Date.parse(day) - Date.parse(d.startOn)) / 86400000 + 1;
    check(
      d.paidDaysMilli > 0 &&
        d.paidDaysMilli <= days * 1000 &&
        d.dailyPaise > 0 &&
        (!d.overtimeMilli || d.overtimeRatePaise > 0),
      422,
      "Check wage dates, hours and rates",
    );
    const gross =
      d.dailyPaise * d.paidDaysMilli + d.overtimeRatePaise * d.overtimeMilli;
    check(positive(gross), 422, "Invalid gross wages");
    amount = Math.round(gross / 1000) - d.deductionsPaise;
  }
  if (k === "contractor-wages")
    check(
      d.workers > 0 && amount <= d.claimedPaise,
      422,
      "Check worker count and verified amount",
    );
  if (k === "compliance") {
    check(
      d.dueOn >= day && Boolean(d.receipt) === Boolean(d.filedOn),
      422,
      "Check deadline, filing date and receipt",
    );
    check(!submit || d.filedOn, 422, "Add filing evidence before submitting");
  }
  if (k === "posting") {
    check(!submit || d.source, 422, "Select an approved run");
    if (d.source) {
      const source = s.one(
        "SELECT id,amount_paise,effective_on,details,state,project_id FROM pay_documents WHERE company_id=? AND project_id=? AND kind IN ('runs','wage-runs') AND state='APPROVED' AND deleted_at IS NULL AND doc_no=?",
        s.c,
        p,
        d.source,
      );
      check(
        source && source.effective_on <= day && source.amount_paise > 0,
        422,
        "Check approved run and payment date",
      );
      check(
        !s.one(
          "SELECT 1 FROM pay_documents WHERE company_id=? AND kind='posting' AND source_id=? AND id<>? AND deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN')",
          s.c,
          source.id,
          id || "",
        ),
        409,
        "Payment already requested",
      );
      paymentCheck(s, p, source, d.method);
      source_id = source.id;
      amount = source.amount_paise;
    }
  }
  check(amount === null || positive(amount), 422, "Check net amount");
  return { source_id, details: JSON.stringify(d), amount_paise: amount };
}
// Salary and wages in cash count against the limit of one person in a day.
function cashWithinLimit(deps, a, s, r) {
  const details = JSON.parse(r.details),
    source = s.find(table, r.source_id);
  if (details.method !== "Cash against receipt" || !source) return;
  const d = JSON.parse(source.details),
    code = d.employee || d.worker;
  guardCash(deps, a, {
    projectId: r.project_id,
    kind: "WAGES",
    payee: (bankPerson(s, r.project_id, code)?.name ?? "") + " " + code,
    purpose: "Salary or wages",
    amountPaise: r.amount_paise,
    day: r.effective_on,
    sourceType: "PAY_POSTING",
    sourceId: r.id,
    sourceNo: r.doc_no,
  });
}
function documentAccess(a, kind, projectId) {
  const scope = { projectId };
  if (!can(a, payView, scope)) return false;
  if (["runs", "wage-runs"].includes(kind)) return true;
  return can(
    { ...a, roles: a.roles.filter((r) => r.code !== "PM") },
    payView,
    scope,
  );
}
function projectList(s, a, projectId, kind) {
  const available = s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => documentAccess(a, kind, p.code));
  const result = available.filter(
    (p) => !projectId || projectId === "all" || projectId === p.code,
  );
  check(result.length, 403, "Project access denied");
  return result;
}
function record(s, r) {
  const details = JSON.parse(r.details);
  let variance = null;
  if (r.kind === "runs") {
    const previous = s
      .all(
        "SELECT details,amount_paise FROM pay_documents WHERE company_id=? AND kind=? AND project_id=? AND effective_on<? AND state='APPROVED' AND deleted_at IS NULL ORDER BY effective_on DESC",
        s.c,
        r.kind,
        r.project_id,
        r.effective_on.slice(0, 7) + "-01",
      )
      .find((x) => JSON.parse(x.details).employee === details.employee);
    if (previous) variance = r.amount_paise - previous.amount_paise;
  }
  return {
    ...r,
    ...(["runs", "wage-runs"].includes(r.kind)
      ? { componentVersions: runComponents(s, r) }
      : {}),
    details,
    variance,
    docType: docType(r.kind),
  };
}
export function readPage(deps, a, k, q, id) {
  authorize(deps, a, payView);
  const s = store(deps, a),
    kind = pages[k].view || k,
    projects = projectList(s, a, q.projectId, kind);
  const editable = projects
    .filter((p) => !pages[k].view && can(a, create, { projectId: p.code }))
    .map((p) => p.code);
  if (id) {
    const row = s.find(table, id);
    check(
      row?.kind === kind && projects.some((p) => p.code === row.project_id),
      404,
      "Record not found",
    );
    return record(s, row);
  }
  const search = String(q.q || "")
    .trim()
    .toLowerCase();
  check(search.length <= 200);
  const rows = projects
    .flatMap((p) =>
      s.all(
        "SELECT * FROM pay_documents WHERE company_id=? AND project_id=? AND kind=? AND deleted_at IS NULL ORDER BY effective_on DESC,created_at DESC,doc_no",
        s.c,
        p.code,
        kind,
      ),
    )
    .map((r) => record(s, r))
    .filter((r) =>
      [r.doc_no, r.title, r.state, r.effective_on, ...Object.values(r.details)]
        .join(" ")
        .toLowerCase()
        .includes(search),
    );
  const people = Object.values(pages[k].fields || {}).some((x) =>
    ["staff", "worker"].includes(x),
  )
    ? editable.flatMap((p) =>
        s.all(
          "SELECT code,name,kind,project_id FROM hr_people WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY name",
          s.c,
          p,
        ),
      ).filter(
        (r) =>
          !["runs", "fnf"].includes(k) ||
          !waitingApproval(s, r.project_id, r.code),
      )
    : [];
  const sources =
    k === "posting"
      ? editable.flatMap((p) =>
          s
            .all(
              `SELECT r.project_id,r.doc_no,r.amount_paise,r.details,t.id AS reserved
    FROM pay_documents r LEFT JOIN pay_documents t ON t.company_id=r.company_id AND t.source_id=r.id AND t.kind='posting' AND t.state NOT IN ('REJECTED','WITHDRAWN') AND t.deleted_at IS NULL
    WHERE r.company_id=? AND r.project_id=? AND r.kind IN ('runs','wage-runs') AND r.state='APPROVED' AND r.amount_paise>0 AND r.deleted_at IS NULL ORDER BY r.effective_on DESC`,
              s.c,
              p,
            )
            .flatMap(({ details, ...r }) => {
              const d = JSON.parse(details);
              return payable(s, p, d)
                ? [
                    {
                      ...r,
                      person: d.employee || d.worker,
                      method: d.mode || "Bank transfer",
                    },
                  ]
                : [];
            }),
        )
      : [];
  return {
    projects,
    editable,
    rows,
    people,
    sources,
    canDownload: projects.every((p) =>
      can(a, "pay.run.export", { projectId: p.code }),
    ),
  };
}
export function saveDocument(deps, a, k, b, id, importId) {
  const s = store(deps, a),
    old = id ? s.find(table, id) : null,
    p = old?.project_id || b.projectId;
  authorize(deps, a, create, p);
  check(
    !pages[k].view && valid(p) && p !== "all" && projectList(s, a, p).length,
  );
  if (id) {
    check(old?.kind === k, 404, "Record not found");
    check(
      old.created_by === s.me &&
        old.state === "DRAFT" &&
        old.version === b.version &&
        (!b.projectId || b.projectId === p),
      409,
      "Draft changed or already submitted",
    );
    ensureOpen(s, p, old.effective_on);
  }
  check(
    valid(b.title) && date(b.effectiveOn),
    422,
    "Enter title and effective date",
  );
  ensureOpen(s, p, b.effectiveOn);
  const data = validate(s, k, p, b.effectiveOn, b.details, false, id);
  const docId = id || importId || randomUUID(),
    number =
      old?.doc_no ||
      issueNumber(deps.db, {
        actor: a,
        companyId: s.c,
        series: "PAY",
        projectId: p,
        requestKey: docId,
      });
  s.save(
    table,
    {
      doc_no: number,
      kind: k,
      title: b.title.trim(),
      project_id: p,
      effective_on: b.effectiveOn,
      state: "DRAFT",
      ...data,
    },
    old,
    docId,
  );
  return record(s, s.find(table, docId));
}
export function submitDocument(deps, a, k, b, id, key) {
  const s = store(deps, a),
    r = s.find(table, id);
  authorize(deps, a, create, r?.project_id);
  check(r?.kind === k, 404, "Record not found");
  check(
    r.version === b.version && r.state === "DRAFT" && r.created_by === s.me,
    409,
    "Draft changed or already submitted",
  );
  ensureOpen(s, r.project_id, r.effective_on);
  validate(s, k, r.project_id, r.effective_on, JSON.parse(r.details), true, id);
  return workflow(deps).submit(
    a,
    {
      docId: id,
      docType: docType(k),
      docNo: r.doc_no + " · " + r.title.slice(0, 100),
      projectId: r.project_id,
      amount: r.amount_paise || 0,
    },
    key,
  );
}
export function documentResolvers(deps) {
  return Object.fromEntries(
    Object.keys(pages)
      .filter((k) => !pages[k].view)
      .map((k) => [
        docType(k),
        {
          chain: "PAY_REVIEW",
          canView(a, id, p) {
            const r = store(deps, a).find(table, id);
            return (
              isEnabled(deps.db, payFlag, deps.config.mode, a.companyId) &&
              documentAccess(a, k, p) &&
              r?.kind === k &&
              r.project_id === p
            );
          },
          details(d) {
            const r = store(deps, { companyId: d.company_id }).find(
              table,
              d.doc_id,
            );
            return {
              pay: [
                r.title,
                r.effective_on,
                ...Object.entries(JSON.parse(r.details)).map(
                  ([key, value]) =>
                    fields[key] +
                    " · " +
                    formatField(pages[k].fields[key], value),
                ),
                ...runComponents(
                  store(deps, { companyId: d.company_id }),
                  r,
                ).map((x) => x.code + " · " + x.name + " · Rev " + x.revNo),
                ...(k === "statutory" ? ["Confirm with tax adviser"] : []),
              ],
            };
          },
          onDecision(a, d) {
            const s = store(deps, a),
              r = s.find(table, d.doc_id);
            if (["SUBMITTED", "APPROVED"].includes(d.status))
              ensureOpen(s, r.project_id, r.effective_on);
            if (k === "posting" && ["SUBMITTED", "APPROVED"].includes(d.status))
              paymentCheck(
                s,
                r.project_id,
                s.find(table, r.source_id),
                JSON.parse(r.details).method,
              );
            if (k === "posting" && d.status === "SUBMITTED")
              cashWithinLimit(deps, a, s, r);
            if (r.state === "DRAFT" && d.status === "SUBMITTED")
              for (const component of runComponents(s, r))
                s.save("pay_run_components", {
                  run_id: r.id,
                  component_record_id: component.recordId,
                });
            s.save(table, { state: d.status }, r);
            if (
              d.status === "APPROVED" &&
              events[k] &&
              (k !== "registers" ||
                ["Bonus", "Gratuity"].includes(
                  JSON.parse(r.details).registerType,
                ))
            )
              emit(deps, a, events[k], {
                docType: d.doc_type,
                docId: r.id,
                docNo: r.doc_no,
                projectId: r.project_id,
                postingDate: r.effective_on,
                amountPaise: r.amount_paise,
              });
          },
        },
      ]),
  );
}
