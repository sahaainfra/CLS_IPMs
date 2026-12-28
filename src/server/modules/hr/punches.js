import { evidence, saveEvidence, fence } from "./evidence.js";
import { requireOpen, approvedEntries } from "./periods.js";
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { check, valid } from "../eng/validators.js";
import { clock, configure } from "./attendance.js";
import { guard, scope, paginate } from "./staff.js";
import { parseQuery, date } from "./validators.js";
import { validProject } from "../../../shared/numbering.js";
import { recordChange, stamp } from "./repository.js";
import { calendarFor } from "../core/calendar.js";

const view = "att.register.view";
const channels = ["punch", "crew-punch", "kiosk"];
export const punchRoutes = [
  ...[...channels, "anomalies", "today", "monthly", "daily"].map((k) => [
    "get",
    "/" + k,
    k,
    view,
  ]),
  ...channels.map((k) => ["post", "/" + k, k, configure]),
];
export function now(instant = new Date()) {
  const timeZone = "Asia/Kolkata";
  return {
    day: instant.toLocaleDateString("en-CA", { timeZone }),
    time: instant.toLocaleTimeString("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}
export function linkPunchProfile(deps, actor, project, user, person, selfie) {
  const { db } = deps;
  guard(deps, actor, configure);
  scope(db, actor, project, configure);
  const id = randomUUID();
  const result = db
    .prepare(
      `INSERT INTO hr_punch_profiles(id,company_id,project_id,user_id,person_code,selfie,created_at,created_by,updated_at,updated_by)
 SELECT ?,p.company_id,p.project_id,u.id,p.code,?,?,?,?,? FROM hr_people p JOIN iam_users u ON u.company_id=p.company_id
 WHERE p.company_id=? AND p.project_id=? AND p.code=? AND p.kind='Staff' AND u.id=? AND p.deleted_at IS NULL AND u.deleted_at IS NULL
 ON CONFLICT(company_id,project_id,user_id) DO NOTHING`,
    )
    .run(
      id,
      Number(selfie),
      ...stamp(actor),
      actor.companyId,
      project,
      person,
      user,
    );
  if (result.changes) recordChange(db, actor, "hr_punch_profiles", id);
}
export function profile(db, args, user) {
  return db
    .prepare(
      `SELECT h.person_code AS person,h.selfie,p.name AS employee FROM hr_punch_profiles h
 JOIN hr_people p ON p.company_id=h.company_id AND p.project_id=h.project_id AND p.code=h.person_code AND p.deleted_at IS NULL
 WHERE h.company_id=? AND h.project_id=? AND h.user_id=? AND h.deleted_at IS NULL`,
    )
    .get(...args, user);
}
function crews(db, args) {
  return db
    .prepare(
      `SELECT coalesce(gang,kind) AS crew,count(*) AS capacity FROM hr_people WHERE company_id=? AND project_id=? AND kind<>'Staff' AND deleted_at IS NULL GROUP BY coalesce(gang,kind) ORDER BY crew`,
    )
    .all(...args);
}
export function latestDay(db, args) {
  return db
    .prepare(
      "SELECT max(work_day) AS day FROM hr_attendance WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    )
    .get(...args).day;
}
function registerRows(db, args, monthly, month, day) {
  const period = monthly ? month : day || latestDay(db, args) || now().day;
  // A company holiday or a weekly off is neither an absence nor loss of pay.
  const calendar = calendarFor({ db }, args[0]),
    at = { project: args[1] };
  const off = monthly
    ? null
    : { HOLIDAY: "Company holiday", WEEKLY_OFF: "Weekly off" }[
        calendar.dayStatus(at, period).status
      ];
  const absences = new Map();
  if (monthly)
    for (const a of db
      .prepare(
        "SELECT person_code AS person,work_day AS day FROM hr_attendance WHERE company_id=? AND project_id=? AND present=0 AND work_day LIKE ? AND deleted_at IS NULL",
      )
      .all(...args, period + "-%"))
      if (calendar.isWorkingDay(at, a.day))
        absences.set(a.person, (absences.get(a.person) ?? 0) + 1);
  return db
    .prepare(
      `SELECT p.code AS person,p.name,coalesce(d.name,p.trade,p.kind) AS designation,? AS period,
 count(a.id) AS recorded,coalesce(sum(a.present),0) AS present
 FROM hr_people p LEFT JOIN iam_designations d ON d.company_id=p.company_id AND d.code=p.designation_code AND d.deleted_at IS NULL
 LEFT JOIN hr_attendance a ON a.company_id=p.company_id AND a.project_id=p.project_id AND a.person_code=p.code AND a.deleted_at IS NULL AND a.work_day LIKE ?
 WHERE p.company_id=? AND p.project_id=? AND p.deleted_at IS NULL
 GROUP BY p.code,p.name,d.name,p.trade,p.kind ORDER BY p.code`,
    )
    .all(period, monthly ? period + "-%" : period, ...args)
    .map((r) => ({
      ...r,
      ...(monthly ? { absent: absences.get(r.person) ?? 0 } : {}),
      label: off
        ? r.present
          ? workedOff
          : off
        : !r.recorded
          ? "Unmarked"
          : monthly
            ? "Recorded"
            : r.present
              ? "Present"
              : "Absent",
    }));
}
const events = `SELECT e.id,(SELECT inside FROM hr_punch_evidence ev WHERE ev.id=e.id AND ev.deleted_at IS NULL) AS inside,e.work_day AS workDay,substr(e.punched_at,1,10) AS day,substr(e.punched_at,12,5) AS time,e.person_code AS person,coalesce(p.name,e.crew) AS name,e.headcount_milli AS headcountMilli,e.direction,e.late
 FROM hr_punches e LEFT JOIN hr_people p ON p.company_id=e.company_id AND p.project_id=e.project_id AND p.code=e.person_code
 WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL`;
// A punch pair can share both timestamps. Preserve insertion order on ties.
const recent =
  " ORDER BY e.work_day DESC,e.punched_at DESC,e.created_at DESC,e.rowid DESC";
export const workedOff = "Worked on a holiday";
export function anomalies(db, args, day) {
  const records = db
    .prepare(events + " AND e.person_code IS NOT NULL" + recent)
    .all(...args);
  const fixed = new Set(
    approvedEntries(db, args, "0001-01-01", "9999-12-31")
      .filter((r) => r.kind === "regularisation")
      .map((r) => r.day + r.person),
  );
  const calendar = calendarFor({ db }, args[0]),
    worked = new Set();
  const seen = new Set(),
    rows = [];
  for (const r of records) {
    const key = r.workDay + r.person;
    // Kept for comp-off or overtime under the company's own rule.
    if (
      !worked.has(key) &&
      !calendar.isWorkingDay({ project: args[1] }, r.workDay)
    ) {
      worked.add(key);
      rows.push({ ...r, label: workedOff });
    }
    if (r.direction === "in" && !fixed.has(key)) {
      if (!seen.has(key) && r.workDay < day)
        rows.push({ ...r, label: "Missing out punch" });
      if (r.late) rows.push({ ...r, label: "Late arrival" });
    }
    seen.add(key);
  }
  return rows;
}
export function readPunches(deps, actor, kind, query) {
  guard(deps, actor, view);
  const params = parseQuery(query),
    { db } = deps,
    instant = now();
  let { month = "" } = query;
  check(
    typeof month === "string" && (!month || date(month + "-01")),
    422,
    "Invalid month",
  );
  const projects = scope(db, actor, params.projectId, view);
  let day = query.day ?? "";
  check(day === "" || date(day), 422, "Invalid attendance date");
  if (kind === "daily" && !day)
    day =
      projects
        .map((p) => latestDay(db, [actor.companyId, p.code]))
        .filter(Boolean)
        .sort()
        .at(-1) || instant.day;
  if (kind === "monthly" && !month)
    month = (
      projects
        .map((p) => latestDay(db, [actor.companyId, p.code]))
        .filter(Boolean)
        .sort()
        .at(-1) || instant.day
    ).slice(0, 7);
  const rows = [];
  for (const site of projects) {
    const args = [actor.companyId, site.code];
    site.editable = can(actor, configure, { projectId: site.code });
    let items;
    if (channels.includes(kind)) {
      if (kind === "crew-punch") site.crews = crews(db, args);
      if (kind === "punch")
        Object.assign(site, profile(db, args, actor.userId), {
          fence: fence(db, args),
        });
      items =
        kind === "punch"
          ? db
              .prepare(events + " AND e.person_code=?" + recent + " LIMIT 5")
              .all(...args, site.person ?? null)
          : db
              .prepare(events + " AND e.channel=?" + recent + " LIMIT 5")
              .all(...args, kind);
      if (
        kind === "punch" &&
        items[0]?.workDay === workDay(db, args, instant.day, instant.time)
      )
        site.previous = items[0];
    } else if (kind === "anomalies")
      items = anomalies(db, args, workDay(db, args, instant.day, instant.time));
    else
      items = registerRows(
        db,
        args,
        kind === "monthly",
        month,
        kind === "daily" ? day : "",
      );
    if (kind === "daily") {
      const entries = approvedEntries(db, args, day, day);
      const punches = db
        .prepare(
          "SELECT person_code AS person,min(CASE WHEN direction='in' THEN punched_at END) AS arrival,max(CASE WHEN direction='out' THEN punched_at END) AS departure FROM hr_punches WHERE company_id=? AND project_id=? AND work_day=? AND deleted_at IS NULL AND person_code IS NOT NULL GROUP BY person_code",
        )
        .all(...args, day);
      for (const r of items) {
        const event = punches.find((e) => e.person === r.person);
        r.arrival = event?.arrival?.slice(11);
        r.departure = event?.departure?.slice(11);
        for (const e of entries.filter((e) => e.person === r.person)) {
          if (e.kind === "leave") r.label = "On leave";
          else if (e.kind === "regularisation") {
            r.arrival = e.arrival;
            r.departure = e.departure;
            r.corrected = true;
          } else r.hoursMilli = e.hoursMilli;
        }
      }
    }
    for (const r of items) {
      if (
        [r.person, r.name, r.designation, r.label, r.day, site.name, site.code]
          .join(" ")
          .toLowerCase()
          .includes(params.q)
      )
        rows.push({ ...r, project: site.code });
    }
  }
  if (params.sort) rows.sort((a, b) => a.name.localeCompare(b.name));
  if (params.group)
    rows.sort((a, b) => a.designation?.localeCompare(b.designation));
  return paginate(
    rows,
    channels.includes(kind)
      ? { ...params, size: rows.length || 1, page: 1 }
      : params,
    {
      projects,
      month,
      choices: channels.includes(kind)
        ? scope(db, actor, "all", view)
        : undefined,
      ...instant,
      day: day || instant.day,
    },
  );
}

export function markPresent(db, actor, args, person, day) {
  const id = [...args, person, day].join(":");
  const before = db
    .prepare(
      "SELECT * FROM hr_attendance WHERE company_id=? AND project_id=? AND person_code=? AND work_day=?",
    )
    .get(...args, person, day);
  if (before?.present && !before.deleted_at) return;
  db.prepare(
    `INSERT INTO hr_attendance(id,company_id,project_id,person_code,work_day,present,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,1,?,?,?,?) ON CONFLICT(company_id,project_id,person_code,work_day) DO UPDATE SET present=1,deleted_at=NULL,updated_at=excluded.updated_at,updated_by=excluded.updated_by,version=hr_attendance.version+1`,
  ).run(id, ...args, person, day, ...stamp(actor));
  recordChange(db, actor, "hr_attendance", before?.id ?? id, before);
}
const rules = ` FROM hr_attendance_rules r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_id=r.id AND w.doc_type='HR_ATTENDANCE' AND w.status='APPROVED' AND w.deleted_at IS NULL WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL`;
function approvedShift(db, args) {
  const shifts = db
    .prepare(
      "SELECT r.starts_at AS start,r.ends_at AS finish" +
        rules +
        " AND r.kind='shifts'",
    )
    .all(...args);
  return shifts.length === 1 ? shifts[0] : null;
}
// An overnight shift belongs to its start date, including the scheduled exit minute.
export function workDay(db, args, day, time) {
  const shift = approvedShift(db, args);
  if (shift && shift.finish < shift.start && time <= shift.finish)
    return new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
  return day;
}
// Flag first arrivals only when the approved project shift is unambiguous.
function lateArrival(db, args, person, day, time) {
  const shift = approvedShift(db, args);
  if (!shift) return false;
  const policy = db
    .prepare(
      "SELECT r.policy_id AS id" +
        rules +
        " AND r.kind='assignments' AND r.person_code=? AND r.effective_from<=? ORDER BY r.effective_from DESC LIMIT 1",
    )
    .get(...args, person, day);
  if (!policy) return false;
  const grace = db
    .prepare("SELECT r.grace_minutes AS grace" + rules + " AND r.id=?")
    .get(...args, policy.id);
  return (
    grace &&
    clock(time) +
      (shift.finish < shift.start && time <= shift.finish ? 1440 : 0) >
      clock(shift.start) + grace.grace
  );
}
export function writePunch(deps, actor, kind, b, key) {
  guard(deps, actor, view);
  guard(deps, actor, configure);
  const { db } = deps;
  check(
    validProject(b?.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and Idempotency-Key required",
  );
  const { projectId, direction } = b,
    args = [actor.companyId, projectId];
  scope(db, actor, projectId, view);
  scope(db, actor, projectId, configure);
  check(["in", "out"].includes(direction), 422, "Invalid direction");
  const self = kind === "punch",
    group = kind === "crew-punch";
  const link = self ? profile(db, args, actor.userId) : null;
  if (self) check(link, 403, "Staff link required");
  const proof = self ? evidence(db, args, link, b) : null;
  const instant = now(),
    phone = proof ? now(new Date(proof.phoneTime)) : null,
    day = self ? phone.day : b.day,
    time = self ? phone.time : b.time;
  check(date(day) && day <= instant.day, 422, "Invalid punch date");
  clock(time);
  check(day < instant.day || time <= instant.time, 422, "Future punch");
  let person = null,
    crew = null,
    count = null;
  if (self) {
    person = link.person;
  } else if (group) {
    crew = b.crew;
    const team = crews(db, args).find((r) => r.crew === crew);
    check(
      team &&
        Number.isInteger(b.headcount) &&
        b.headcount > 0 &&
        b.headcount <= team.capacity,
      422,
      "Invalid crew or headcount",
    );
    count = b.headcount * 1000;
  } else {
    check(
      valid(b.person) &&
        db
          .prepare(
            "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind='Staff' AND deleted_at IS NULL",
          )
          .get(...args, b.person),
      422,
      "Unknown staff code",
    );
    person = b.person;
  }
  const input = JSON.stringify({
    kind,
    projectId,
    direction,
    person,
    crew,
    count,
    ...(self ? { ...proof, inside: undefined } : { day, time }),
  });
  function persist() {
    const replay = db
      .prepare(
        "SELECT id,creation_input FROM hr_punches WHERE company_id=? AND created_by=? AND request_key=?",
      )
      .get(actor.companyId, actor.userId, key);
    if (replay) {
      check(input === replay.creation_input, 409, "Key already used");
      return proof
        ? {
            id: replay.id,
            inside: !!db
              .prepare("SELECT inside FROM hr_punch_evidence WHERE id=?")
              .get(replay.id).inside,
          }
        : { id: replay.id };
    }
    const attendanceDay = workDay(db, args, day, time),
      timestamp = day + "T" + time;
    requireOpen(db, args, attendanceDay);
    const last = db
      .prepare(
        events +
          " AND e.work_day=? AND (e.person_code=? OR e.crew=?)" +
          recent +
          " LIMIT 1",
      )
      .get(...args, attendanceDay, person, crew);
    check(
      (last?.direction === "in" ? "out" : "in") === direction &&
        (!last || last.day + "T" + last.time <= timestamp),
      409,
      "Check punch order and time",
    );
    if (group && last?.direction === "in")
      check(count === last.headcountMilli, 422, "Match the crew size at entry");
    const late =
      person && !last && lateArrival(db, args, person, attendanceDay, time);
    const id = randomUUID();
    db.prepare(
      `INSERT INTO hr_punches(id,company_id,project_id,channel,person_code,crew,headcount_milli,work_day,punched_at,direction,late,request_key,creation_input,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      ...args,
      kind,
      person,
      crew,
      count,
      attendanceDay,
      timestamp,
      direction,
      Number(!!late),
      key,
      input,
      ...stamp(actor),
    );
    recordChange(db, actor, "hr_punches", id);
    if (proof) saveEvidence(deps, actor, id, proof);
    if (person && direction === "in")
      markPresent(db, actor, args, person, attendanceDay);
    return proof ? { id, inside: proof.inside } : { id };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
