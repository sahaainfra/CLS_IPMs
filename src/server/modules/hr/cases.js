import { randomUUID } from "node:crypto";
import { casePages, caseForms, actions } from "../../../shared/hrCases.js";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { validProject } from "../../../shared/numbering.js";
import { guard, scope } from "./staff.js";
import { profile } from "./punches.js";
import { parseQuery, date } from "./validators.js";
import { stamp, recordChange } from "./repository.js";

const manage = "hr.cases.manage",
  self = "hr.self.request";
const editRight = (k) =>
  ["policy", "discipline", "complaint"].includes(k) ? manage : self;
const stored = (k) =>
  ({
    exits: "exit",
    separation: "exit",
    clearance: "exit",
    grievances: "grievance",
    complaint: "grievance",
    mine: "discipline",
  })[k] || k;
export const caseRoutes = casePages.flatMap(([k, path, right]) => {
  const url = "/" + path,
    routes = [["get", url, "case:" + k, right]];
  if (caseForms.includes(k))
    routes.push(
      ["post", url, "case:" + k + ":create", editRight(k)],
      ["put", url + "/:id", "case:" + k + ":edit", editRight(k)],
    );
  if (actions[k])
    routes.push([
      "post",
      url + "/:id/" + actions[k],
      "case:" + k + ":" + actions[k],
      editRight(k),
    ]);
  return routes;
});
// SQLite lower() only folds ASCII. Match the same Unicode text as the UI.
const registered = new WeakSet();
function registerSearch(db) {
  if (registered.has(db)) return;
  db.function("hr_case_contains", { deterministic: true }, (text, q) =>
    Number(text.toLowerCase().includes(q)),
  );
  registered.add(db);
}
function expenses(analysis) {
  const source = ` FROM hr_personnel_entries e
 JOIN json_each(?) site ON site.key=e.project_id
 JOIN wf_instances w ON w.company_id=e.company_id AND w.doc_id=e.id AND w.doc_type='HR_EXPENSE' AND w.deleted_at IS NULL
 JOIN hr_people p ON p.company_id=e.company_id AND p.project_id=e.project_id AND p.code=e.person_code
 WHERE e.company_id=? AND e.deleted_at IS NULL AND p.deleted_at IS NULL`;
  if (analysis)
    return `SELECT e.project_id AS project,e.title,w.status AS state,COUNT(*) AS count,SUM(e.amount_paise) AS amountPaise
      ${source} AND e.kind='claim' GROUP BY e.project_id,e.title,w.status`;
  return `SELECT e.project_id AS project,e.updated_at AS updated,e.id,e.title,e.details,e.event_on AS day,
    e.amount_paise AS amountPaise,e.number,p.name,w.status AS state,e.kind${source}`;
}
function caseSource(k, args, user) {
  let sql = `SELECT c.project_id AS project,c.updated_at AS updated,c.id,c.created_by AS creator,c.version,c.title,
 c.details,c.event_on AS day,c.response,c.person_code AS person,p.name,c.kind,c.state,w.status AS flow
 FROM hr_cases c JOIN json_each(?) site ON site.key=c.project_id
 LEFT JOIN hr_people p ON p.company_id=c.company_id AND p.project_id=c.project_id AND p.code=c.person_code
 LEFT JOIN wf_instances w ON w.company_id=c.company_id AND w.doc_id=c.id AND w.doc_type='HR_EXIT' AND w.deleted_at IS NULL
 WHERE c.company_id=? AND c.deleted_at IS NULL AND c.kind=?`;
  args.push(stored(k));
  const own = "c.person_code=json_extract(site.value,'$.person')";
  if (k === "mine" || k === "clearance") {
    sql +=
      " AND " +
      own +
      (k === "mine" ? " AND c.state<>'Draft'" : " AND w.status='APPROVED'");
  } else if (k === "exit" || k === "grievance") {
    sql += " AND c.created_by=? AND " + own;
    args.push(user);
  } else if (stored(k) === "grievance") {
    sql += ` AND CASE WHEN json_extract(site.value,'$.manager')
      THEN c.state<>'Draft' OR c.created_by=? ELSE c.created_by=? AND ${own} END`;
    args.push(user, user);
  } else if (stored(k) === "exit") sql += " AND w.id IS NOT NULL";
  return sql;
}
export function readCases(deps, actor, action, query) {
  const { db } = deps,
    k = action.split(":")[1],
    right = casePages.find(([key]) => key === k)[2];
  guard(deps, actor, right);
  const q = parseQuery(query),
    projects = scope(db, actor, q.projectId, right),
    access = new Map();
  for (const site of projects) {
    const args = [actor.companyId, site.code],
      manager = can(actor, manage, { projectId: site.code }),
      own = profile(db, args, actor.userId);
    access.set(site.code, { site, manager, person: own?.person });
    site.editable =
      caseForms.includes(k) && (editRight(k) === manage ? manager : !!own);
    if (k === "discipline")
      site.people = db
        .prepare(
          "SELECT code,name FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY name",
        )
        .all(...args);
  }
  // Scope, ownership and draft visibility apply before counting or paging.
  const sites = Object.fromEntries(
    [...access].map(([code, { manager, person }]) => [
      code,
      { manager, person },
    ]),
  );
  const args = [JSON.stringify(sites), actor.companyId];
  const analysis = k === "analysis";
  const source =
    analysis || k === "review"
      ? expenses(analysis)
      : caseSource(k, args, actor.userId);
  let from = " FROM (" + source + ") x WHERE 1";
  if (q.id) {
    check(!analysis, 404, "Record not found");
    from += " AND x.id=?";
    args.push(q.id);
  }
  if (q.q) {
    registerSearch(db);
    const fields = analysis
      ? "title,NULL,NULL,NULL,state"
      : k === "review"
        ? "title,details,number,name,state"
        : "title,details,NULL,name,state";
    from += ` AND hr_case_contains(concat_ws(' ',${fields
      .split(",")
      .map((f) => "coalesce(" + f + ",'')")
      .join(",")},(SELECT value FROM json_each(?) WHERE key=x.project)),?)`;
    args.push(
      JSON.stringify(Object.fromEntries(projects.map((p) => [p.code, p.name]))),
      q.q,
    );
  }
  const total = db.prepare("SELECT count(*) AS n" + from).get(...args).n;
  if (q.id) check(total, 404, "Record not found");
  const size = q.size;
  const page = Math.min(q.page, Math.max(1, Math.ceil(total / size)));
  let prefix = "";
  let order = analysis ? "project,title,state" : "project,updated DESC,id";
  if (q.sort) {
    // Keep the original locale ordering without loading private case details.
    const titles = db
      .prepare("SELECT DISTINCT title" + from)
      .all(...args)
      .map((r) => r.title)
      .sort((a, b) => a.localeCompare(b));
    prefix = "WITH ranks AS MATERIALIZED (SELECT value,key FROM json_each(?)) ";
    order = "(SELECT key FROM ranks WHERE value=x.title)," + order;
    args.unshift(JSON.stringify(titles));
  }
  const rows = db
    .prepare(
      prefix + "SELECT x.*" + from + " ORDER BY " + order + " LIMIT ? OFFSET ?",
    )
    .all(...args, size, (page - 1) * size);
  for (const r of rows) {
    const { site, manager } = access.get(r.project);
    delete r.updated;
    const author = r.creator === actor.userId;
    delete r.creator;
    r.editable =
      site.editable &&
      (k === "policy" ||
        (author && r.state === "Draft" && (!r.flow || r.flow === "RETURNED")));
    if (
      (k === "exit" && r.editable && !r.flow) ||
      (k === "grievance" && r.editable) ||
      (k === "discipline" && r.editable) ||
      (k === "mine" && r.state === "Issued") ||
      (k === "complaint" && manager && !author && r.state === "Open") ||
      (k === "clearance" && r.state !== "Cleared")
    )
      r.action = actions[k];
    if (r.flow && r.state !== "Cleared")
      r.state = k === "clearance" ? "Pending" : r.flow;
  }
  return {
    data: { projects, rows, total, page, size },
    page: { total, page, size },
  };
}
const note = (v) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= 1500;
export function writeCase(deps, actor, action, b, key, id) {
  const { db } = deps,
    [, k, op] = action.split(":"),
    right = editRight(k);
  guard(deps, actor, right);
  check(
    validProject(b?.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  scope(db, actor, b.projectId, right);
  const args = [actor.companyId, b.projectId],
    own = profile(db, args, actor.userId);
  if (right === self)
    check(
      own && (!b.person || b.person === own.person),
      403,
      "Employee link required",
    );
  function persist() {
    let before;
    if (op !== "create") {
      check(
        valid(id) && Number.isSafeInteger(b.version) && b.version > 0,
        422,
        "Version required",
      );
      before = db
        .prepare(
          "SELECT * FROM hr_cases WHERE company_id=? AND project_id=? AND kind=? AND id=? AND deleted_at IS NULL",
        )
        .get(...args, stored(k), id);
      check(before, 404, "Record not found");
      if (right === self)
        check(before.person_code === own.person, 404, "Record not found");
      if (["exit", "grievance", "discipline"].includes(k))
        check(before.created_by === actor.userId, 403, "Access denied");
      if (op === "resolve")
        check(
          before.created_by !== actor.userId,
          403,
          "Independent reviewer required",
        );
      check(before.version === b.version, 409, "Record changed");
      const flow =
        k === "exit" || k === "clearance"
          ? db
              .prepare(
                "SELECT status FROM wf_instances WHERE company_id=? AND doc_id=? AND doc_type='HR_EXIT' AND deleted_at IS NULL",
              )
              .get(args[0], id)
          : null;
      if (k === "exit" && op === "submit")
        return workflow(deps).submit(
          actor,
          {
            docType: "HR_EXIT",
            docId: id,
            projectId: b.projectId,
            amount: 0,
            docNo: "Exit · " + before.title + " · " + id.slice(0, 8),
          },
          key,
        );
      if (op !== "edit") {
        const [from, to] = {
          submit: ["Draft", "Open"],
          issue: ["Draft", "Issued"],
          resolve: ["Open", "Resolved"],
          respond: ["Issued", "Responded"],
          complete: ["Draft", "Cleared"],
        }[op];
        if (k === "clearance")
          check(flow?.status === "APPROVED", 409, "Approval required");
        check(before.state === from, 409, "Record locked");
        const needsNote = ["resolve", "respond", "complete"].includes(op);
        if (needsNote) check(note(b.response), 422, "Enter a note");
        db.prepare(
          "UPDATE hr_cases SET response=?,state=?,version=version+1,updated_at=?,updated_by=? WHERE company_id=? AND id=?",
        ).run(
          needsNote ? b.response.trim() : null,
          to,
          new Date().toISOString(),
          actor.userId,
          args[0],
          id,
        );
      } else
        check(
          (!flow || flow.status === "RETURNED") &&
            ["Draft", "Active"].includes(before.state),
          409,
          "Record locked",
        );
    }
    if (op === "edit" || op === "create") {
      const person =
        k === "policy" ? null : k === "discipline" ? b.person : own.person;
      if (k === "discipline")
        check(
          valid(person) &&
            db
              .prepare(
                "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
              )
              .get(...args, person),
          422,
          "Select a project employee",
        );
      const title = k === "exit" ? own.employee : b.title;
      check(
        valid(title) && note(b.details) && date(b.day),
        422,
        "Check the fields and date",
      );
      const fields = [person, title.trim(), b.details.trim(), b.day];
      if (before)
        db.prepare(
          "UPDATE hr_cases SET person_code=?,title=?,details=?,event_on=?,updated_at=?,updated_by=?,version=version+1 WHERE company_id=? AND id=?",
        ).run(...fields, new Date().toISOString(), actor.userId, args[0], id);
      else {
        const input = JSON.stringify([...args, k, ...fields]);
        const prior = db
          .prepare(
            "SELECT id,version,creation_input FROM hr_cases WHERE company_id=? AND created_by=? AND request_key=?",
          )
          .get(args[0], actor.userId, key);
        if (prior) {
          check(prior.creation_input === input, 409, "Key already used");
          return { id: prior.id, version: prior.version };
        }
        id = randomUUID();
        db.prepare(
          "INSERT INTO hr_cases(id,company_id,project_id,kind,person_code,title,details,event_on,state,request_key,creation_input,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ).run(
          id,
          ...args,
          k,
          ...fields,
          k === "policy" ? "Active" : "Draft",
          key,
          input,
          ...stamp(actor),
        );
      }
    }
    recordChange(db, actor, "hr_cases", id, before);
    return { id, version: (before?.version ?? 0) + 1 };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
