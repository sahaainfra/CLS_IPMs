import { staffLink, choices, duties, propose } from "../updates/cover.js";
import { store } from "../updates/store.js";
import { requireLeaveOpen } from "./periods.js";
import { randomUUID } from "node:crypto";
import { transaction } from "../../platform/db/index.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { issueNumber } from "../core/numbering/index.js";
import { validProject } from "../../../shared/numbering.js";
import { check, valid } from "../eng/validators.js";
import { guard, scope, paginate, view, manage } from "./staff.js";
import { configure, clock } from "./attendance.js";
import { recordChange, stamp } from "./repository.js";
import { date, parseQuery } from "./validators.js";
import { anomalies, latestDay, markPresent, now, workDay } from "./punches.js";
import { periodState, requireOpen, requestSource } from "./periods.js";
import { leaveDates } from "./leave.js";

const attendance = "att.register.view";
const readRight = (kind) => (kind === "leave" ? view : attendance);
const docType = (kind) => (kind === "leave" ? "HR_WORK" : "HR_REQUEST");
export const requestRoutes = [
  ...["regularisation", "overtime", "leave"].flatMap((k) => [
    ["get", "/" + k, k, readRight(k)],
    ["get", "/" + k + "/:id", k, readRight(k)],
    ["post", "/" + k, k + ":create", manage],
    ["put", "/" + k + "/:id", k + ":edit", configure],
    ["post", "/" + k + "/:id/submit", k + ":submit", configure],
  ]),
  ["get", "/approvals", "approvals", attendance],
  ["get", "/periods", "periods", attendance],
  ["post", "/periods", "periods:change", manage],
];
export const requestSql = `SELECT r.id,r.doc_id AS docId,r.kind,r.number,r.version,r.project_id AS project,r.person_code AS person,p.name,
 r.start_on AS start,r.end_on AS end,r.reason,r.corrected_in AS arrival,r.corrected_out AS departure,
 r.hours_milli AS hoursMilli,r.leave_type AS leaveType,r.counted_on AS countedOn,w.id AS instanceId,(SELECT t.role FROM wf_tasks t WHERE t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL LIMIT 1) AS reviewer,coalesce(w.status,'DRAFT') AS state
 FROM ${requestSource} r JOIN hr_people p ON p.company_id=r.company_id AND p.project_id=r.project_id AND p.code=r.person_code AND p.deleted_at IS NULL
 LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type=CASE WHEN r.kind='leave' THEN 'HR_WORK' ELSE 'HR_REQUEST' END AND w.doc_id=r.doc_id AND w.deleted_at IS NULL
 WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL`;
