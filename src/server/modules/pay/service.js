import {
  aliases,
  statementKey,
  filterStatement,
  statement,
} from "./statements.js";
import { payHome } from "./costHome.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { enabled } from "./reportRuns.js";
import { catalog, register } from "./catalog.js";
import { range, costReport, shares, dashboard, sum } from "./costs.js";
import baseline from "../../../../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };

const runSource = `FROM pay_runs r LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type=r.kind AND w.doc_id=r.id AND w.deleted_at IS NULL`;
const runFields =
  "r.id,r.kind,r.period,r.project_id AS projectId,coalesce(w.status,'DRAFT') AS status";
const source = `SELECT ${runFields},p.name,p.id AS personId,p.code,p.gang AS contractor,f.bank_account AS bank,
 d.name AS designation,l.department,l.gross,l.deductions,l.gross-l.deductions AS net,l.employer_pf AS employerPf,l.employer_esi AS employerEsi,l.employer_other AS employerOther,
 l.employer_pf+l.employer_esi+l.employer_other AS employerShare,l.payable_milli AS days,l.lop_milli AS lop,l.ot_milli AS hours,l.components,l.allocation,
 x.state_code AS state,x.pf_wages AS pfWages,x.eps,x.esi_wages AS esiWages,x.esi_limit AS esiLimit,x.taxable,x.lop_amount AS lopAmount,
 x.bank_name AS bankName,x.account_tail AS tail,x.ifsc,x.batch_no AS batch,
 l.payment_mode AS mode,(SELECT COUNT(*) FROM hr_attendance a WHERE a.company_id=r.company_id AND a.project_id=r.project_id AND a.person_code=p.code AND a.present=1 AND a.deleted_at IS NULL AND substr(a.work_day,1,7)=r.period) AS present
 ${runSource} JOIN pay_lines l ON l.run_id=r.id AND l.company_id=r.company_id AND l.deleted_at IS NULL
 LEFT JOIN pay_statement_details x ON x.id=l.id AND x.company_id=l.company_id AND x.deleted_at IS NULL
 JOIN hr_people p ON p.id=l.person_id AND p.company_id=r.company_id
 LEFT JOIN hr_employee_profiles f ON f.id=p.id AND f.company_id=p.company_id AND f.deleted_at IS NULL
 LEFT JOIN hr_designation_history h ON h.id=(SELECT x.id FROM hr_designation_history x WHERE x.company_id=p.company_id AND x.employee_id=p.id AND substr(x.from_date,1,7)<=r.period AND (x.to_date IS NULL OR substr(x.to_date,1,7)>r.period) AND x.deleted_at IS NULL ORDER BY x.from_date DESC LIMIT 1)
 LEFT JOIN iam_designations d ON d.company_id=p.company_id AND ((h.id IS NULL AND d.code=p.designation_code) OR d.id=h.designation_id)
 WHERE r.company_id=? AND r.deleted_at IS NULL AND r.period BETWEEN ? AND ? ORDER BY r.period,r.project_id,p.code`;
