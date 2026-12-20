import { randomUUID } from "node:crypto";
import { casePages, caseForms, actions } from "../../../shared/hrCases.js";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { validProject } from "../../../shared/numbering.js";
import { guard, scope, paginate } from "./staff.js";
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
function expenses(db, args, analysis) {
  const source = ` FROM hr_personnel_entries e JOIN wf_instances w ON w.company_id=e.company_id AND w.doc_id=e.id AND w.doc_type='HR_EXPENSE' AND w.deleted_at IS NULL
 JOIN hr_people p ON p.company_id=e.company_id AND p.project_id=e.project_id AND p.code=e.person_code
 WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL AND p.deleted_at IS NULL`;
  if (analysis)
    return db
      .prepare(
        `SELECT e.title,w.status AS state,COUNT(*) AS count,SUM(e.amount_paise) AS amountPaise` +
          source +
          " AND e.kind='claim' GROUP BY e.title,w.status ORDER BY e.title,w.status",
      )
      .all(...args);
  return db
    .prepare(
      `SELECT e.id,e.title,e.details,e.event_on AS day,e.amount_paise AS amountPaise,e.number,p.name,w.status AS state,e.kind` +
        source +
        " ORDER BY e.updated_at DESC,e.id",
    )
    .all(...args);
}
function fetchCases(db, args, actor, k, own, manager) {
  let sql = `SELECT c.id,c.created_by AS creator,c.version,c.title,c.details,c.event_on AS day,c.response,c.person_code AS person,p.name,c.kind,c.state,w.status AS flow
 FROM hr_cases c LEFT JOIN hr_people p ON p.company_id=c.company_id AND p.project_id=c.project_id AND p.code=c.person_code
 LEFT JOIN wf_instances w ON w.company_id=c.company_id AND w.doc_id=c.id AND w.doc_type='HR_EXIT' AND w.deleted_at IS NULL
 WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL AND c.kind=?`;
  const params = [...args, stored(k)];
  if (k === "mine" || k === "clearance") {
    sql +=
      " AND c.person_code=?" +
      (k === "mine" ? " AND c.state<>'Draft'" : " AND w.status='APPROVED'");
    params.push(own?.person ?? null);
  } else if (
    ["exit", "grievance"].includes(k) ||
    (!manager && stored(k) === "grievance")
  ) {
    sql += " AND c.created_by=? AND c.person_code=?";
    params.push(actor.userId, own?.person ?? null);
  } else if (stored(k) === "grievance") {
    sql += " AND (c.state<>'Draft' OR c.created_by=?)";
    params.push(actor.userId);
  } else if (stored(k) === "exit") sql += " AND w.id IS NOT NULL";
  return db.prepare(sql + " ORDER BY c.updated_at DESC,c.id").all(...params);
}
export function readCases(deps, actor, action, query) {
  const { db } = deps,
    k = action.split(":")[1],
    right = casePages.find(([key]) => key === k)[2];
  guard(deps, actor, right);
  const q = parseQuery(query),
    projects = scope(db, actor, q.projectId, right),
    rows = [];
  for (const site of projects) {
    const args = [actor.companyId, site.code],
      manager = can(actor, manage, { projectId: site.code }),
      own = profile(db, args, actor.userId);
    site.editable =
      caseForms.includes(k) && (editRight(k) === manage ? manager : !!own);
    if (k === "discipline")
      site.people = db
        .prepare(
          "SELECT code,name FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY name",
        )
        .all(...args);
    const list = ["review", "analysis"].includes(k)
      ? expenses(db, args, k === "analysis")
      : fetchCases(db, args, actor, k, own, manager);
    for (const r of list) {
      if (q.id && r.id !== q.id) continue;
      if (
        ![r.title, r.details, r.number, r.name, r.state, site.name]
          .join(" ")
          .toLowerCase()
          .includes(q.q)
      )
        continue;
      const author = r.creator === actor.userId;
      delete r.creator;
      r.project = site.code;
      r.editable =
        site.editable &&
        (k === "policy" ||
          (author &&
            r.state === "Draft" &&
            (!r.flow || r.flow === "RETURNED")));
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
      rows.push(r);
    }
  }
  if (q.id) check(rows.length, 404, "Record not found");
  if (q.sort) rows.sort((a, b) => a.title.localeCompare(b.title));
  return paginate(rows, q, { projects });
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
