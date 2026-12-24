import { randomUUID } from "node:crypto";
import { transaction } from "../../platform/db/index.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { validProject } from "../../../shared/numbering.js";
import { check, valid } from "../eng/validators.js";
import { guard, scope, paginate, view } from "./staff.js";
import { configure } from "./attendance.js";
import { recordChange, stamp } from "./repository.js";
import { date, parseQuery } from "./validators.js";
import { profile, latestDay, now } from "./punches.js";
import { requestSql } from "./requests.js";
import { requireLeaveOpen } from "./periods.js";
import { calendarFor, eachDay } from "../core/calendar.js";

export const leaveRoutes = [
  ...["my", "approvals", "calendar", "balances", "types", "year-end"].map(
    (k) => ["get", "/leave/" + k, "leave-" + k, view],
  ),
  ["post", "/leave/types", "rule-create", configure],
  ["put", "/leave/types/:id", "rule-edit", configure],
  ["post", "/leave/types/:id/submit", "rule-submit", configure],
  ["post", "/leave/types/:id/off-days", "rule-off-days", configure],
  ["post", "/leave/year-end", "year-submit", configure],
];
const ruleSql = `SELECT r.id,r.name,r.version,r.effective_year AS year,r.entitlement_milli AS entitlementMilli,r.cap_milli AS capMilli,r.count_off_days AS countOffDays,w.id AS instanceId,coalesce(w.status,'DRAFT') AS state
 FROM hr_leave_rules r LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_id=r.id AND w.doc_type='HR_LEAVE_RULE' AND w.deleted_at IS NULL
 WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL`;
