import { buildHome } from "../../platform/widgets/home.js";
import { store, today, instant, offset } from "../updates/store.js";
import { projects, board } from "./requisitions.js";
import { list } from "./backups.js";
import { projectWarnings } from "./projectBackups.js";
import { lastAuditCheck } from "./auditCheck.js";
import { todayIST } from "../../../shared/today.js";
const metrics = new Map();
export function observe(deps, req, res, next) {
  const start = Date.now(),
    c = req.actor?.companyId;
  if (c)
    res.once("finish", () => {
      const ms = Date.now() - start;
      if (res.statusCode < 500 && ms < 2000) return;
      const day = today(deps),
        old = metrics.get(c),
        events = old?.day === day ? old.events : [];
      events.push({
        route: req.route?.path || "API",
        status: res.statusCode,
        ms,
      });
      metrics.set(c, { day, events: events.slice(-500) });
    });
  next();
}
export function home(deps, a, q) {
  const s = store(deps, a),
    day = today(deps),
    at = instant(deps),
    c = s.c;
  const it = "/admin/it-requisitions",
    backups = "/admin/backups";
  const users = s.all(
    "SELECT u.id,u.name,u.login,u.created_at,u.locked_until,u.requisition_id,u.demo,max(l.created_at) last FROM iam_users u LEFT JOIN core_audit l ON l.company_id=u.company_id AND l.record_id=u.id AND l.entity='iam_security' AND json_extract(l.after_json,'$.event')='session' WHERE u.company_id=? AND u.deleted_at IS NULL GROUP BY u.id",
    c,
  );
  const roles = s.all(
    "SELECT u.name,r.role_code,r.expires_on,r.project_id FROM iam_assignments r JOIN iam_users u ON r.user_id=u.id AND r.company_id=u.company_id WHERE r.company_id=? AND r.deleted_at IS NULL AND u.deleted_at IS NULL AND (r.expires_on IS NULL OR r.expires_on>=?)",
    c,
    day,
  );
  const failures = s.all(
    "SELECT u.name,l.created_at FROM core_audit l JOIN iam_users u ON u.id=l.record_id AND l.company_id=u.company_id WHERE l.company_id=? AND l.entity='iam_security' AND json_extract(l.after_json,'$.event') IN ('failed','lock') AND date(l.created_at,'+330 minutes')=?",
    c,
    day,
  );
  const rows = board(deps, a, q.projectId).rows,
    open = rows.filter((r) => ["IT", "Management"].includes(r.state));
  const b = list(deps, a),
    available = b.history.filter((r) => !r.purged_at);
  const groups = [],
    tiles = [];
  function group(name, entries, link = "") {
    const items = Object.entries(entries).map(([key, records]) => {
      const lines = records.map((r) =>
        typeof r === "string"
          ? r
          : r.number
            ? r.number + " · " + r.title + " · " + r.age + " d"
            : [
                r.name,
                r.login,
                r.role_code,
                r.project_id,
                r.expires_on,
                r.created_at,
              ]
                .filter(Boolean)
                .join(" · "),
      );
      const value = lines.length;
      if (name === "IT requisitions")
        tiles.push({
          key,
          label: key,
          value,
          link: it,
          formula: key + " · IT requisitions in selected projects",
        });
      return { key, lines, value };
    });
    groups.push({ name, items, link });
  }
  group(
    "IT requisitions",
    {
      "Waiting management": open.filter((r) => r.state === "Management"),
      "Waiting IT": open.filter((r) => r.state === "IT"),
      "Done today": rows.filter(
        (r) =>
          r.state === "Done" &&
          new Date(r.updated_at).toLocaleDateString("en-CA", {
            timeZone: "Asia/Kolkata",
          }) === day,
      ),
      Overdue: open.filter((r) => r.due_on < day),
    },
    it,
  );
  group("Users", {
    Active: users,
    "New this month": users.filter((r) =>
      todayIST(r.created_at).startsWith(day.slice(0, 7)),
    ),
    "Leavers to remove": open.filter((r) => r.details.exit),
    "Dormant 30 days": users.filter(
      (r) => todayIST(r.last || r.created_at) <= offset(day, -30),
    ),
    "No requisition": users.filter((r) => !r.requisition_id && !r.demo),
  });
  group("Access", {
    "High-risk roles": roles.filter((r) =>
      ["DIR", "CFO", "ITADMIN", "SUPERADMIN", "ITADM", "SYSADM", "PD"].includes(
        r.role_code,
      ),
    ),
    "Ending this week": roles.filter(
      (r) => r.expires_on && r.expires_on <= offset(day, 7),
    ),
    "Emergency overrides": [],
  });
  const desc = (r) =>
    [r.created_at, r.state, (r.bytes || 0) + " B", r.failure]
      .filter(Boolean)
      .join(" · ");
  group(
    "Backups",
    {
      "Last monthly": available
        .filter((r) => r.cadence === "monthly")
        .slice(0, 1)
        .map(desc),
      "Last weekly": available
        .filter((r) => r.cadence === "weekly")
        .slice(0, 1)
        .map(desc),
      "Next due": Object.entries(b.next).map(
        ([k, d]) => k + " · " + d + " " + b.schedule.params.time,
      ),
      "Projects without a monthly backup": projectWarnings(deps, a).map(
        (m) => m.code + " · " + m.due,
      ),
      Failed: available.filter((r) => r.state === "Failed").map(desc),
      "Storage used": [
        available.reduce((v, r) => v + (r.bytes || 0), 0) + " B × 2",
      ],
    },
    backups,
  );
  const checked = lastAuditCheck(s);
  group("Security", {
    "Last audit check": checked ? [checked.day] : [],
    "Audit record check failed": checked && !checked.ok ? [checked.day] : [],
    "Sign-in failures": failures,
    Locked: users.filter((r) => r.locked_until > Date.parse(at)),
    "Devices waiting": open.filter((r) => r.kind_detail === "device"),
    "Factor resets": rows.filter(
      (r) => r.kind_detail === "factor" && r.state === "Done",
    ),
  });
  const m = metrics.get(c),
    events = m?.day === day ? m.events : [];
  const migration = s.one("SELECT count(*) n,max(id) id FROM core_migrations");
  group("System", {
    Version: [process.version + " · " + migration.n + " · " + migration.id],
    "Errors today": events
      .filter((e) => e.status >= 500)
      .map((e) => e.route + " · " + e.status),
    "Slow pages": events
      .filter((e) => e.ms >= 2000)
      .map((e) => e.route + " · " + e.ms + " ms"),
  });
  group(
    "Changes waiting",
    {
      "Settings and options": s
        .all(
          "SELECT doc_no FROM wf_instances WHERE company_id=? AND status='SUBMITTED' AND (doc_type LIKE '%POLICY' OR doc_type LIKE '%SETUP%' OR doc_type LIKE '%FLAG%')",
          c,
        )
        .map((r) => r.doc_no),
    },
    "/work/approvals",
  );
  group(
    "MIS close",
    {
      Period: s
        .all(
          "SELECT period,state FROM mis_periods WHERE company_id=? ORDER BY period DESC LIMIT 12",
          c,
        )
        .map((r) => r.period + " · " + r.state),
    },
    "/mis-close",
  );
  return buildHome(a, {
    deps,
    module: "admin",
    projectId: q.projectId || "all",
    sections: {
      permission: "admin.super.view",
      clock: deps.clock,
      projects: projects(s),
      tiles,
      work: [],
      extra: { groups, warning: b.warning },
    },
  });
}
