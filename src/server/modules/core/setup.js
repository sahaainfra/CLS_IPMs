import { signoffResolver } from "./printSettings.js";
import { formatResolver } from "./documentFormats.js";
import { validProject } from "../../../shared/numbering.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "./flags.js";
import { copyOldHolidays, projectHolidays } from "./calendar.js";
import { holidayResolver } from "./companyHolidays.js";
import { ensureSeries } from "./numbering/index.js";

export const setupPath = "/core/setup";
function authorize({ db, config }, actor, projectId, permission) {
  check(actor?.userId, 401, "Sign in required");
  check(validProject(projectId), 422, "Project required");
  check(
    isEnabled(db, "ff.core.setup", config.mode, actor.companyId),
    404,
    "Setup disabled",
  );
  check(
    can(actor, permission, { projectId }),
    403,
    "Project setup access denied",
  );
  check(
    db
      .prepare(
        "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      )
      .get(actor.companyId, projectId),
    404,
    "Project not found",
  );
}

// Keep record visibility in the owning module for both submission and later actions.
export function withSetup(deps) {
  const { db, config } = deps;
  return {
    ...deps,
    workflowResolvers: {
      ...deps.workflowResolvers,
      CORE_SIGNOFF: signoffResolver(deps),
      CORE_HOLIDAY: holidayResolver(deps),
      CORE_FORMAT: formatResolver(deps),
      CORE_SERIES: {
        chain: ({ adminMaker }) =>
          adminMaker ? "CORE_SERIES_ADMIN" : "CORE_SERIES",
        canView(actor, id, projectId) {
          return (
            isEnabled(db, "ff.core.p0103", config.mode, actor.companyId) &&
            isEnabled(db, "ff.core.setup", config.mode, actor.companyId) &&
            can(actor, "core.setup.view", { projectId }) &&
            !!db
              .prepare(
                "SELECT 1 FROM core_setup_records WHERE company_id=? AND project_id=? AND id=? AND kind='series' AND deleted_at IS NULL",
              )
              .get(actor.companyId, projectId, id)
          );
        },
      },
    },
  };
}
export function validDate(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
// Trusted initial provisioning inside the caller's transaction. Fixed keys never
// rewind counters, reopen closed years or repeat workflow decisions.
export function provisionSetup(deps, maker, approver, input) {
  const { db } = deps;
  const { projectId, prefix, year, series, records, closedYears = [] } = input;
  authorize(deps, maker, projectId, "core.setup.create");
  check(
    db.isTransaction &&
      approver.companyId === maker.companyId &&
      can(approver, "core.setup.view", { projectId }) &&
      approver.userId !== maker.userId,
    403,
  );
  check(
    /^[A-Z0-9]+$/.test(prefix) &&
      Number.isInteger(year) &&
      year >= 2000 &&
      year < 2100,
  );
  const company = maker.companyId;
  const fy = year + "-" + String(year + 1).slice(-2);
  const at = new Date().toISOString();
  function insert(table, key, values) {
    const id = [company, projectId, key].join(":");
    const fields = {
      id,
      company_id: company,
      project_id: projectId,
      ...values,
      created_at: at,
      updated_at: at,
      created_by: maker.userId,
      updated_by: maker.userId,
    };
    const keys = Object.keys(fields);
    const row = db
      .prepare(
        "INSERT INTO " +
          table +
          " (" +
          keys.join() +
          ") VALUES (" +
          keys.map(() => "?").join() +
          ") ON CONFLICT(id) DO NOTHING RETURNING *",
      )
      .get(...Object.values(fields));
    if (row) writeAudit(db, company, table, id, null, row, maker.userId);
    return id;
  }
  insert("core_financial_years", fy, {
    year_code: fy,
    starts_on: year + "-04-01",
    ends_on: year + 1 + "-03-31",
    state: "Open",
  });
  for (const closed of closedYears) {
    check(Number.isInteger(closed) && closed >= 2000 && closed < year);
    const code = closed + "-" + String(closed + 1).slice(-2);
    if (
      !db
        .prepare(
          "SELECT 1 FROM core_financial_years WHERE company_id=? AND project_id=? AND year_code=?",
        )
        .get(company, projectId, code)
    )
      insert("core_financial_years", code, {
        year_code: code,
        starts_on: closed + "-04-01",
        ends_on: closed + 1 + "-03-31",
        state: "Closed",
      });
  }
  for (const [code, value, state] of input.parameters ?? []) {
    check(
      valid(code) &&
        valid(value) &&
        ["Live", "In review", "Draft"].includes(state),
    );
    insert("core_parameters", "parameter:" + code, {
      code,
      setting_value: value,
      state,
    });
  }
  const approvals = workflow(withSetup(deps));
  const bindings = new Map();
  for (const r of records) {
    const owner = db
      .prepare(
        "SELECT id FROM iam_users WHERE company_id=? AND login=? AND deleted_at IS NULL",
      )
      .get(company, r.login);
    check(
      owner &&
        valid(r.title) &&
        valid(r.meta) &&
        valid(r.id) &&
        validDate(r.due),
      422,
      "Invalid setup record",
    );
    const id = insert("core_setup_records", r.id, {
      code: r.id,
      kind: r.kind,
      title: r.title,
      reference: r.meta,
      due_on: r.due,
      owner_id: owner.id,
      calendar_year: r.calendarYear ?? null,
      calendar_step: r.calendarStep ?? null,
      working_days: r.days ?? null,
      shift_name: r.shift ?? null,
    });
    if (r.kind === "calendar") {
      for (const [date, name] of r.holidays) {
        check(valid(name) && validDate(r.calendarYear + "-" + date));
        insert("core_holidays", r.id + ":" + date, {
          calendar_id: id,
          holiday_on: r.calendarYear + "-" + date,
          name,
        });
      }
      copyOldHolidays(db, company);
    } else if (r.kind === "gst") {
      for (const code of r.items)
        insert("core_gst_items", r.id + ":" + code, {
          record_id: id,
          item_code: code,
          place_of_supply: null,
        });
    } else {
      check(
        series.some((s) => s.series === r.series) &&
          r.meta === [r.series, prefix, fy].join("/") &&
          !bindings.has(r.series),
        422,
        "Invalid series assignment",
      );
      bindings.set(r.series, id);
      if (
        db
          .prepare(
            "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='CORE_SERIES' AND doc_id=?",
          )
          .get(company, id)
      )
        continue;
      const pending = approvals.submit(
        maker,
        {
          docType: "CORE_SERIES",
          docId: id,
          docNo: r.meta,
          projectId,
          amount: 0,
        },
        id + ":submit",
      );
      if (r.live)
        approvals.transition(
          approver,
          pending.taskId,
          "act",
          { action: "approve" },
          id + ":approve",
        );
    }
  }
  for (const definition of series) {
    const row = ensureSeries(db, {
      ...definition,
      companyId: company,
      userId: maker.userId,
    });
    insert("core_project_series", fy + ":" + row.series, {
      year_code: fy,
      series_id: row.id,
      project_prefix: prefix,
      record_id: bindings.get(row.series) ?? null,
    });
  }
}

export function readSetup(deps, actor, projectId) {
  authorize(deps, actor, projectId, "core.setup.view");
  const all = (sql) => deps.db.prepare(sql).all(actor.companyId, projectId);
  const records =
    all(`SELECT r.id,r.version,r.created_by AS maker,r.code,r.title,r.reference,r.due_on AS "dueOn",r.kind,r.calendar_step AS step,
   r.calendar_year AS "calendarYear",r.working_days AS "workingDays",r.shift_name AS shift,
   u.name AS owner,u.designation,w.status AS approval,w.id AS "instanceId",
   (SELECT COUNT(*) FROM core_gst_items g WHERE g.record_id=r.id AND g.place_of_supply IS NULL AND g.deleted_at IS NULL) AS missing
   FROM core_setup_records r JOIN iam_users u ON u.company_id=r.company_id AND u.id=r.owner_id
   LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='CORE_SERIES' AND w.doc_id=r.id AND w.deleted_at IS NULL
   WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL ORDER BY r.code`);
  for (const r of records) {
    if (r.kind === "series") {
      r.step =
        { APPROVED: "Live", SUBMITTED: "Checked" }[r.approval] ?? "Draft";
      r.state =
        {
          APPROVED: "Live",
          SUBMITTED: "Needs approval",
          RETURNED: "Returned",
          REJECTED: "Rejected",
          WITHDRAWN: "Withdrawn",
        }[r.approval] ?? "Draft";
    } else if (r.kind === "gst") {
      r.step = r.missing ? "Checked" : "Live";
      r.state = r.missing
        ? "Missing on " + r.missing + (r.missing === 1 ? " item" : " items")
        : "Live";
    } else r.state = r.step;
  }
  return {
    projectId,
    records,
    years: all(
      "SELECT year_code AS year,state FROM core_financial_years WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY year_code",
    ),
    series: all(
      `SELECT s.id,s.version,n.format,n.series,s.record_id AS "recordId",s.project_prefix AS prefix,s.year_code AS year FROM core_project_series s JOIN core_number_series n ON n.company_id=s.company_id AND n.id=s.series_id AND n.deleted_at IS NULL WHERE s.company_id=? AND s.project_id=? AND s.deleted_at IS NULL ORDER BY n.series`,
    ),
    holidays: projectHolidays(deps.db, actor.companyId, projectId),
    openChecks: records.filter((r) => r.step === "Checked").length,
  };
}
export function mountSetup(api, deps) {
  api.get(setupPath, (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ data: readSetup(deps, req.actor, req.query.projectId) });
  });
}
