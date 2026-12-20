import { randomUUID } from "node:crypto";
import { cycles, entryPages, expenseKinds } from "../../../shared/hrEntries.js";
import { validProject } from "../../../shared/numbering.js";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { guard, scope, paginate, view } from "./staff.js";
import { parseQuery, date } from "./validators.js";
import { profile } from "./punches.js";
import { recordChange, stamp } from "./repository.js";

const personal = (k) => k === "expenses" || expenseKinds.includes(k);
const manage = (k) =>
  personal(k) ? "hr.expense.create" : "hr.performance.manage";
export const entryRoutes = entryPages.flatMap(([kind, path]) => {
  const url = "/" + path;
  const routes = [["get", url, kind + ":readEntry", view]];
  if (kind !== "expenses") {
    routes.push(
      ["post", url, kind + ":newEntry", manage(kind)],
      ["put", url + "/:id", kind + ":editEntry", manage(kind)],
    );
    if (personal(kind))
      routes.push([
        "post",
        url + "/:id/submit",
        kind + ":submitEntry",
        manage(kind),
      ]);
  }
  return routes;
});

const select = `SELECT e.created_by AS creator,e.id,e.kind,e.number,e.version,e.person_code AS person,p.name,e.title,e.details,
 e.event_on AS day,e.until_on AS until,e.cycle,e.amount_paise AS amountPaise,w.id AS instanceId,
 coalesce(w.status,CASE e.kind WHEN 'feedback' THEN 'Recorded' WHEN 'kpi' THEN 'Active' ELSE 'DRAFT' END) AS state
 FROM hr_personnel_entries e
 LEFT JOIN hr_people p ON p.company_id=e.company_id AND p.project_id=e.project_id AND p.code=e.person_code AND p.deleted_at IS NULL
 LEFT JOIN wf_instances w ON w.company_id=e.company_id AND w.doc_type='HR_EXPENSE' AND w.doc_id=e.id AND w.deleted_at IS NULL
 WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL`;