const closeSql = `SELECT c.id,c.leave_year AS year,w.id AS instanceId,w.status AS state FROM hr_leave_closures c JOIN wf_instances w ON w.company_id=c.company_id AND w.doc_id=c.id AND w.doc_type='HR_LEAVE_CLOSE' AND w.deleted_at IS NULL WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL`;
const typeKey = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/\s+leave$/, "");
const yearOk = (y) => Number.isInteger(y) && y >= 1000 && y <= 9999;
const days = (start, end) =>
  (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
// A submitted leave keeps the days it counted. Leave from before the company
// calendar has no such list and counts every day, as it did then.
const countedDays = (r, from = r.start, to = r.end) => {
  const start = r.start < from ? from : r.start,
    end = r.end > to ? to : r.end;
  return r.countedOn
    ? JSON.parse(r.countedOn).filter((d) => d >= start && d <= end).length
    : days(start, end);
};
// The days of a leave that will count: working days, or every day when HR has
// switched on "Count weekly offs and company holidays inside a leave".
export function leaveDates(deps, args, { start, end, leaveType }) {
  const { db } = deps;
  const rule = db
    .prepare(
      ruleSql +
        " AND w.status='APPROVED' AND r.effective_year<=? ORDER BY r.effective_year DESC",
    )
    .all(...args, Number(start.slice(0, 4)))
    .find((r) => typeKey(r.name) === typeKey(leaveType ?? ""));
  return rule?.countOffDays
    ? eachDay(start, end)
    : calendarFor(deps, args[0]).workDates({ project: args[1] }, start, end);
}
function requests(db, args) {
  return db
    .prepare(requestSql + " AND r.kind='leave' ORDER BY r.start_on,r.id")
    .all(...args);
}
export function balances(db, args, year) {
  const frozen = db
    .prepare(
      `SELECT b.person_code AS person,p.name,r.id AS ruleId,r.name AS leaveType,r.entitlement_milli AS entitlementMilli,b.opening_milli AS openingMilli,b.used_milli AS usedMilli,b.carry_milli AS carryMilli,
 b.opening_milli+r.entitlement_milli-b.used_milli AS remainingMilli
 FROM hr_leave_carry b JOIN hr_leave_closures c ON c.id=b.closure_id JOIN hr_leave_rules r ON r.id=b.rule_id
 JOIN hr_people p ON p.company_id=b.company_id AND p.project_id=b.project_id AND p.code=b.person_code
 JOIN wf_instances w ON w.doc_type='HR_LEAVE_CLOSE' AND w.doc_id=c.id AND w.company_id=c.company_id AND w.status IN ('SUBMITTED','RETURNED','APPROVED') AND w.deleted_at IS NULL
 WHERE b.company_id=? AND b.project_id=? AND c.leave_year=? AND b.deleted_at IS NULL ORDER BY b.person_code,r.name`,
    )
    .all(...args, year);
  if (frozen.length) return { rows: frozen, pending: 0, unmatched: 0 };
  const rules = new Map();
  for (const rule of db
    .prepare(
      ruleSql +
        " AND w.status='APPROVED' AND r.effective_year<=? ORDER BY r.effective_year",
    )
    .all(...args, year))
    rules.set(typeKey(rule.name), rule);
  const people = db
    .prepare(
      "SELECT code,name FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY code",
    )
    .all(...args);
  const carry = db
    .prepare(
      `SELECT b.person_code AS person,r.name,b.carry_milli AS amount FROM hr_leave_carry b JOIN hr_leave_closures c ON c.id=b.closure_id JOIN hr_leave_rules r ON r.id=b.rule_id
 JOIN wf_instances w ON w.doc_type='HR_LEAVE_CLOSE' AND w.doc_id=c.id AND w.company_id=c.company_id AND w.status='APPROVED' AND w.deleted_at IS NULL
 WHERE b.company_id=? AND b.project_id=? AND c.leave_year=? AND b.deleted_at IS NULL`,
    )
    .all(...args, year - 1);
  const start = year + "-01-01",
    end = year + "-12-31";
  const entries = requests(db, args).filter(
    (r) =>
      r.start <= end &&
      r.end >= start &&
      ["APPROVED", "SUBMITTED", "RETURNED"].includes(r.state),
  );
  const rows = [];
  for (const p of people)
    for (const [key, rule] of rules) {
      const openingMilli =
        carry.find((c) => c.person === p.code && typeKey(c.name) === key)
          ?.amount ?? 0;
      const usedMilli = entries
        .filter(
          (r) =>
            r.person === p.code &&
            r.state === "APPROVED" &&
            typeKey(r.leaveType) === key,
        )
        .reduce((sum, r) => sum + 1000 * countedDays(r, start, end), 0);
      const remainingMilli = openingMilli + rule.entitlementMilli - usedMilli;
      rows.push({
        person: p.code,
        name: p.name,
        ruleId: rule.id,
        leaveType: rule.name,
        entitlementMilli: rule.entitlementMilli,
        openingMilli,
        usedMilli,
        remainingMilli,
        carryMilli: Math.min(rule.capMilli, Math.max(0, remainingMilli)),
      });
    }
  return {
    rows,
    pending: entries.filter((r) => r.state !== "APPROVED").length,
    unmatched: entries.filter(
      (r) => r.state === "APPROVED" && !rules.has(typeKey(r.leaveType)),
    ).length,
  };
}
function closePreview(db, args, year) {
  const latest = db
    .prepare(
      closeSql + " AND c.leave_year=? ORDER BY c.created_at DESC LIMIT 1",
    )
    .get(...args, year);
  const { rows, pending, unmatched } = balances(db, args, year);
  const reviewing = db
    .prepare(
      closeSql + " AND c.leave_year<? AND w.status IN ('SUBMITTED','RETURNED')",
    )
    .get(...args, year);
  const later = db
    .prepare(
      closeSql +
        " AND c.leave_year>? AND w.status IN ('APPROVED','SUBMITTED','RETURNED')",
    )
    .get(...args, year);
  const total = rows.reduce((n, r) => n + r.carryMilli, 0);
  return {
    rows,
    info: {
      state: "OPEN",
      ...latest,
      year,
      pending,
      unmatched,
      later: !!later,
      reviewing: !!reviewing,
      total,
      employees: new Set(rows.map((r) => r.person)).size,
      canSubmit:
        !!rows.length &&
        !pending &&
        !unmatched &&
        !later &&
        !reviewing &&
        (!latest || ["REJECTED", "WITHDRAWN"].includes(latest.state)),
    },
  };
}
export function readLeave(deps, actor, action, query) {
  guard(deps, actor, view);
  const { db } = deps,
    params = parseQuery(query),
    projects = scope(db, actor, params.projectId, view);
  const base =
    projects
      .map((p) => latestDay(db, [actor.companyId, p.code]))
      .filter(Boolean)
      .sort()
      .at(-1) || now().day;
  const year = query.year || base.slice(0, 4),
    month = query.month || base.slice(0, 7);
  check(
    typeof year === "string" &&
      /^\d{4}$/.test(year) &&
      yearOk(+year) &&
      typeof month === "string" &&
      date(month + "-01"),
    422,
    "Invalid calendar period",
  );
  const rows = [];
  for (const p of projects) {
    const args = [actor.companyId, p.code];
    p.editable = can(actor, configure, { projectId: p.code });
    let items;
    if (action === "leave-types")
      items = db
        .prepare(ruleSql + " ORDER BY r.name,r.effective_year DESC")
        .all(...args);
    else if (action === "leave-balances")
      items = balances(db, args, +year).rows;
    else if (action === "leave-year-end")
      items = [{ name: p.name, ...closePreview(db, args, +year).info }];
    else {
      const personal =
        action === "leave-my" ? profile(db, args, actor.userId)?.person : null;
      items = requests(db, args)
        .filter((r) => {
          if (action === "leave-my") return r.person === personal;
          if (action === "leave-approvals") return !!r.instanceId;
          return (
            ["APPROVED", "SUBMITTED"].includes(r.state) &&
            r.start.slice(0, 7) <= month &&
            r.end.slice(0, 7) >= month
          );
        })
        .map((r) => ({
          id: r.id,
          docId: r.docId,
          instanceId: r.instanceId,
          person: r.person,
          name: r.name,
          number: r.number,
          start: r.start,
          end: r.end,
          days: r.instanceId
            ? countedDays(r)
            : leaveDates(deps, args, r).length,
          leaveType: r.leaveType,
          state: r.state,
          reviewer: r.reviewer,
          ...(action === "leave-calendar" ? {} : { reason: r.reason }),
        }));
    }
    for (const item of items)
      if (
        [
          item.person,
          item.name,
          item.number,
          item.leaveType,
          item.state,
          p.code,
          p.name,
        ]
          .join(" ")
          .toLowerCase()
          .includes(params.q)
      )
        rows.push({ ...item, project: p.code, editable: p.editable });
  }
  if (params.sort) rows.sort((a, b) => a.name.localeCompare(b.name));
  else if (action === "leave-calendar")
    rows.sort((a, b) => a.start.localeCompare(b.start));
  if (query.id) {
    const item = rows.find((r) => r.id === query.id || r.number === query.id);
    check(item, 404, "Leave record not found");
    return paginate([item], params, { projects, month, year });
  }
  return paginate(rows, params, { projects, month, year });
}
function fields(b) {
  const { year, entitlementMilli, capMilli } = b;
  check(
    valid(b.name) && b.name.length <= 60 && yearOk(year),
    422,
    "Enter a type and year",
  );
  check(
    Number.isInteger(entitlementMilli) &&
      entitlementMilli > 0 &&
      entitlementMilli <= 366000 &&
      Number.isInteger(capMilli) &&
      capMilli >= 0 &&
      capMilli <= entitlementMilli,
    422,
    "Check entitlement and cap",
  );
  check(
    b.countOffDays === undefined || typeof b.countOffDays === "boolean",
    422,
    "Choose on or off",
  );
  return [
    b.name.trim(),
    year,
    entitlementMilli,
    capMilli,
    Number(b.countOffDays === true),
  ];
}
function submitClose(deps, actor, args, b, key) {
  const { db } = deps,
    { year } = b;
  check(yearOk(year), 422, "Invalid year");
  const prior = db
    .prepare(
      "SELECT id,project_id,leave_year FROM hr_leave_closures WHERE company_id=? AND created_by=? AND request_key=?",
    )
    .get(args[0], actor.userId, key);
  const id = prior?.id || randomUUID();
  if (prior)
    check(
      prior.project_id === args[1] && prior.leave_year === year,
      409,
      "Key already used",
    );
  else {
    const { rows, info } = closePreview(db, args, year);
    check(info.canSubmit, 409, "Review leave before closing");
    db.prepare(
      "INSERT INTO hr_leave_closures(id,company_id,project_id,leave_year,request_key,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?)",
    ).run(id, ...args, year, key, ...stamp(actor));
    recordChange(db, actor, "hr_leave_closures", id);
    const insert = db.prepare(
      "INSERT INTO hr_leave_carry(id,company_id,project_id,closure_id,rule_id,person_code,opening_milli,used_milli,carry_milli,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    for (const r of rows) {
      const rowId = randomUUID();
      insert.run(
        rowId,
        ...args,
        id,
        r.ruleId,
        r.person,
        r.openingMilli,
        r.usedMilli,
        r.carryMilli,
        ...stamp(actor),
      );
      recordChange(db, actor, "hr_leave_carry", rowId);
    }
  }
  return workflow(deps).submit(
    actor,
    {
      docId: id,
      docType: "HR_LEAVE_CLOSE",
      docNo: args[1] + " · " + year,
      projectId: args[1],
      amount: 0,
    },
    key,
  );
}
export function writeLeave(deps, actor, action, b, key, id) {
  guard(deps, actor, view);
  guard(deps, actor, configure);
  check(
    validProject(b?.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  const { db } = deps,
    args = [actor.companyId, b.projectId];
  for (const right of [view, configure]) scope(db, actor, b.projectId, right);
  function persist() {
    if (action === "year-submit") return submitClose(deps, actor, args, b, key);
    const create = action === "rule-create";
    let before;
    if (!create) {
      check(
        valid(id) && Number.isSafeInteger(b.version) && b.version > 0,
        422,
        "Version required",
      );
      before = db
        .prepare(
          "SELECT * FROM hr_leave_rules WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
        )
        .get(...args, id);
      check(before, 404, "Rule not found");
      check(before.version === b.version, 409, "Record changed");
      // The setting is for later requests, so an approved type may take it too.
      if (action === "rule-off-days") {
        check(typeof b.countOffDays === "boolean", 422, "Choose on or off");
        db.prepare(
          "UPDATE hr_leave_rules SET count_off_days=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
        ).run(
          Number(b.countOffDays),
          new Date().toISOString(),
          actor.userId,
          id,
          args[0],
        );
        recordChange(db, actor, "hr_leave_rules", id, before);
        return { id, version: b.version + 1 };
      }
      if (action === "rule-submit")
        return workflow(deps).submit(
          actor,
          {
            docType: "HR_LEAVE_RULE",
            docId: id,
            docNo: before.name + " · " + before.effective_year,
            projectId: b.projectId,
            amount: 0,
          },
          key,
        );
      check(
        !db
          .prepare(
            "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='HR_LEAVE_RULE' AND doc_id=?",
          )
          .get(args[0], id),
        409,
        "Submitted record locked",
      );
    }
    const values = fields(b),
      raw = JSON.stringify([b.projectId, ...values]);
    if (create) {
      const prior = db
        .prepare(
          "SELECT id,creation_input FROM hr_leave_rules WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(args[0], actor.userId, key);
      if (prior) {
        check(prior.creation_input === raw, 409, "Key already used");
        return { id: prior.id, version: 1 };
      }
      id = randomUUID();
    }
    requireLeaveOpen(db, args, b.year, 9999);
    const others = db
      .prepare(
        ruleSql +
          " AND r.id<>? AND r.effective_year=? AND coalesce(w.status,'DRAFT') NOT IN ('WITHDRAWN','REJECTED')",
      )
      .all(...args, id, b.year);
    check(
      !others.some((r) => typeKey(r.name) === typeKey(values[0])),
      409,
      "Rule already exists",
    );
    if (create)
      db.prepare(
        "INSERT INTO hr_leave_rules(id,company_id,project_id,name,effective_year,entitlement_milli,cap_milli,count_off_days,request_key,creation_input,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(id, ...args, ...values, key, raw, ...stamp(actor));
    else
      db.prepare(
        "UPDATE hr_leave_rules SET name=?,effective_year=?,entitlement_milli=?,cap_milli=?,count_off_days=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
      ).run(...values, new Date().toISOString(), actor.userId, id, args[0]);
    recordChange(db, actor, "hr_leave_rules", id, before);
    return { id, version: create ? 1 : b.version + 1 };
  }
  return db.isTransaction ? persist() : transaction(db, persist);
}
