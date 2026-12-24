import { randomUUID, createHash } from "node:crypto";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { can } from "../../platform/authz/index.js";
import { validProject } from "../../../shared/numbering.js";
import { developmentPages, documents } from "../../../shared/hrDevelopment.js";
import { guard, scope, paginate, view } from "./staff.js";
import { check, valid } from "../eng/validators.js";
import { date, parseQuery } from "./validators.js";
import { recordChange, stamp, licenceId, people } from "./repository.js";
import { profile, latestDay, now } from "./punches.js";
import { approvedEntries } from "./periods.js";

const team = "hr.employee.team.view",
  training = "hr.training.manage",
  performance = "hr.performance.manage",
  self = "hr.self.request";
const personal = (k) => ["profile", "letters"].includes(k);
const right = (k) =>
  k === "cards" ? "hr.worker.view" : k === "team" ? team : view;
const manage = (k) =>
  personal(k)
    ? self
    : ["goal", "appraisal"].includes(k)
      ? performance
      : training;
export const developmentRoutes = developmentPages.flatMap(([kind, path]) => {
  const route = "/" + path;
  const list = [["get", route, kind + ":list", right(kind)]];
  if (documents.includes(kind) || kind === "certificates") {
    list.push(
      ["post", route, kind + ":create", manage(kind)],
      ["put", route + "/:id", kind + ":edit", manage(kind)],
    );
    if (documents.includes(kind) && kind !== "session")
      list.push([
        "post",
        route + "/:id/submit",
        kind + ":submit",
        manage(kind),
      ]);
  }
  if (kind === "session")
    list.push([
      "put",
      route + "/:id/attendance",
      "session:attendance",
      training,
    ]);
  if (kind === "goal")
    list.push(["put", route + "/:id/progress", "goal:progress", performance]);
  return list;
});
const docsSql = `SELECT d.id,d.kind,d.version,d.title,d.details,d.requested_value AS value,d.event_on AS day,d.person_code AS person,p.name,d.mandatory,d.course_id AS course,d.target_milli AS targetMilli,d.achieved_milli AS achievedMilli,
 w.id AS instanceId,w.submitted_by AS maker,coalesce(w.status,'DRAFT') AS state
 FROM hr_staff_documents d LEFT JOIN hr_people p ON p.company_id=d.company_id AND p.project_id=d.project_id AND p.code=d.person_code AND p.deleted_at IS NULL
 LEFT JOIN wf_instances w ON w.company_id=d.company_id AND w.doc_type='HR_STAFF_DOC' AND w.doc_id=d.id AND w.deleted_at IS NULL
 WHERE d.company_id=? AND d.project_id=? AND d.deleted_at IS NULL`;
const readDocs = (db, args, k) =>
  db
    .prepare(docsSql + " AND d.kind=? ORDER BY d.created_at DESC,d.id")
    .all(...args, k);