export function readEntries(deps, actor, action, query) {
  const { db } = deps,
    kind = action.split(":")[0];
  guard(deps, actor, view);
  const params = parseQuery(query),
    projects = scope(db, actor, params.projectId, view);
  const rows = [];
  for (const site of projects) {
    const args = [actor.companyId, site.code];
    const own = profile(db, args, actor.userId);
    site.editable =
      can(actor, manage(kind), { projectId: site.code }) &&
      (!personal(kind) || !!own);
    if (personal(kind)) site.employee = own?.employee;
    if (kind === "feedback" && site.editable)
      site.people = db
        .prepare(
          "SELECT code,name FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY name,code",
        )
        .all(...args);
    let sql = select;
    if (kind === "expenses")
      sql += " AND e.kind IN ('claim','travel','advance')";
    else {
      sql += " AND e.kind=?";
      args.push(kind);
    }
    if (personal(kind)) {
      if (!own) continue;
      sql += " AND e.created_by=? AND e.person_code=?";
      args.push(actor.userId, own.person);
    } else if (kind === "feedback") {
      sql += " AND (e.created_by=? OR e.person_code=?)";
      args.push(actor.userId, own?.person ?? null);
    }
    if (params.id) {
      sql += " AND e.id=?";
      args.push(params.id);
    }
    for (const row of db
      .prepare(sql + " ORDER BY e.updated_at DESC,e.id")
      .all(...args)) {
      const editable =
        site.editable &&
        ["Active", "Recorded", "DRAFT", "RETURNED"].includes(row.state) &&
        (kind !== "feedback" || row.creator === actor.userId);
      delete row.creator;
      if (
        [row.title, row.details, row.number, row.name, row.cycle, site.name]
          .join(" ")
          .toLowerCase()
          .includes(params.q)
      )
        rows.push({ ...row, editable, project: site.code });
    }
  }
  if (params.id) check(rows.length, 404, "Record not found");
  if (params.sort) rows.sort((a, b) => a.title.localeCompare(b.title));
  return paginate(rows, params, { projects });
}
function fields(db, args, kind, b, own) {
  let person = null,
    title = b.title,
    details = b.details;
  if (personal(kind)) {
    person = own;
    if (kind === "advance") details = b.title;
    if (kind !== "travel")
      check(
        Number.isSafeInteger(b.amountPaise) &&
          b.amountPaise > 0 &&
          b.amountPaise <= 999999999999,
        422,
        "Enter a positive amount",
      );
    else check(date(b.until) && b.until >= b.day, 422, "Check travel dates");
  } else if (kind === "feedback") {
    person = b.person;
    const employee =
      valid(person) &&
      db
        .prepare(
          "SELECT name FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
        )
        .get(...args, person);
    check(employee, 422, "Select a project employee");
    title = employee.name;
  } else check(cycles.includes(b.cycle), 422, "Choose a review cycle");
  if (kind !== "kpi") check(date(b.day), 422, "Invalid date");
  check(
    valid(title) && title.length <= 100 && valid(details),
    422,
    "Check title and details",
  );
  return [
    person,
    title.trim(),
    details.trim(),
    kind === "kpi" ? null : b.day,
    kind === "travel" ? b.until : null,
    ["claim", "advance"].includes(kind) ? b.amountPaise : null,
    kind === "kpi" ? b.cycle : null,
  ];
}
export function writeEntry(deps, actor, action, b, key, id) {
  const { db } = deps,
    [kind, op] = action.split(":");
  for (const right of [view, manage(kind)]) guard(deps, actor, right);
  check(
    validProject(b?.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  const args = [actor.companyId, b.projectId];
  for (const right of [view, manage(kind)])
    scope(db, actor, b.projectId, right);
  const own = profile(db, args, actor.userId)?.person;
  if (personal(kind))
    check(
      own && (!b.person || b.person === own),
      403,
      "Employee link required",
    );
  function persist() {
    let before;
    if (op !== "newEntry") {
      check(
        valid(id) && Number.isSafeInteger(b.version) && b.version > 0,
        422,
        "Version required",
      );
      before = db
        .prepare(
          "SELECT * FROM hr_personnel_entries WHERE company_id=? AND project_id=? AND kind=? AND id=? AND deleted_at IS NULL",
        )
        .get(...args, kind, id);
      check(
        before &&
          (kind === "kpi" || before.created_by === actor.userId) &&
          (!personal(kind) || before.person_code === own),
        404,
        "Record not found",
      );
      check(b.version === before.version, 409, "Record changed");
      if (op === "submitEntry")
        return workflow(deps).submit(
          actor,
          {
            docType: "HR_EXPENSE",
            docId: id,
            docNo: before.number + " · " + before.title,
            projectId: b.projectId,
            amount: before.amount_paise ?? 0,
          },
          key,
        );
      const flow = db
        .prepare(
          "SELECT status FROM wf_instances WHERE company_id=? AND doc_type='HR_EXPENSE' AND doc_id=? AND deleted_at IS NULL",
        )
        .get(args[0], id);
      check(
        !flow || flow.status === "RETURNED",
        409,
        "Submitted record locked",
      );
      if (flow)
        check(
          b.title === before.title &&
            (b.amountPaise ?? null) === before.amount_paise,
          422,
          "Keep the submitted title and amount",
        );
    }
    const values = fields(db, args, kind, b, own);
    if (before) {
      db.prepare(
        "UPDATE hr_personnel_entries SET person_code=?,title=?,details=?,event_on=?,until_on=?,amount_paise=?,cycle=?,updated_at=?,updated_by=?,version=version+1 WHERE company_id=? AND id=?",
      ).run(...values, new Date().toISOString(), actor.userId, args[0], id);
    } else {
      const input = JSON.stringify([...args, kind, ...values]);
      const old = db
        .prepare(
          "SELECT id,version,creation_input FROM hr_personnel_entries WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(args[0], actor.userId, key);
      if (old) {
        check(old.creation_input === input, 409, "Key already used");
        return { id: old.id, version: old.version };
      }
      id = randomUUID();
      const number = personal(kind)
        ? issueNumber(db, {
            companyId: args[0],
            projectId: args[1],
            actor,
            series: "EXP",
            requestKey: id,
          })
        : null;
      db.prepare(
        `INSERT INTO hr_personnel_entries(id,company_id,project_id,kind,number,person_code,title,details,event_on,until_on,amount_paise,cycle,request_key,creation_input,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(id, ...args, kind, number, ...values, key, input, ...stamp(actor));
    }
    recordChange(db, actor, "hr_personnel_entries", id, before);
    return { id, version: before ? before.version + 1 : 1 };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
