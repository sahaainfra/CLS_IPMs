import "./close.js";
import { mountProjects } from "./routes.js";
import { enabled } from "./provision.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { transaction } from "../../platform/db/index.js";
import { validProject } from "../../../shared/numbering.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { issueNumber, validateCode } from "../core/numbering/index.js";

const tables = [
  "ctr_contracts",
  "bill_client_bills",
  "bill_deductions",
  "bill_client_lines",
  "fin_receipts",
  "fin_project_ledger",
  "proj_boq_allocations",
  "fin_payments",
  "proj_boq_imports",
  "proj_boq_items",
  "proj_boq_line_norms",
  "proj_wbs_baselines",
  "proj_contracts",
  "bill_advances",
  "proj_milestones",
  "ctr_milestones",
  "proj_milestone_tracking","proj_milestone_payments",
  "proj_milestone_dates",
  "proj_milestone_money",
  "proj_defects",
  "proj_guarantees",
  "proj_payment_parts",
  "proj_payment_stages",
  "proj_geofences",
  "proj_contract_versions",
  "proj_clauses",
  "proj_amendments",
  "proj_eot",

  "proj_progress",
  "proj_records",
  "proj_wbs_details",
  "proj_boq_lines",
  "proj_boq_locations",
  "proj_projects",
  "proj_wbs",
  "proj_sites",
  "proj_stores",
];
const permission = "proj.project.view";
export const projectPath = "/proj/projects";
export const proj = {
  code: "proj",
  routePrefix: "/proj",
  tables,
  mount(api, deps) {
    mountProjects(api, deps, createProject, checkCreate);
    api.get(projectPath, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      res.json({
        data: listProjects(
          deps,
          req.actor,
          req.query.projectId,
          req.query.filter,
        ),
      });
    });
  },
};

function listProjects({ db, config }, actor, projectId = "all", filter = "") {
  check(
    ["", "contract", "done"].includes(filter),
    422,
    "Invalid project filter",
  );
  check(actor?.userId, 401, "Sign in required");
  check(enabled({ db, config }, actor.companyId), 404, "Projects disabled");
  check(
    isEnabled(db, "ff.ui.p0307", config.mode, actor.companyId),
    404,
    "Navigation disabled",
  );
  check(projectId === "all" || validProject(projectId), 422, "Invalid project");
  const allowed = (projectId) => can(actor, permission, { projectId });
  check(
    allowed(projectId === "all" ? undefined : projectId),
    403,
    "Project access denied",
  );
  return projectRows(
    db,
    actor.companyId,
    (code) => (projectId === "all" || code === projectId) && allowed(code),
  );
}
export function projectRows(db, companyId, allowed) {
  const rows = db
    .prepare(
      "SELECT code,name,number,client,place,work,value_paise AS valuePaise,start_date AS startDate,end_date AS endDate,done FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(companyId);
  return rows
    .filter((p) => allowed(p.code))
    .map((p) => {
      const children = (table, fields = "") =>
        db
          .prepare(
            "SELECT code,name" +
              fields +
              " FROM " +
              table +
              " WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
          )
          .all(companyId, p.code);
      return {
        ...p,
        wbs: children("proj_wbs", ",number"),
        sites: children("proj_sites"),
        stores: children("proj_stores", ",site_id AS siteId"),
      };
    });
}
function date(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
// The project code is the stable retry key. Serial numbers are separate from business codes.
function checkCreate(actor, code) {
  check(validProject(code) && code.length <= 64, 422, "Invalid project code");
  check(
    can(actor, "proj.project.create", { projectId: code }) &&
      can(actor, "proj.wbs.create", { projectId: code }),
    403,
    "Project setup denied",
  );
}
export function createProject(db, actor, input) {
  const {
    code,
    name,
    place,
    client,
    work,
    valuePaise,
    startDate,
    endDate,
    done,
    wbs,
    site,
    store,
  } = input ?? {};
  checkCreate(actor, code);
  check(
    [name, place, client, work, site, store].every(valid) &&
      Array.isArray(wbs) &&
      wbs.length > 0 &&
      wbs.length <= 99 &&
      wbs.every(valid) &&
      new Set(wbs).size === wbs.length,
    422,
    "Invalid project structure",
  );
  check(
    Number.isSafeInteger(valuePaise) &&
      valuePaise > 0 &&
      Number.isInteger(done) &&
      done >= 0 &&
      done <= 100 &&
      date(startDate) &&
      date(endDate) &&
      startDate <= endDate,
    422,
    "Invalid project facts",
  );
  const { companyId, userId } = actor;
  function save() {
    const now = new Date().toISOString();
    function insert(table, fields, series = "") {
      const id = companyId + ":" + fields.code;
      const existing = db
        .prepare("SELECT * FROM " + table + " WHERE company_id=? AND code=?")
        .get(companyId, fields.code);
      if (existing) {
        check(
          !existing.deleted_at &&
            Object.entries(fields).every(([k, v]) => existing[k] === v),
          409,
          "Project code conflict",
        );
        return existing.id;
      }
      const row = {
        id,
        company_id: companyId,
        ...fields,
        created_at: now,
        updated_at: now,
        created_by: userId,
        updated_by: userId,
      };
      if (series)
        row.number = issueNumber(db, {
          companyId,
          actor,
          series,
          projectId: code,
          requestKey: id,
        });
      const keys = Object.keys(row);
      db.prepare(
        "INSERT INTO " +
          table +
          " (" +
          keys.join() +
          ") VALUES (" +
          keys.map(() => "?").join() +
          ")",
      ).run(...Object.values(row));
      writeAudit(db, companyId, table, id, null, row, userId);
      return id;
    }
    const id = insert(
      "proj_projects",
      {
        code,
        name,
        client,
        place,
        work,
        value_paise: valuePaise,
        start_date: startDate,
        end_date: endDate,
        done,
      },
      "PRJ",
    );
    wbs.forEach((title, i) =>
      insert(
        "proj_wbs",
        {
          project_id: code,
          code: validateCode(
            "wbs",
            code + "." + String(i + 1).padStart(2, "0"),
            { projectId: code },
          ),
          name: title,
        },
        "WBS",
      ),
    );
    const siteId = insert("proj_sites", {
      project_id: code,
      code: code + "-SITE",
      name: site,
    });
    insert("proj_stores", {
      project_id: code,
      site_id: siteId,
      code: code + "-STORE",
      name: store,
    });
    return id;
  }
  return db.isTransaction ? save() : transaction(db, save);
}
