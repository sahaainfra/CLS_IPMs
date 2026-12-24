import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { store, instant, today, offset, atomic } from "../updates/store.js";
import { locations, createArchive, verifyArchive, purge } from "./archive.js";
import { active } from "./queue.js";
import { projects, companyAccess } from "./requisitions.js";
const table = "ops_backups",
  requests = "ops_restore_requests";
export const pad = (n) => String(n).padStart(2, "0");
export const month = (day) => day.slice(0, 7);
export const quarter = (day) =>
  day.slice(0, 4) + "-Q" + Math.ceil(Number(day.slice(5, 7)) / 3);
export function time(deps) {
  return new Date(instant(deps))
    .toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata" })
    .slice(0, 5);
}
export function schedule(s) {
  const params = {};
  for (const row of s.all(
    "SELECT settings FROM ops_backup_schedules WHERE company_id IS NULL",
  ))
    Object.assign(params, JSON.parse(row.settings));
  for (const r of s.all(
    "SELECT code,setting_value FROM core_parameters WHERE company_id=? AND state='Live' AND code LIKE 'ops.backup.%' AND deleted_at IS NULL ORDER BY updated_at",
    s.c,
  )) {
    const name = r.code.slice(11);
    if (Object.hasOwn(params, name))
      params[name] = name.endsWith("time")
        ? r.setting_value
        : Number(r.setting_value);
  }
  const target = s.one(
    "SELECT * FROM ops_backup_schedules WHERE company_id=? AND cadence='location'",
    s.c,
  );
  return {
    params,
    target: target?.target,
    monthly: true,
    weekly: s.option("ops.opt.weekly"),
    daily: s.option("ops.opt.daily"),
  };
}
export function setLocation(deps, a, b) {
  const s = store(deps, a);
  check(
    valid(b.target) && Object.hasOwn(deps.config.backupTargets || {}, b.target),
    422,
    "Select storage",
  );
  locations(deps, b.target, randomUUID());
  const old = s.one(
    "SELECT * FROM ops_backup_schedules WHERE company_id=? AND cadence='location'",
    s.c,
  );
  s.save(
    "ops_backup_schedules",
    { cadence: "location", settings: "{}", target: b.target },
    old,
  );
  return { target: b.target };
}
function validSetting(s, code, value) {
  check(valid(code));
  if (["ops.opt.weekly", "ops.opt.daily"].includes(code))
    return check(typeof value === "boolean");
  const name = code.slice(11);
  check(
    code.startsWith("ops.backup.") && Object.hasOwn(schedule(s).params, name),
    422,
    "Protected setting",
  );
  if (name.endsWith("time"))
    return check(
      typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
    );
  check(
    Number.isSafeInteger(value) &&
      (name === "monthly_day"
        ? value >= 1 && value <= 28
        : name === "weekly_day"
          ? value >= 0 && value <= 6
          : value >= 1),
  );
}
export function policy(deps, a, b, key) {
  const s = store(deps, a),
    p = projects(s)[0].code;
  validSetting(s, b.code, b.value);
  const id = s.save("wf_policy_changes", {
    code: b.code,
    setting: JSON.stringify(b.value),
    project_id: p,
  });
  return workflow(deps).submit(
    a,
    {
      docType: "OPS_POLICY",
      docId: id,
      docNo: b.code + " · " + String(b.value),
      projectId: p,
      amount: 0,
    },
    key,
  );
}
export function resolver(deps, op) {
  const isPolicy = op === "OPS_POLICY",
    t = isPolicy ? "wf_policy_changes" : requests;
  return {
    chain: op,
    companyWide: true,
    canView(a, id, p) {
      const s = store(deps, a),
        r = s.find(t, id);
      return (
        r?.project_id === p &&
        (isPolicy ? r.code.startsWith("ops.") : r.operation === op) &&
        companyAccess(s, a, "admin.super.view")
      );
    },
    details(d) {
      const r = store(deps, { companyId: d.company_id }).find(t, d.doc_id);
      return {
        ops: isPolicy
          ? [r.code, r.setting]
          : [r.operation, r.backup_id, r.reason],
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find(t, d.doc_id);
      if (!isPolicy) {
        if (d.status === "APPROVED") {
          const approvals = s.all(
            "SELECT role FROM wf_history WHERE instance_id=? AND cycle=? AND action='approve' ORDER BY ordinal",
            d.id,
            d.cycle,
          );
          check(
            approvals[0]?.role === "SUPERADMIN" &&
              (op === "OPS_DOWNLOAD" || approvals.at(-1)?.role === "DIR"),
            403,
            "Complete the required review",
          );
        }
        s.save(t, { state: d.status }, r);
        return;
      }
      if (d.status !== "APPROVED") return;
      check(
        companyAccess(s, a, "core.misclose.admin"),
        403,
        "Director required",
      );
      const { code } = r,
        value = JSON.parse(r.setting);
      validSetting(s, code, value);
      if (code.startsWith("ops.opt."))
        s.save(
          "ui_options",
          { code, enabled: Number(value) },
          s.one(
            "SELECT * FROM ui_options WHERE company_id=? AND code=?",
            s.c,
            code,
          ),
        );
      else
        for (const p of projects(s))
          s.save(
            "core_parameters",
            {
              code,
              project_id: p.code,
              state: "Live",
              setting_value: String(value),
            },
            s.one(
              "SELECT * FROM core_parameters WHERE company_id=? AND project_id=? AND code=?",
              s.c,
              p.code,
              code,
            ),
          );
    },
  };
}
function history(s) {
  return s.all(
    "SELECT * FROM ops_backups WHERE company_id=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC",
    s.c,
  );
}
export function due(deps, s, plan = schedule(s)) {
  const { params, weekly, daily } = plan,
    day = today(deps),
    clock = time(deps);
  const base = clock >= params.time ? day : offset(day, -1);
  const monthly =
    (+base.slice(-2) >= params.monthly_day
      ? month(base)
      : month(offset(month(base) + "-01", -1))) +
    "-" +
    pad(params.monthly_day);
  const dates = { monthly };
  if (weekly)
    dates.weekly = offset(
      base,
      -((new Date(base).getUTCDay() - params.weekly_day + 7) % 7),
    );
  if (daily) dates.daily = base;
  const next = {
    monthly:
      month(offset(month(monthly) + "-28", 4)) + "-" + pad(params.monthly_day),
  };
  if (weekly) next.weekly = offset(dates.weekly, 7);
  if (daily) next.daily = offset(base, 1);
  return { dates, next };
}
export function monthlyWarning(deps, a) {
  const s = store(deps, a),
    { dates } = due(deps, s);
  return s.one(
    "SELECT 1 FROM ops_backups WHERE company_id=? AND cadence='monthly' AND period=? AND state='Verified' AND purged_at IS NULL",
    s.c,
    month(dates.monthly),
  )
    ? null
    : dates.monthly;
}
function alert(deps, a) {
  const s = store(deps, a),
    dueDay = monthlyWarning(deps, a),
    p = projects(s)[0]?.code;
  if (!p) return;
  if (!dueDay) {
    for (const row of s.all(
      "SELECT id FROM ui_work_items WHERE company_id=? AND id LIKE 'ops-month:%' AND completed_at IS NULL",
      s.c,
    ))
      s.finish(row.id);
    return;
  }
  const escalate =
    today(deps) > offset(dueDay, 1) ||
    (today(deps) > dueDay && time(deps) >= schedule(s).params.escalate_time);
  for (const role of escalate
    ? ["ITADMIN", "SUPERADMIN", "DIR"]
    : ["ITADMIN"]) {
    const users = s.all(
      "SELECT DISTINCT user_id FROM iam_assignments WHERE company_id=? AND role_code=? AND deleted_at IS NULL",
      s.c,
      role,
    );
    for (const { user_id: id } of users) {
      const actor = s.person(id);
      if (actor && companyAccess(s, actor, "admin.super.view")) {
        const task = "ops-month:" + dueDay + ":" + id;
        const old = s.find("ui_work_items", task);
        if (old?.completed_at)
          s.save("ui_work_items", { completed_at: null }, old);
        s.assign(
          task,
          id,
          p,
          "ops",
          "Monthly backup overdue",
          dueDay + " · Verification required",
          dueDay,
          "/admin/backups",
          "admin.super.view",
        );
      }
    }
  }
}
export function record(deps, a, r, operation, fields = {}) {
  const s = store(deps, a);
  let state = "Verified",
    result;
  try {
    const m = verifyArchive(deps, { ...r, ...fields });
    result = {
      fileCount: m.fileCount,
      size: m.size,
      rows: Object.values(m.rows).reduce((x, y) => x + y, 0),
      migration: m.migration,
      time: m.time,
    };
  } catch {
    state = "Failed";
    result = { error: "Check storage, key and integrity of both copies" };
  }
  return atomic(deps.db, () => {
    const summary = JSON.stringify(result);
    s.save(
      table,
      { ...fields, state, summary, failure: result.error || null },
      r,
    );
    s.save("ops_backup_checks", {
      backup_id: r.id,
      operation,
      state,
      result: summary,
      quarter: quarter(today(deps)),
    });
    if (r.cadence === "monthly") alert(deps, a);
    return { id: r.id, state, ...result };
  });
}
// A run that did not reach its end. The reason is shown on the page.
export function failed(deps, a, r, operation, failure) {
  const s = store(deps, a);
  return atomic(deps.db, () => {
    s.save(
      table,
      {
        state: "Failed",
        failure,
        summary: JSON.stringify({ error: failure }),
      },
      s.find(table, r.id),
    );
    s.save("ops_backup_checks", {
      backup_id: r.id,
      state: "Failed",
      operation,
      result: failure,
      quarter: quarter(today(deps)),
    });
    if (r.cadence === "monthly") alert(deps, a);
    return { id: r.id, state: "Failed", error: failure };
  });
}
export function runBackup(deps, a, reason, key, cadence, period, snapshotPath) {
  const { row, result } = beginBackup(deps, a, reason, key, cadence, period);
  return result ?? finishBackup(deps, a, row, snapshotPath);
}
// The record of a new run, or the result of the run that already has this key.
export function beginBackup(
  deps,
  a,
  reason,
  key,
  cadence = "manual",
  period = cadence === "monthly"
    ? month(due(deps, store(deps, a)).dates.monthly)
    : today(deps),
) {
  const s = store(deps, a);
  check(valid(reason) && valid(key), 422, "Reason and request key required");
  const old = s.one(
    "SELECT * FROM ops_backups WHERE company_id=? AND created_by=? AND request_key=?",
    s.c,
    s.me,
    key,
  );
  if (old) {
    check(
      old.reason === reason && old.cadence === cadence,
      409,
      "Key already used",
    );
    return {
      result: { id: old.id, state: old.state, ...JSON.parse(old.summary) },
    };
  }
  const id = atomic(deps.db, () =>
    s.save(table, {
      reason,
      cadence,
      period,
      request_key: key,
      target: schedule(s).target ?? null,
      state: "Running",
    }),
  );
  return { row: s.find(table, id) };
}
export function finishBackup(deps, a, r, snapshotPath) {
  const s = store(deps, a),
    policy = schedule(s),
    { cadence } = r;
  let fields;
  try {
    fields = createArchive(deps, r, snapshotPath);
  } catch (e) {
    return failed(
      deps,
      a,
      r,
      "run",
      e.status === 503
        ? e.message
        : "Backup unavailable. Check key and storage",
    );
  }
  const result = record(deps, a, r, "run", fields);
  if (result.state === "Verified") {
    const copies = history(s).filter(
      (x) => x.cadence === cadence && x.state === "Verified" && !x.purged_at,
    );
    for (const archive of copies.slice(policy.params[cadence + "_keep"])) {
      if (
        s.one(
          "SELECT 1 FROM ops_restore_requests WHERE company_id=? AND backup_id=? AND state IN ('SUBMITTED','APPROVED') AND used_at IS NULL",
          s.c,
          archive.id,
        )
      )
        continue;
      purge(deps, archive);
      atomic(deps.db, () =>
        s.save(table, { purged_at: instant(deps) }, archive),
      );
    }
  }
  return result;
}
// `keep` gives a place for the snapshot of each run, for the project packs.
export function scheduledBackups(deps, a, keep) {
  const s = store(deps, a);
  if (!projects(s).length) return;
  const { dates } = due(deps, s);
  // Keep live company defaults in the same register as Director-approved changes.
  const settings = schedule(s).params;
  for (const [code, enabled] of [
    ["iam.opt.requisition_only", 1],
    ["ops.opt.weekly", 1],
    ["ops.opt.daily", 0],
  ]) {
    if (
      !s.one(
        "SELECT 1 FROM ui_options WHERE company_id=? AND code=?",
        s.c,
        code,
      )
    )
      atomic(deps.db, () => s.save("ui_options", { code, enabled }));
  }
  for (const project of projects(s)) {
    const present = new Set(
      s
        .all(
          "SELECT code FROM core_parameters WHERE company_id=? AND project_id=? AND code LIKE 'ops.backup.%'",
          s.c,
          project.code,
        )
        .map((r) => r.code),
    );
    for (const [name, value] of Object.entries(settings)) {
      const code = "ops.backup." + name;
      if (!present.has(code))
        atomic(deps.db, () =>
          s.save("core_parameters", {
            project_id: project.code,
            code,
            setting_value: String(value),
            state: "Live",
          }),
        );
    }
  }
  for (const [k, day] of Object.entries(dates)) {
    const period = k === "monthly" ? month(day) : day;
    runBackup(
      deps,
      a,
      "Scheduled " + k,
      k + ":" + period,
      k,
      period,
      keep?.(k, period),
    );
  }
  atomic(deps.db, () => alert(deps, a));
}
export function list(deps, a) {
  const s = store(deps, a),
    q = quarter(today(deps)),
    { next } = due(deps, s);
  const checks = s.all(
    "SELECT * FROM ops_backup_checks WHERE company_id=? ORDER BY created_at DESC",
    s.c,
  );
  return {
    history: history(s).map(({ request_key, ...r }) => ({
      ...r,
      state: active.has(r.id) ? "Running" : r.state,
      summary: JSON.parse(r.summary),
    })),
    checks,
    quarter: q,
    tested: checks.some(
      (r) =>
        r.quarter === q && r.operation === "restore" && r.state === "Verified",
    ),
    next,
    warning: monthlyWarning(deps, a),
    schedule: schedule(s),
    targets: can(a, "ops.backup.run")
      ? Object.keys(deps.config.backupTargets || {})
      : [],
    requests: s.all(
      "SELECT r.*,w.id instanceId FROM ops_restore_requests r JOIN wf_instances w ON w.doc_id=r.id AND w.doc_type=r.operation AND w.company_id=r.company_id WHERE r.company_id=? ORDER BY r.created_at DESC",
      s.c,
    ),
    changes: s.all(
      "SELECT r.*,w.id instanceId FROM wf_policy_changes r JOIN wf_instances w ON w.doc_id=r.id AND w.company_id=r.company_id WHERE r.company_id=? AND w.doc_type='OPS_POLICY' AND w.status='SUBMITTED'",
      s.c,
    ),
  };
}
export function available(s, id) {
  const r = valid(id) && s.find(table, id);
  check(r && !r.purged_at && r.state !== "Running", 404, "Backup unavailable");
  return r;
}
export function verify(deps, a, id) {
  return record(deps, a, available(store(deps, a), id), "verify");
}
export function request(deps, a, id, b, key, op) {
  const s = store(deps, a),
    r = available(s, id),
    p = projects(s)[0].code;
  check(
    valid(b.reason) && r.state === "Verified",
    422,
    "Verified backup and reason required",
  );
  const docId = s.save(requests, {
    backup_id: id,
    project_id: p,
    operation: op,
    reason: b.reason,
    state: "SUBMITTED",
  });
  return {
    id: docId,
    ...workflow(deps).submit(
      a,
      {
        docId,
        docType: op,
        docNo: op + " · " + r.created_at,
        projectId: p,
        amount: 0,
      },
      key,
    ),
  };
}
// Uses up one approval and returns the backup it was given for.
export function claim(deps, a, id, downloadId) {
  const s = store(deps, a),
    req = valid(id) && s.find(requests, id);
  check(
    req &&
      req.created_by === s.me &&
      req.state === "APPROVED" &&
      !req.used_at &&
      req.operation === (downloadId ? "OPS_DOWNLOAD" : "OPS_RESTORE") &&
      (!downloadId || downloadId === req.backup_id),
    403,
    "Unused approval required",
  );
  const r = available(s, req.backup_id);
  check(r.state === "Verified", 409, "Verify first");
  s.save(requests, { used_at: instant(deps) }, req);
  return r;
}
export function consume(deps, a, id, downloadId) {
  const r = claim(deps, a, id, downloadId);
  const result = record(deps, a, r, downloadId ? "download" : "restore");
  if (downloadId && result.state === "Verified")
    return { file: locations(deps, r.target, r.id)[0] };
  return result;
}
