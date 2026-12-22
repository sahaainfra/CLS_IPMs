import { toleranceCode, validLimit } from "../rmc/weights.js";
import { letterhead } from "./reports.js";
import { randomUUID, createHash } from "node:crypto";
import { validProject } from "../../../shared/numbering.js";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "./flags.js";
import { readSetup, validDate, withSetup } from "./setup.js";
import { ensureSeries } from "./numbering/index.js";

export const adminPages = {
  "company-settings": ["core.settings.view", "core.settings.edit"],
  "financial-years": ["core.fy.view", "core.fy.edit"],
  numbering: ["core.numbering.view", "core.numbering.create"],
  parameters: ["core.param.view", "core.param.edit"],
  holidays: ["core.settings.view", "core.holidays.edit"],
};
function field(input, max = 100, optional = false) {
  check(
    typeof input === "string" &&
      input.length <= max &&
      (input.trim() || (optional && input === "")),
    422,
    "Invalid field",
  );
  return input.trim();
}
function fiscalYear(value) {
  check(
    Number.isInteger(value) && value >= 1900 && value <= 2199,
    422,
    "Invalid financial year",
  );
  return value + "-" + String(value + 1).slice(-2);
}
export function adminService(deps, actor, page) {
  const { db, config } = deps;
  const [view, edit] = adminPages[page];
  const company = page === "company-settings";
  check(actor?.userId, 401, "Sign in required");
  const { companyId, userId } = actor;
  const enabled = (key) => isEnabled(db, key, config.mode, companyId);
  check(
    enabled("ff.core.p0103") &&
      enabled("ff.core.setup") &&
      (page !== "numbering" || enabled("ff.core.numbering")),
    404,
    "Page disabled",
  );
  check(can(actor, view), 403, "Access denied");
  const one = (sql, ...args) => db.prepare(sql).get(companyId, ...args);
  const all = (sql, ...args) => db.prepare(sql).all(companyId, ...args);
  function scope(projectId, write = false) {
    check(
      projectId === "all" || validProject(projectId),
      422,
      "Invalid project",
    );
    const permission = write ? edit : view;
    check(can(actor, permission) && can(actor, view), 403, "Access denied");
    if (projectId === "all") check(company || !write, 422, "Select a project");
    return all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    ).filter(
      (p) =>
        (projectId === "all" || projectId === p.code) &&
        can(actor, permission, { projectId: p.code }) &&
        can(actor, view, { projectId: p.code }),
    );
  }
  function projectList(projectId, write) {
    const result = scope(projectId, write);
    check(
      result.length || (!write && projectId === "all"),
      403,
      "Project access denied",
    );
    return result;
  }
  function list({ projectId = "all", id }) {
    const projects = projectList(projectId || "all", false);
    if (id !== undefined) check(valid(id));
    const rows = [];
    for (const { code } of projects) {
      if (company || page === "financial-years") {
        if (can(actor, "core.fy.view", { projectId: code }))
          rows.push(
            ...all(
              `SELECT id,project_id AS project,year_code AS title,starts_on AS start,ends_on AS end,state AS label,version FROM core_financial_years WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY starts_on DESC`,
              code,
            ).map((y) => ({
              ...y,
              kind: "year",
              meta: y.start + " – " + y.end,
            })),
          );
        continue;
      }
      const setup = readSetup(deps, actor, code);
      const kind = {
        numbering: "series",
        parameters: "gst",
        holidays: "calendar",
      }[page];
      for (const r of setup.records.filter((r) => r.kind === kind)) {
        const row = {
          id: r.code,
          version: r.version,
          project: code,
          kind,
          calendarYear: r.calendarYear,
          title: r.title,
          meta: r.reference,
          label: r.state,
          owner: r.owner,
          due: r.dueOn,
        };
        if (kind === "series") {
          row.docId = r.instanceId ? r.id : null;
          row.draft = !r.instanceId && r.maker === userId;
        }
        if (kind === "gst")
          row.items = all(
            "SELECT item_code AS code,place_of_supply AS place FROM core_gst_items WHERE company_id=? AND record_id=? AND deleted_at IS NULL ORDER BY item_code",
            r.id,
          );
        rows.push(row);
      }
      if (page === "numbering")
        for (const s of setup.series.filter((s) => !s.recordId)) {
          rows.push({
            id: s.id,
            kind: "assignment",
            title: s.series,
            project: code,
            meta: [s.series, s.prefix, s.year].join("/"),
            label: "Live",
            format: s.format,
          });
        }
      if (page === "parameters")
        rows.push(
          ...all(
            "SELECT id,project_id AS project,code AS title,setting_value AS meta,state AS label,version FROM core_parameters WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
            code,
          ).map((r) => ({ ...r, kind: "parameter" })),
        );
      if (page === "holidays")
        rows.push(
          ...all(
            "SELECT id,project_id AS project,name AS title,holiday_on AS meta,version FROM core_holidays WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY holiday_on",
            code,
          ).map((r) => ({ ...r, kind: "holiday", label: "Holiday" })),
        );
    }
    if (company)
      for (const p of projects) {
        if (can(actor, "proj.project.view", { projectId: p.code }))
          Object.assign(
            p,
            one(
              "SELECT place,done,value_paise AS valuePaise FROM proj_projects WHERE company_id=? AND code=?",
              p.code,
            ),
          );
      }
    const visible = id ? rows.filter((r) => r.id === id) : rows;
    if (id) check(visible.length, 404, "Record not found");
    const years =
      page === "numbering"
        ? projects.flatMap((p) =>
            all(
              "SELECT project_id AS project,year_code AS year FROM core_financial_years WHERE company_id=? AND project_id=? AND state='Open' AND deleted_at IS NULL ORDER BY year_code DESC",
              p.code,
            ),
          )
        : [];
    return {
      projects,
      years,
      rows: visible,
      canEdit:
        can(actor, edit) &&
        projects.every((p) => can(actor, edit, { projectId: p.code })),
      ...(company ? { company: letterhead(db, companyId) } : {}),
    };
  }

  // Only internal column lists enter these statements. All submitted values are bound.
  function persist(table, values, before = null, id = randomUUID()) {
    const at = new Date().toISOString();
    const changes = { ...values, updated_by: userId, updated_at: at };
    let row;
    if (before) {
      const keys = Object.keys(changes);
      row = db
        .prepare(
          "UPDATE " +
            table +
            " SET " +
            keys.map((k) => k + "=?").join() +
            ",version=version+1 WHERE company_id=? AND id=? AND version=? AND deleted_at IS NULL RETURNING *",
        )
        .get(...Object.values(changes), companyId, before.id, before.version);
      check(row, 409, "Record changed");
    } else {
      const fields = {
        id,
        company_id: companyId,
        ...changes,
        created_by: userId,
        created_at: at,
      };
      const keys = Object.keys(fields);
      row = db
        .prepare(
          "INSERT INTO " +
            table +
            " (" +
            keys.join() +
            ") VALUES (" +
            keys.map(() => "?").join() +
            ") ON CONFLICT DO NOTHING RETURNING *",
        )
        .get(...Object.values(fields));
      check(row, 409, "Record already exists");
    }
    writeAudit(db, companyId, table, row.id, before, row, userId);
    return row;
  }
  function change(action, b) {
    const project = b.projectId,
      updating = action === "patch";
    const existing = (table, key = "id") => {
      if (!updating && action !== "submit") return null;
      check(valid(b.id) && Number.isInteger(b.version));
      const previous = one(
        "SELECT * FROM " +
          table +
          " WHERE company_id=? AND project_id=? AND " +
          key +
          "=? AND deleted_at IS NULL",
        project,
        b.id,
      );
      check(previous, 404, "Record not found");
      check(previous.version === b.version, 409, "Record changed");
      return previous;
    };
    if (company) {
      check(Number.isInteger(b.version));
      const c = one(
        "SELECT * FROM core_companies WHERE company_id=? AND deleted_at IS NULL",
      );
      check(c && c.version === b.version, 409, "Company changed");
      persist(
        "core_companies",
        {
          name: field(b.name),
          address: field(b.address, 100, true),
          gstin: field(b.gstin, 100, true),
        },
        c,
      );
      persist(
        "core_company_profile",
        {
          logo: field(b.logo, 2, true),
          pan: field(b.pan, 100, true),
          cin: field(b.cin, 100, true),
        },
        one("SELECT * FROM core_company_profile WHERE company_id=?"),
      );
      return c.id;
    }
    if (page === "financial-years") {
      const old = existing("core_financial_years");
      const year = old ? Number(old.year_code.slice(0, 4)) : b.year;
      check(["Open", "Closed"].includes(b.state));
      return persist(
        "core_financial_years",
        {
          project_id: project,
          year_code: fiscalYear(year),
          starts_on: year + "-04-01",
          ends_on: year + 1 + "-03-31",
          state: b.state,
        },
        old,
      ).id;
    }
    if (page === "parameters") {
      if (updating && b.kind === "gst") {
        const record = existing("core_setup_records", "code");
        check(record.kind === "gst" && Array.isArray(b.items));
        const items = all(
          "SELECT * FROM core_gst_items WHERE company_id=? AND record_id=? AND deleted_at IS NULL",
          record.id,
        );
        check(items.length === b.items.length && items.length > 0);
        for (const item of items) {
          const value = b.items.find((i) => i?.code === item.item_code);
          check(value);
          persist(
            "core_gst_items",
            { place_of_supply: field(value.place, 100, true) || null },
            item,
          );
        }
        return persist("core_setup_records", {}, record).code;
      }
      const old = existing("core_parameters");
      const code = old?.code ?? field(b.code, 50);
      check(/^[a-z][a-z0-9_]*$/.test(code) || [toleranceCode,"rmc.cost.power_rate_paise","rmc.cost.power_share_pct"].includes(code));
      if(code===toleranceCode)check(validLimit(b.value),422,"Enter a percentage from 0 to 100");
      if(code==="rmc.cost.power_rate_paise")check(/^\d{1,8}$/.test(b.value),422,"Enter whole paise");
      if(code==="rmc.cost.power_share_pct")check(validLimit(b.value),422,"Enter a percentage");
      return persist(
        "core_parameters",
        {
          project_id: project,
          code,
          setting_value: field(b.value),
          state: "Live",
        },
        old,
      ).id;
    }
    if (page === "holidays") {
      const old = existing("core_holidays");
      check(
        typeof b.date === "string" && validDate(b.date),
        422,
        "Invalid holiday date",
      );
      const calendar = one(
        "SELECT id FROM core_setup_records WHERE company_id=? AND project_id=? AND kind='calendar' AND calendar_year=? AND deleted_at IS NULL",
        project,
        Number(b.date.slice(0, 4)),
      );
      check(calendar, 422, "No calendar for this year");
      return persist(
        "core_holidays",
        {
          project_id: project,
          calendar_id: calendar.id,
          holiday_on: b.date,
          name: field(b.title),
        },
        old,
      ).id;
    }
    const old = existing("core_setup_records", "code");
    if (old) {
      check(
        old.kind === "series" && old.created_by === userId,
        403,
        "Maker required",
      );
      check(
        !one(
          "SELECT id FROM wf_instances WHERE company_id=? AND doc_type='CORE_SERIES' AND doc_id=?",
          old.id,
        ),
        409,
        "Already submitted",
      );
      if (action === "submit") {
        check(
          one(
            `SELECT s.id FROM core_project_series s JOIN core_financial_years y ON s.company_id=y.company_id AND s.project_id=y.project_id AND s.year_code=y.year_code WHERE s.company_id=? AND s.project_id=? AND s.record_id=? AND s.deleted_at IS NULL AND y.state='Open' AND y.deleted_at IS NULL`,
            project,
            old.id,
          ),
          409,
          "Financial year closed",
        );
        workflow(withSetup(deps)).submit(
          actor,
          {
            docType: "CORE_SERIES",
            docId: old.id,
            docNo: old.reference,
            projectId: project,
            amount: 0,
            adminMaker: true,
          },
          "series:" + old.id,
        );
        return old.code;
      }
      return persist("core_setup_records", { title: field(b.title) }, old).code;
    }
    const prefix = field(b.prefix, 32).toUpperCase();
    check(
      /^[A-Z][A-Z0-9_]{1,31}$/.test(prefix) &&
        typeof b.due === "string" &&
        validDate(b.due),
    );
    check(valid(b.yearCode));
    const year = one(
      "SELECT year_code FROM core_financial_years WHERE company_id=? AND project_id=? AND state='Open' AND deleted_at IS NULL AND year_code=?",
      project,
      b.yearCode ?? "",
    );
    check(year, 422, "Select an open financial year");
    const projectPrefix =
      one(
        "SELECT project_prefix FROM core_project_series WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY id LIMIT 1",
        project,
      )?.project_prefix ?? project;
    const series = ensureSeries(db, {
      companyId,
      userId,
      series: prefix,
      createPermission: "core.numbering.create",
      format: "{PREFIX}/{PROJECT}/{FY}/{SEQ:4}",
      reset: "YEARLY",
    });
    const record = persist("core_setup_records", {
      project_id: project,
      code: randomUUID(),
      kind: "series",
      title: field(b.title),
      reference: [prefix, projectPrefix, b.yearCode].join("/"),
      due_on: b.due,
      owner_id: userId,
    });
    persist("core_project_series", {
      project_id: project,
      series_id: series.id,
      project_prefix: projectPrefix,
      year_code: b.yearCode,
      record_id: record.id,
    });
    return record.code;
  }
  function save(action, body, key) {
    check(can(actor, edit), 403, "Edit permission required");
    check(
      body && typeof body === "object" && valid(key) && valid(body.projectId),
      422,
      "Project and Idempotency-Key required",
    );
    projectList(body.projectId, true);
    if (company)
      check(
        actor.roles.some(
          (r) => r.projectId === null && can({ ...actor, roles: [r] }, edit),
        ),
        403,
        "Company role required",
      );
    return transaction(db, () => {
      const hash = createHash("sha256")
        .update(JSON.stringify([action, page, body]))
        .digest("hex");
      const prior = one(
        "SELECT * FROM core_setup_requests WHERE company_id=? AND created_by=? AND request_key=?",
        userId,
        key,
      );
      if (prior) {
        check(prior.fingerprint === hash, 409, "Idempotency key reused");
        return JSON.parse(prior.result);
      }
      const result = { id: change(action, body) };
      persist("core_setup_requests", {
        request_key: key,
        fingerprint: hash,
        result: JSON.stringify(result),
      });
      return result;
    });
  }
  return { list, save };
}