function periodInfo(db, args, month) {
  const state = periodState(db, args, month);
  const instant = now();
  const missing = anomalies(
    db,
    args,
    workDay(db, args, instant.day, instant.time),
  ).filter(
    (r) => r.workDay.startsWith(month) && r.label === "Missing out punch",
  ).length;
  const pending = db
    .prepare(
      requestSql +
        " AND substr(r.start_on,1,7)<=? AND substr(r.end_on,1,7)>=? AND w.status IN ('SUBMITTED','RETURNED')",
    )
    .all(...args, month, month).length;
  const marks = db
    .prepare(
      "SELECT count(*) AS n FROM hr_attendance WHERE company_id=? AND project_id=? AND work_day LIKE ? AND deleted_at IS NULL",
    )
    .get(...args, month + "-%").n;
  return {
    ...state,
    missing,
    pending,
    marks,
    canLock: !!marks && !missing && !pending,
  };
}
const validMonth = (m) => typeof m === "string" && date(m + "-01");
export function readRequests(deps, actor, kind, query, id) {
  const right = readRight(kind);
  guard(deps, actor, right);
  const { db } = deps,
    params = parseQuery(query),
    projects = scope(db, actor, params.projectId, right);
  const rows = [],
    employees = [];
  let month = query.month ?? "";
  check(month === "" || validMonth(month), 422, "Invalid month");
  if (kind === "periods" && !month)
    month = (
      projects
        .map((p) => latestDay(db, [actor.companyId, p.code]))
        .filter(Boolean)
        .sort()
        .at(-1) || now().day
    ).slice(0, 7);
  for (const p of projects) {
    const args = [actor.companyId, p.code];
    p.editable = can(actor, configure, { projectId: p.code });
    p.create = p.editable && can(actor, manage, { projectId: p.code });
    if (kind === "periods") {
      rows.push({ ...p, ...periodInfo(db, args, month) });
      continue;
    }
    if (kind !== "approvals" && p.editable)
      employees.push(
        ...db
          .prepare(
            "SELECT project_id AS project,code,name FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY code",
          )
          .all(...args),
      );
    const items =
      kind === "approvals"
        ? db
            .prepare(
              requestSql +
                " AND r.kind<>'leave' ORDER BY r.updated_at DESC,r.id",
            )
            .all(...args)
        : db
            .prepare(
              requestSql + " AND r.kind=? ORDER BY r.updated_at DESC,r.id",
            )
            .all(...args, kind);
    for (const r of items)
      rows.push({
        ...r,
        docType: docType(r.kind),
        editable: p.editable && r.id === r.docId && !r.instanceId,
      });
  }
  if (kind === "leave" && store(deps, actor).option("hr.opt.leave_cover")) {
    for (const e of employees) {
      const id = staffLink(deps, actor, e.project, e.code);
      if (!id) continue;
      e.handover = store(deps, actor).option("hr.opt.handover_note");
      e.choices = choices(deps, actor, e.project, id);
      e.moves = duties(deps, actor, e.project, id).map(({ id, title }) => ({
        id,
        title,
      }));
    }
    for (const r of rows)
      r.cover = db
        .prepare(
          "SELECT substitute,state,notes FROM hr_covers WHERE company_id=? AND request_id=? AND state<>'Cancelled'",
        )
        .get(actor.companyId, r.id);
  }
  const extra = { projects, employees, month };
  if (kind === "leave" && store(deps, actor).option("wf.opt.submit_checklist"))
    extra.checklist = db
      .prepare(
        "SELECT item FROM wf_submit_checklists WHERE (company_id IS NULL OR company_id=?) AND doc_type='HR_WORK' AND from_paise=0 AND mandatory=1 AND deleted_at IS NULL",
      )
      .all(actor.companyId);
  if (id) {
    const item = rows.find((r) => r.id === id);
    check(item, 404, "Request not found");
    return { data: { ...extra, item } };
  }
  const filtered = rows.filter((r) =>
    [r.name, r.number, r.person, r.kind, r.state, r.start, r.reason, r.project]
      .join(" ")
      .toLowerCase()
      .includes(params.q),
  );
  if (params.sort) filtered.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(filtered, params, extra);
}
function fields(db, args, kind, b) {
  const { person, start, reason } = b,
    end = kind === "leave" ? b.end : start;
  check(
    valid(person) &&
      db
        .prepare(
          "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
        )
        .get(...args, person),
    422,
    "Unknown staff code",
  );
  check(
    date(start) && date(end) && end >= start,
    422,
    "End date must be on or after the start date.",
  );
  check(valid(reason), 422, "Reason required");
  const values = {
    person,
    start,
    end,
    reason: reason.trim(),
    arrival: null,
    departure: null,
    hoursMilli: null,
    leaveType: null,
  };
  if (kind === "regularisation") {
    check(clock(b.arrival) !== clock(b.departure), 422, "Times must differ");
    values.arrival = b.arrival;
    values.departure = b.departure;
  } else if (kind === "overtime") {
    check(
      Number.isSafeInteger(b.hoursMilli) &&
        b.hoursMilli > 0 &&
        b.hoursMilli <= 24000,
      422,
      "Invalid overtime hours",
    );
    values.hoursMilli = b.hoursMilli;
  } else {
    check(
      valid(b.leaveType) && b.leaveType.length <= 60,
      422,
      "Leave type required",
    );
    values.leaveType = b.leaveType.trim();
  }
  return values;
}
function changePeriod(db, actor, args, b, key) {
  const { month, locked, version } = b;
  check(
    validMonth(month) &&
      typeof locked === "boolean" &&
      Number.isSafeInteger(version) &&
      version >= 0,
    422,
    "Invalid period",
  );
  const prior = db
    .prepare(
      "SELECT * FROM hr_period_events WHERE company_id=? AND created_by=? AND request_key=?",
    )
    .get(actor.companyId, actor.userId, key);
  if (prior) {
    check(
      prior.project_id === args[1] &&
        prior.period === month &&
        !!prior.locked === locked &&
        prior.version === version + 1,
      409,
      "Key already used",
    );
    return { id: prior.id, version: prior.version };
  }
  const state = periodInfo(db, args, month);
  check(
    version === state.version && !!state.locked !== locked,
    409,
    "Period changed",
  );
  check(!locked || state.canLock, 409, "Review attendance before locking");
  const id = randomUUID();
  db.prepare(
    "INSERT INTO hr_period_events(id,company_id,project_id,period,locked,request_key,version,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
  ).run(id, ...args, month, Number(locked), key, version + 1, ...stamp(actor));
  recordChange(db, actor, "hr_period_events", id);
  return { id, version: version + 1 };
}
function submit(deps, actor, args, r, key) {
  const { db } = deps;
  const [companyId, projectId] = args;
  if (!r.instanceId) {
    requireOpen(db, args, r.start, r.end);
    check(
      !db
        .prepare(
          requestSql +
            " AND r.id<>? AND r.person_code=? AND r.kind=? AND r.start_on<=? AND r.end_on>=? AND w.status IN ('SUBMITTED','RETURNED','APPROVED')",
        )
        .get(...args, r.id, r.person, r.kind, r.end, r.start),
      409,
      "Overlapping request",
    );
    if (r.kind === "leave") {
      const counted = leaveDates(deps, args, r),
        days = counted.length;
      check(days, 422, "No working day in these dates");
      const before = db
        .prepare("SELECT * FROM hr_requests WHERE id=? AND company_id=?")
        .get(r.id, companyId);
      db.prepare(
        "UPDATE hr_requests SET counted_on=?,updated_at=?,updated_by=? WHERE id=? AND company_id=?",
      ).run(
        JSON.stringify(counted),
        new Date().toISOString(),
        actor.userId,
        r.id,
        companyId,
      );
      recordChange(db, actor, "hr_requests", r.id, before);
      db.prepare(
        `INSERT INTO hr_work(id,company_id,project_id,code,number,title,reference,kind,due_on,owner_code,subject_code,start_on,end_on,quantity_milli,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,'leave',?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        r.id,
        companyId,
        projectId,
        r.number,
        r.number,
        r.leaveType + " · " + r.name,
        r.start + " – " + r.end,
        r.start,
        r.person,
        r.person,
        r.start,
        r.end,
        days * 1000,
        ...stamp(actor),
      );
      recordChange(db, actor, "hr_work", r.id);
    }
  }
  return workflow(deps).submit(
    actor,
    {
      docType: docType(r.kind),
      docId: r.id,
      docNo: r.number,
      projectId,
      amount: 0,
    },
    key,
  );
}
export function applyRequest({ db }, actor, d) {
  if (!["APPROVED", "SUBMITTED"].includes(d.status)) return;
  const args = [d.company_id, d.project_id];
  const r = db.prepare(requestSql + " AND r.doc_id=?").get(...args, d.doc_id);
  if (!r) return;
  if (r.kind === "leave")
    requireLeaveOpen(db, args, +r.start.slice(0, 4), +r.end.slice(0, 4));
  requireOpen(db, args, r.start, r.end);
  if (r.kind === "regularisation" && d.status === "APPROVED")
    markPresent(db, actor, args, r.person, r.start);
}
export function writeRequest(deps, actor, action, b, key, id) {
  const [kind, op] = action.split(":");
  const right = readRight(kind);
  const permissions = [
    right,
    configure,
    ...(["create", "change"].includes(op) ? [manage] : []),
  ];
  for (const permission of permissions) guard(deps, actor, permission);
  check(
    validProject(b?.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  const { db } = deps,
    args = [actor.companyId, b.projectId];
  for (const permission of permissions)
    scope(db, actor, b.projectId, permission);
  function persist() {
    if (kind === "periods") return changePeriod(db, actor, args, b, key);
    const create = op === "create";
    if (!create) {
      check(
        valid(id) && Number.isSafeInteger(b.version) && b.version > 0,
        422,
        "Version required",
      );
      const r = db
        .prepare(requestSql + " AND r.kind=? AND r.id=? AND r.id=r.doc_id")
        .get(...args, kind, id);
      check(r, 404, "Request not found");
      check(r.version === b.version, 409, "Record changed");
      if (op === "submit") {
        if (
          r.kind === "leave" &&
          !deps.historicalSeed &&
          store(deps, actor).option("hr.opt.leave_cover") &&
          duties(
            deps,
            actor,
            b.projectId,
            staffLink(deps, actor, b.projectId, r.person),
          ).length
        )
          check(
            db
              .prepare(
                "SELECT 1 FROM hr_covers WHERE company_id=? AND request_id=? AND state IN ('Requested','Accepted')",
              )
              .get(actor.companyId, id),
            422,
            "Name a cover for open work",
          );
        return submit(deps, actor, args, r, key);
      }
      check(!r.instanceId, 409, "Submitted record locked");
      requireOpen(db, args, r.start, r.end);
    }
    const values = fields(db, args, kind, b),
      raw = JSON.stringify([
        kind,
        b.projectId,
        values,
        ...(b.cover
          ? [
              b.cover,
              b.notes,
              Object.entries(b).filter(([k]) => k.startsWith("note-")),
            ]
          : []),
      ]);
    if (create) {
      const prior = db
        .prepare(
          "SELECT id,creation_input FROM hr_requests WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(actor.companyId, actor.userId, key);
      if (prior) {
        check(prior.creation_input === raw, 409, "Key already used");
        return { id: prior.id, version: 1 };
      }
    }
    requireOpen(db, args, values.start, values.end);
    if (kind === "leave")
      requireLeaveOpen(
        db,
        args,
        +values.start.slice(0, 4),
        +values.end.slice(0, 4),
      );
    const data = Object.values(values);
    if (create) {
      id = randomUUID();
      const number = issueNumber(db, {
        companyId: args[0],
        projectId: args[1],
        series: kind === "leave" ? "LEV" : "ATT",
        actor,
        requestKey: id,
      });
      db.prepare(
        `INSERT INTO hr_requests(id,company_id,project_id,kind,number,person_code,start_on,end_on,reason,corrected_in,corrected_out,hours_milli,leave_type,request_key,creation_input,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(id, ...args, kind, number, ...data, key, raw, ...stamp(actor));
      recordChange(db, actor, "hr_requests", id);
    } else {
      const before = db
        .prepare("SELECT * FROM hr_requests WHERE id=? AND company_id=?")
        .get(id, actor.companyId);
      db.prepare(
        "UPDATE hr_requests SET person_code=?,start_on=?,end_on=?,reason=?,corrected_in=?,corrected_out=?,hours_milli=?,leave_type=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
      ).run(
        ...data,
        new Date().toISOString(),
        actor.userId,
        id,
        actor.companyId,
      );
      recordChange(db, actor, "hr_requests", id, before);
    }
    if (kind === "leave" && !deps.historicalSeed)
      propose(
        deps,
        actor,
        b.projectId,
        staffLink(deps, actor, b.projectId, values.person),
        id,
        values.start,
        values.end,
        b,
      );
    return { id, version: create ? 1 : b.version + 1 };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