export function service(deps, actor, query = {}) {
  const { db, clock = Date.now } = deps;
  check(actor?.userId, 401);
  check(enabled(deps, actor), 404, "Payroll disabled");
  const { companyId } = actor;
  const today = new Date(clock())
    .toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })
    .slice(0, 7);
  const requested = query.projectId || "all";
  if (query.runId !== undefined) check(valid(query.runId), 422, "Invalid run");
  check(valid(requested) && /^[\w-]+$/.test(requested), 422, "Invalid project");
  const allowed = (key, projectId) => can(actor, key, { projectId });
  const projects = db
    .prepare(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(companyId)
    .filter(
      (p) =>
        allowed("pay.run.view", p.code) &&
        (requested === "all" || requested === p.code),
    );
  check(projects.length, 403, "No payroll access");
  const scoped = (id) => projects.some((p) => p.code === id);
  const all = (key) => projects.every((p) => allowed(key, p.code));
  const salary = (projectId) => allowed("pay.salary.view", projectId);
  for (const project of projects) project.masked = !salary(project.code);
  const masked = projects.every((project) => project.masked);
  const formats = masked
    ? []
    : ["xlsx", "pdf"].filter((t) =>
        all(t === "xlsx" ? "pay.run.export" : "pay.run.print"),
      );
  const readable = (r) =>
    r.key === "salary-register" ? !masked : all(r.permission);
  const visible = catalog.filter(readable);
  const rows = ({ from, to }) =>
    db
      .prepare(source)
      .all(companyId, from, to)
      .map((r) => ({
        ...r,
        days: r.days / 1000,
        lop: r.lop / 1000,
        hours: r.hours / 1000,
        components: JSON.parse(r.components),
        allocation: JSON.parse(r.allocation),
      }));
  const allocated = (period) =>
    rows(period)
      .filter((r) => r.status === "APPROVED")
      .flatMap((r) => {
        // Unallocated lines belong only in an authorised all-projects summary.
        if (!r.allocation.length)
          return requested === "all" && scoped(r.projectId) ? shares(r) : [];
        return shares(r).filter((a) => scoped(a.projectId));
      });
  function runs(id) {
    if (id !== undefined) check(valid(id), 422, "Invalid run");

    const list = db
      .prepare(
        "SELECT " +
          runFields +
          " " +
          runSource +
          " WHERE r.company_id=? AND r.deleted_at IS NULL ORDER BY r.period DESC,r.id",
      )
      .all(companyId)
      .filter((r) => scoped(r.projectId));
    if (!id) {
      if (query.month || query.from || query.to || query.fy) {
        const { from, to } = range(query, today);
        return list.filter((r) => r.period >= from && r.period <= to);
      }
      return list;
    }
    const run = list.find((r) => r.id === id);
    check(run, 403, "Run unavailable");
    if (!salary(run.projectId)) return { ...run, masked: true, lines: [] };
    const lines = rows({ from: run.period, to: run.period })
      .filter((l) => l.id === id)
      .map((l) => ({
        ...Object.fromEntries(
          Object.entries(l).filter(
            ([k]) => !["tail", "bankName", "ifsc", "batch", "bank"].includes(k),
          ),
        ),
        allocation: l.allocation.filter((a) =>
          allowed("pay.run.view", a.projectId),
        ),
      }));
    return {
      ...run,
      lines,
      total: sum(lines, "gross") + sum(lines, "employerShare"),
    };
  }
  function list() {
    check(visible.length, 403, "No reports available");
    const history = db
      .prepare(
        `SELECT s.report_key AS key,s.generated_at AS at,s.project_id AS projectId,u.id AS userId,u.name FROM core_report_signoffs s JOIN iam_users u ON u.company_id=s.company_id AND u.id=s.generated_by WHERE s.company_id=? AND s.deleted_at IS NULL AND s.report_key LIKE 'pay-%' ORDER BY s.generated_at DESC`,
      )
      .all(companyId);
    const reports = visible.map(({ key, name, group, permission }) => ({
      key,
      name,
      group,
      permission,
      roles:
        baseline[key === "salary-register" ? "pay.salary.view" : permission],
      last:
        history.find(
          (h) =>
            h.key === "pay-" + key &&
            (h.projectId
              ? scoped(h.projectId)
              : requested === "all" &&
                (h.userId === actor.userId || allowed(permission, null))),
        ) ?? null,
    }));
    return { projects, reports, masked, formats, today };
  }
  function report(key) {
    if (Object.hasOwn(aliases, key)) key = aliases[key];
    const meta = catalog.find((r) => r.key === key);
    check(meta, 404, "Unknown payroll report");
    check(readable(meta) && !masked, 403, "Report access denied");
    if (key === "yearly-cost") check(query.fy, 422, "Financial year required");
    const period = range(query, today);
    const common = {
      key,
      title: meta.name,
      project: requested,
      ...period,
      formats,
    };
    if (!meta.fields) {
      check(!query.runId, 422);
      return {
        ...common,
        ...costReport(key, allocated(period), period.months, projects),
        approved: true,
        notes:
          "Approved runs only. Designation by month from history, otherwise designation as on today. Staff cost includes employer contributions.",
      };
    }
    const kind = key === "wage-register" ? "WAGE_RUN" : "PAY_RUN";
    const startYear =
      Number(period.from.slice(0, 4)) - (period.from.slice(-2) < "04" ? 1 : 0);
    const sourceRows = rows(
      key === "tds" ? { from: startYear + "-04", to: period.to } : period,
    );
    const ytd = new Map();
    if (key === "tds")
      for (const r of sourceRows) {
        if (r.kind !== kind || r.status !== "APPROVED" || !scoped(r.projectId))
          continue;
        const year =
          Number(r.period.slice(0, 4)) - (r.period.slice(-2) < "04" ? 1 : 0);
        const id = r.personId + ":" + year;
        r.ytd = (ytd.get(id) || 0) + r.components.tds;
        ytd.set(id, r.ytd);
      }
    const candidates = sourceRows.filter(
      (r) =>
        r.period >= period.from &&
        r.kind === kind &&
        scoped(r.projectId) &&
        salary(r.projectId) &&
        (query.runId ? r.id === query.runId : r.status === "APPROVED"),
    );
    if (statementKey(key))
      check(
        !query.runId || candidates.every((r) => r.status === "APPROVED"),
        403,
        "Approved runs only",
      );
    if (query.runId)
      check(
        period.from === period.to && candidates.length,
        403,
        "Run unavailable",
      );
    const filtered = statementKey(key)
      ? filterStatement(key, candidates, query)
      : candidates;
    const single =
      period.from === period.to &&
      filtered.length &&
      filtered.every((r) => r.id === filtered[0].id)
        ? filtered[0]
        : null;
    return {
      ...common,
      ...(statementKey(key)
        ? statement(key, filtered)
        : register(meta, candidates)),
      choices:
        key === "pt" || key === "bank-transfer"
          ? [
              ...new Set(
                candidates
                  .map((r) => (key === "pt" ? r.state : r.bankName))
                  .filter(Boolean),
              ),
            ]
          : [],
      approved: !single || single.status === "APPROVED",
      runId: single?.id,
      docType: single && single.status !== "DRAFT" ? kind : undefined,
      docId: single && single.status !== "DRAFT" ? single.id : undefined,
      project: single?.projectId ?? requested,
    };
  }
  function overview() {
    check(all("pay.report.cost") && !masked, 403, "Cost access denied");
    const period = range(query, today);
    const fyStart =
      Number(period.to.slice(0, 4)) -
      (period.to.slice(-2) < "04" ? 1 : 0) +
      "-04";
    return payHome(actor, requested, projects, clock, () => {
      const data = allocated({
        from: period.from < fyStart ? period.from : fyStart,
        to: period.to,
      });
      return { ...dashboard(data, period.months, fyStart), runs: runs() };
    });
  }
  return { list, report, overview, runs };
}

export function verifyDownload(deps, actor, body, extension) {
  const { reportKey, projectId, docId, docType, rowCount, period, filters } =
    body;
  check(typeof filters === "object" && filters && !Array.isArray(filters));
  const data = service(deps, actor, { ...filters, projectId }).report(
    reportKey.slice(4),
  );
  check(data.formats.includes(extension), 403, "Download denied");
  check(
    data.project === projectId &&
      data.docId === docId &&
      data.docType === docType &&
      data.rows.length === rowCount &&
      period === data.from + " – " + data.to,
    422,
    "Report details changed",
  );
  return data;
}