function attendance(db, args, person) {
  if (!person) return [];
  const marks = db
    .prepare(
      `SELECT a.work_day AS day,a.present,min(CASE WHEN e.direction='in' THEN substr(e.punched_at,12,5) END) AS arrival,max(CASE WHEN e.direction='out' THEN substr(e.punched_at,12,5) END) AS departure FROM hr_attendance a LEFT JOIN hr_punches e ON e.company_id=a.company_id AND e.project_id=a.project_id AND e.person_code=a.person_code AND e.work_day=a.work_day AND e.deleted_at IS NULL WHERE a.company_id=? AND a.project_id=? AND a.person_code=? AND a.deleted_at IS NULL GROUP BY a.work_day,a.present ORDER BY a.work_day DESC`,
    )
    .all(...args, person);
  if (!marks.length) return [];
  const changes = approvedEntries(
    db,
    args,
    marks.at(-1).day,
    marks[0].day,
  ).filter((r) => r.person === person);
  return marks.map((r) => {
    const entries = changes.filter((e) => e.day <= r.day && e.until >= r.day);
    const fix = entries.find((e) => e.kind === "regularisation");
    return {
      id: r.day,
      title: r.day,
      arrival: fix?.arrival || r.arrival,
      departure: fix?.departure || r.departure,
      state: entries.some((e) => e.kind === "leave")
        ? "On leave"
        : r.present
          ? "Present"
          : "Absent",
    };
  });
}
function roster(db, args, workers = false) {
  return people(db, ...args, workers, "")
    .filter((r) => (workers ? r.kind !== "Staff" : true))
    .map((r) => ({
      id: r.id,
      person: r.id,
      name: r.name,
      title: r.name,
      details: r.waiting
        ? "Waiting for approval"
        : r.trade || r.designation || "Without designation",
      state: workers
        ? r.docs["ID proof"]
        : r.present === null
          ? "Unmarked"
          : r.present
            ? "Present"
            : "Absent",
      category: r.kind,
    }));
}
function trainingRows(db, args, k, site, selected) {
  const day = latestDay(db, args) || now().day;
  if (k === "certificates")
    return db
      .prepare(
        `SELECT e.id,e.version,p.name,p.code AS person,e.document_name AS title,e.expires_on AS day FROM hr_expiries e JOIN hr_people p ON p.company_id=e.company_id AND p.project_id=e.project_id AND p.code=e.person_code AND p.deleted_at IS NULL WHERE e.company_id=? AND e.project_id=? AND e.category='certificate' AND e.deleted_at IS NULL ORDER BY e.expires_on`,
      )
      .all(...args)
      .map((r) => ({
        ...r,
        id: licenceId(r.id),
        state:
          r.day < day
            ? "Expired"
            : Date.parse(r.day) - Date.parse(day) <= 30 * 86400000
              ? "Due"
              : "Valid",
      }));
  const courses = readDocs(db, args, "course").filter(
    (c) => c.state === "APPROVED",
  );
  if (k === "session")
    site.courses = courses.map(({ id, title }) => ({ id, title }));
  const bookings = db
    .prepare(
      `SELECT a.id,a.session_id AS session,a.person_code AS person,p.name,a.outcome AS state,a.proficiency AS skill,d.title,d.event_on AS day,d.details,d.course_id AS course FROM hr_training_attendance a JOIN hr_staff_documents d ON d.company_id=a.company_id AND d.project_id=a.project_id AND d.id=a.session_id AND d.deleted_at IS NULL JOIN hr_people p ON p.company_id=a.company_id AND p.project_id=a.project_id AND p.code=a.person_code AND p.deleted_at IS NULL WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL ORDER BY d.event_on DESC,p.code`,
    )
    .all(...args);
  if (k === "mine") return bookings.filter((r) => r.person === site.person);
  if (k === "skills") return bookings.filter((r) => r.state === "Completed");
  if (k === "compliance") {
    const required = db
      .prepare(
        "SELECT count(*) AS n FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL",
      )
      .get(...args).n;
    return courses
      .filter((c) => c.mandatory)
      .map((c) => {
        const completed = new Set(
          bookings
            .filter((b) => b.course === c.id && b.state === "Completed")
            .map((b) => b.person),
        ).size;
        return {
          id: c.id,
          title: c.title,
          completed,
          required,
          pending: required - completed,
          state: required === completed ? "Completed" : "Pending",
        };
      });
  }
  const sessions = readDocs(db, args, "session").map((r) => {
    const attendees = bookings.filter((b) => b.session === r.id);
    const completed = attendees.filter((b) => b.state === "Completed").length;
    return {
      ...r,
      completed,
      total: attendees.length,
      state:
        completed && completed === attendees.length
          ? "Completed"
          : r.day < day
            ? "Past"
            : "Scheduled",
      ...(k === "session" ? { attendees } : {}),
    };
  });
  const old = db
    .prepare(
      "SELECT code AS id,title,reference AS details,due_on AS day,quantity_milli AS quantity FROM hr_work WHERE company_id=? AND project_id=? AND kind='induction' AND deleted_at IS NULL",
    )
    .all(...args)
    .map((r) => ({
      ...r,
      legacy: true,
      state: "Recorded",
      total: r.quantity / 1000,
    }));
  return [...sessions, ...old]
    .filter((r) => !selected || r.id === selected)
    .sort((a, b) => a.day.localeCompare(b.day));
}
export function readDevelopment(deps, actor, action, query) {
  const k = action.split(":")[0],
    { db } = deps,
    permission = right(k);
  guard(deps, actor, permission);
  const params = parseQuery(query),
    projects = scope(db, actor, params.projectId, permission);
  let rows = [];
  for (const site of projects) {
    const args = [actor.companyId, site.code],
      own = profile(db, args, actor.userId);
    site.person = own?.person;
    site.employee = own?.employee;
    site.editable =
      can(actor, manage(k), { projectId: site.code }) &&
      (!personal(k) || !!site.person);
    if (
      ["session", "appraisal", "certificates", "goal"].includes(k) &&
      site.editable
    )
      site.people = roster(db, args).map(({ id, name }) => ({ id, name }));
    let items;
    if (k === "cards" || k === "team") items = roster(db, args, k === "cards");
    else if (k === "history") items = attendance(db, args, site.person);
    else if (k === "self" || personal(k)) {
      const kinds = k === "self" ? ["profile", "letters"] : [k];
      items = kinds
        .flatMap((type) => readDocs(db, args, type))
        .filter((r) => r.person === site.person);
    } else if (
      [
        "calendar",
        "session",
        "skills",
        "mine",
        "compliance",
        "certificates",
      ].includes(k)
    )
      items = trainingRows(db, args, k, site, params.id);
    else {
      const type =
        k === "reviews"
          ? "appraisal"
          : ["teamGoals", "performance"].includes(k)
            ? "goal"
            : k;
      items = readDocs(db, args, type)
        .filter((r) => {
          if (type === "course") return site.editable || r.state === "APPROVED";
          if (k === "performance") return r.person === site.person;
          if (k === "teamGoals") return r.state === "APPROVED";
          return site.editable || r.person === site.person;
        })
        .map((r) => ({
          ...r,
          progress: r.targetMilli
            ? Math.round((100 * r.achievedMilli) / r.targetMilli)
            : null,
        }));
    }
    if (k === "team") {
      // Resolve the current reviewer's assignments through the shared protocol.
      const assigned = new Set(
        workflow(deps)
          .homeItems(actor, "waiting", site.code)
          .filter((task) => task.docType === "HR_STAFF_DOC")
          .map((task) => task.docId),
      );
      if (assigned.size) {
        const waiting = db
          .prepare(docsSql + " AND w.status='SUBMITTED'")
          .all(...args)
          .filter((r) => assigned.has(r.id));
        items = [...waiting, ...items];
      }
    }
    for (const r of items)
      if (
        (!params.id || params.id === r.id) &&
        [
          r.title,
          r.name,
          r.person,
          r.details,
          r.state,
          r.skill,
          site.code,
          site.name,
        ]
          .join(" ")
          .toLowerCase()
          .includes(params.q)
      )
        rows.push({
          ...r,
          project: site.code,
          editable: site.editable && !r.legacy,
        });
  }
  if (params.sort) rows.sort((a, b) => a.title.localeCompare(b.title));
  else if (k === "calendar") rows.sort((a, b) => a.day.localeCompare(b.day));
  if (params.id) check(rows.length, 404, "Record not found");
  for (const r of rows) {
    r.canRevise = r.state === "RETURNED" && r.maker === actor.userId;
    delete r.maker;
  }
  const company =
    k === "cards"
      ? db
          .prepare("SELECT name FROM core_companies WHERE id=?")
          .get(actor.companyId).name
      : undefined;
  return paginate(rows, params, { projects, company });
}
const quantity = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 999999999;
function staff(db, args, code) {
  check(
    valid(code) &&
      db
        .prepare(
          "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
        )
        .get(...args, code),
    422,
    "Select a project employee",
  );
  return code;
}
function fields(db, args, k, b, person) {
  const title =
    k === "session"
      ? db
          .prepare(
            docsSql + " AND d.kind='course' AND d.id=? AND w.status='APPROVED'",
          )
          .get(...args, valid(b.course) ? b.course : "")?.title
      : b.title;
  check(
    valid(title) && title.length <= 80 && valid(b.details),
    422,
    "Check title and details",
  );
  const dated = ["session", "letters", "goal"].includes(k);
  if (dated) check(date(b.day), 422, "Invalid date");
  if (k === "profile") check(valid(b.value), 422, "Requested value required");
  if (k === "course")
    check(
      typeof b.mandatory === "boolean",
      422,
      "Choose a training requirement",
    );
  if (k === "goal")
    check(
      quantity(b.targetMilli) && b.targetMilli > 0 && quantity(b.achievedMilli),
      422,
      "Check target and achievement",
    );
  return [
    personal(k)
      ? person
      : ["appraisal", "goal"].includes(k)
        ? staff(db, args, b.person)
        : null,
    title.trim(),
    b.details.trim(),
    k === "profile" ? b.value.trim() : null,
    dated ? b.day : null,
    k === "session" ? b.course : null,
    k === "course" ? Number(b.mandatory) : null,
    k === "goal" ? b.targetMilli : null,
    k === "goal" ? b.achievedMilli : null,
  ];
}
function certificate(db, actor, args, b, key, id) {
  const person = staff(db, args, b.person);
  check(
    date(b.day) && valid(b.title) && b.title.length <= 80,
    422,
    "Check certificate details",
  );
  const title = b.title.trim();
  const raw = id
    ? Buffer.from(id, "base64url").toString()
    : createHash("sha256")
        .update(
          JSON.stringify(["certificate", actor.companyId, actor.userId, key]),
        )
        .digest("hex");
  const old = db
    .prepare(
      "SELECT * FROM hr_expiries WHERE id=? AND company_id=? AND category='certificate' AND deleted_at IS NULL",
    )
    .get(raw, args[0]);
  if (id) {
    check(
      old && old.project_id === args[1] && licenceId(raw) === id,
      404,
      "Certificate not found",
    );
    check(old.version === b.version, 409, "Record changed");
  } else if (old) {
    check(
      old.project_id === args[1] &&
        old.person_code === person &&
        old.document_name === title &&
        old.expires_on === b.day,
      409,
      "Key already used",
    );
    return { id: licenceId(raw), version: old.version };
  }
  check(
    !db
      .prepare(
        "SELECT 1 FROM hr_expiries WHERE company_id=? AND project_id=? AND category='certificate' AND person_code=? AND lower(document_name)=lower(?) AND id<>? AND deleted_at IS NULL",
      )
      .get(...args, person, title, raw),
    409,
    "Certificate already exists",
  );
  if (id)
    db.prepare(
      "UPDATE hr_expiries SET person_code=?,document_name=?,expires_on=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
    ).run(
      person,
      title,
      b.day,
      new Date().toISOString(),
      actor.userId,
      raw,
      args[0],
    );
  else
    db.prepare(
      "INSERT INTO hr_expiries(id,company_id,project_id,category,person_code,document_name,expires_on,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,'certificate',?,?,?,?,?,?,?)",
    ).run(raw, ...args, person, title, b.day, ...stamp(actor));
  recordChange(db, actor, "hr_expiries", raw, old);
  return { id: licenceId(raw), version: old ? old.version + 1 : 1 };
}
function recordTraining(db, actor, args, b, id) {
  const person = staff(db, args, b.person);
  const { outcome, skill } = b;
  check(
    ["Booked", "Completed", "Absent"].includes(outcome) &&
      (outcome !== "Completed" ||
        ["Basic", "Intermediate", "Advanced"].includes(skill)),
    422,
    "Check training outcome",
  );
  const level = outcome === "Completed" ? skill : null;
  const old = db
    .prepare(
      "SELECT * FROM hr_training_attendance WHERE company_id=? AND project_id=? AND session_id=? AND person_code=?",
    )
    .get(...args, id, person);
  const rowId = old?.id || randomUUID();
  if (old)
    db.prepare(
      "UPDATE hr_training_attendance SET outcome=?,proficiency=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
    ).run(
      outcome,
      level,
      new Date().toISOString(),
      actor.userId,
      rowId,
      args[0],
    );
  else
    db.prepare(
      "INSERT INTO hr_training_attendance(id,company_id,project_id,session_id,person_code,outcome,proficiency,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    ).run(rowId, ...args, id, person, outcome, level, ...stamp(actor));
  recordChange(db, actor, "hr_training_attendance", rowId, old);
}
export function writeDevelopment(deps, actor, action, b, key, id) {
  const [k, op] = action.split(":"),
    { db } = deps;
  for (const permission of [view, manage(k)]) guard(deps, actor, permission);
  check(
    validProject(b?.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  const args = [actor.companyId, b.projectId];
  for (const permission of [view, manage(k)])
    scope(db, actor, b.projectId, permission);
  const own = profile(db, args, actor.userId)?.person;
  if (personal(k))
    check(
      own && (!b.person || b.person === own),
      403,
      "Employee link required",
    );
  if (op !== "create")
    check(
      valid(id) && Number.isSafeInteger(b.version) && b.version > 0,
      422,
      "Version required",
    );
  function persist() {
    if (k === "certificates") return certificate(db, actor, args, b, key, id);
    let before;
    const update = [new Date().toISOString(), actor.userId, id, args[0]];
    if (id) {
      before = db
        .prepare(
          "SELECT * FROM hr_staff_documents WHERE company_id=? AND project_id=? AND kind=? AND id=? AND deleted_at IS NULL",
        )
        .get(...args, k, id);
      check(
        before && (!personal(k) || before.person_code === own),
        404,
        "Record not found",
      );
      check(before.version === b.version, 409, "Record changed");
      if (op === "submit")
        return workflow(deps).submit(
          actor,
          {
            docId: id,
            docType: "HR_STAFF_DOC",
            docNo: k + " · " + before.title,
            projectId: b.projectId,
            amount: 0,
          },
          key,
        );
      const flow = db
        .prepare(
          "SELECT status,submitted_by FROM wf_instances WHERE company_id=? AND doc_type='HR_STAFF_DOC' AND doc_id=? AND deleted_at IS NULL",
        )
        .get(args[0], id);
      if (op === "progress") {
        check(flow?.status === "APPROVED", 409, "Approve the goal first");
        check(quantity(b.achievedMilli), 422, "Check target and achievement");
        db.prepare(
          "UPDATE hr_staff_documents SET achieved_milli=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(b.achievedMilli, ...update);
      } else if (op === "attendance") {
        recordTraining(db, actor, args, b, id);
        db.prepare(
          "UPDATE hr_staff_documents SET updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(...update);
      } else {
        check(
          !flow ||
            (flow.status === "RETURNED" && flow.submitted_by === actor.userId),
          409,
          "Submitted record locked",
        );
        if (flow)
          check(b.title === before.title, 422, "Keep the submitted title");
        const values = fields(db, args, k, b, own);
        if (k === "session" && before.course_id !== b.course)
          check(
            !db
              .prepare(
                "SELECT 1 FROM hr_training_attendance WHERE session_id=?",
              )
              .get(id),
            409,
            "Session has participants",
          );
        db.prepare(
          "UPDATE hr_staff_documents SET person_code=?,title=?,details=?,requested_value=?,event_on=?,course_id=?,mandatory=?,target_milli=?,achieved_milli=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(...values, ...update);
      }
    } else {
      const values = fields(db, args, k, b, own),
        raw = JSON.stringify([...args, k, ...values]);
      const old = db
        .prepare(
          "SELECT id,version,creation_input FROM hr_staff_documents WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(args[0], actor.userId, key);
      if (old) {
        check(old.creation_input === raw, 409, "Key already used");
        return { id: old.id, version: old.version };
      }
      id = randomUUID();
      db.prepare(
        "INSERT INTO hr_staff_documents(id,company_id,project_id,kind,person_code,title,details,requested_value,event_on,course_id,mandatory,target_milli,achieved_milli,request_key,creation_input,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(id, ...args, k, ...values, key, raw, ...stamp(actor));
    }
    recordChange(db, actor, "hr_staff_documents", id, before);
    return { id, version: before ? before.version + 1 : 1 };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
