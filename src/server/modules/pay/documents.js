import { randomUUID } from "node:crypto";
import { pages, fields, formatField } from "../../../shared/payPages.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { can } from "../../platform/authz/index.js";
import { authorize, payView, payFlag } from "./index.js";
import { issueNumber } from "../core/numbering/index.js";
import { store } from "../updates/store.js";
import { workflow } from "../../platform/workflow/service.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
const table = "pay_documents",
  create = "pay.payroll.create";
defineEvent("pay.run.approved", {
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
function validate(s, k, p, day, input, submit) {
  check(
    input && typeof input === "object" && date(day),
    422,
    "Check effective date",
  );
  const details = {};
  for (const [name, type] of Object.entries(pages[k].fields)) {
    const v = input[name];
    if ((String(type).startsWith("optional") || type === "rate") && v == null) {
      details[name] = null;
      continue;
    }
    check(
      Array.isArray(type)
        ? type.includes(v)
        : type === "text"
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
  if (k === "runs") {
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
  check(amount === null || positive(amount), 422, "Check net amount");
  return { details: JSON.stringify(d), amount_paise: amount };
}
function projectList(s, a, projectId) {
  const available = s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(a, payView, { projectId: p.code }));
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
  return { ...r, details, variance, docType: docType(r.kind) };
}
export function readPage(deps, a, k, q, id) {
  authorize(deps, a, payView);
  const s = store(deps, a),
    projects = projectList(s, a, q.projectId),
    kind = pages[k].view || k;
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
      )
    : [];
  return { projects, editable, rows, people };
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
  const data = validate(s, k, p, b.effectiveOn, b.details, false);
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
  validate(s, k, r.project_id, r.effective_on, JSON.parse(r.details), true);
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
              can(a, payView, { projectId: p }) &&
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
                ...(k === "statutory" ? ["Confirm with tax adviser"] : []),
              ],
            };
          },
          onDecision(a, d) {
            const s = store(deps, a),
              r = s.find(table, d.doc_id);
            if (["SUBMITTED", "APPROVED"].includes(d.status))
              ensureOpen(s, r.project_id, r.effective_on);
            s.save(table, { state: d.status }, r);
            if (d.status === "APPROVED" && k === "runs")
              emit(deps, a, "pay.run.approved", {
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
