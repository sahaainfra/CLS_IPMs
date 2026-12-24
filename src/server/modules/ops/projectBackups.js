import { randomUUID } from "node:crypto";
import { Worker } from "node:worker_threads";
import * as fs from "node:fs";
import { join } from "node:path";
import { can } from "../../platform/authz/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import {
  localRoot,
  locations,
  purge,
  snapshot,
  snapshotIn,
} from "./archive.js";
import { active, enqueue, idle } from "./queue.js";
import { due, month, quarter, schedule as company, time } from "./backups.js";
import { companyAccess } from "./requisitions.js";
import { todayIST } from "../../../shared/today.js";
const table = "ops_project_backups",
  schedules = "ops_project_backup_schedules",
  requests = "ops_restore_requests",
  flag = "ff.ops.project_backup",
  view = "ops.backup.project.view",
  run = "ops.backup.project.run",
  download = "ops.backup.project.download",
  day = 86400000;
const defaults = {
  monthly: 1,
  monthly_day: 1,
  weekly: 1,
  weekly_day: 0,
  weekly_keep: 8,
  monthly_keep: 12,
  manual_keep: 12,
};
const on = (deps, c) => isEnabled(deps.db, flag, deps.config.mode, c);
const projects = (s) =>
  s.all(
    "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  );
// A removed project keeps its packs, so it stays on the page.
const listed = (s) =>
  s.all(
    "SELECT code,name FROM proj_projects p WHERE company_id=? AND (deleted_at IS NULL OR EXISTS(SELECT 1 FROM ops_project_backups b WHERE b.company_id=p.company_id AND b.project_id=p.code)) ORDER BY code",
    s.c,
  );
const packs = (s, code) =>
  s.all(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC",
    s.c,
    code,
  );
const planOf = (s, code) => {
  const row = s.one(
    "SELECT * FROM " + schedules + " WHERE company_id=? AND project_id=?",
    s.c,
    code,
  );
  return Object.fromEntries(
    Object.entries(defaults).map(([k, v]) => [k, row?.[k] ?? v]),
  );
};
function dates(deps, s, plan) {
  const { params } = company(s);
  const out = due(deps, s, {
    params: { ...plan, time: params.time },
    weekly: plan.weekly,
  });
  if (!plan.monthly) {
    delete out.dates.monthly;
    delete out.next.monthly;
  }
  return out;
}
// Each project has a schedule row from its first day.
export function ensureSchedules(deps, a) {
  const s = store(deps, a);
  for (const { code } of projects(s))
    if (
      !s.one(
        "SELECT 1 FROM " + schedules + " WHERE company_id=? AND project_id=?",
        s.c,
        code,
      )
    )
      atomic(deps.db, () =>
        s.save(schedules, { project_id: code, ...defaults }),
      );
}

export { idle };
const folders = new Set();
process.once("exit", () => {
  for (const folder of folders)
    fs.rmSync(folder, { recursive: true, force: true });
});
const workRoot = (deps) => join(localRoot(deps.config), "work");
const drop = (folder) => {
  fs.rmSync(folder, { recursive: true, force: true });
  folders.delete(folder);
};
function folderFor(deps, id) {
  const folder = join(workRoot(deps), id);
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  folders.add(folder);
  return folder;
}
function work(deps, tasks, folder, onResult, needsSnapshot) {
  return enqueue(async () => {
    const left = new Map(tasks.map((t) => [t.row.id, t]));
    try {
      let source = null;
      if (needsSnapshot && !fs.existsSync(join(folder, "snapshot.sqlite"))) {
        source = deps.db.prepare("PRAGMA database_list").get().file;
        if (!source) snapshot(deps, join(folder, "snapshot.sqlite"));
      }
      await new Promise((resolve, reject) => {
        const worker = new Worker(
          new URL("./projectWorker.js", import.meta.url),
          {
            workerData: {
              work: folder,
              source,
              time: instant(deps),
              config: {
                backupKeyFile: deps.config.backupKeyFile,
                fileRoot: deps.config.fileRoot,
              },
              tasks,
            },
          },
        );
        worker.unref();
        worker.on("message", (m) => {
          if (!deps.db.isOpen) return;
          const task = left.get(m.id);
          left.delete(m.id);
          try {
            onResult(task, m);
          } catch (error) {
            console.error("Project backup result", error.message);
          }
        });
        worker.once("error", reject);
        worker.once("exit", resolve);
      });
    } catch (error) {
      console.error("Project backup", error.message);
    }
    if (!deps.db.isOpen) return;
    for (const task of left.values())
      onResult(task, { error: "Backup stopped before it finished" });
  }).catch((error) => console.error("Project backup", error.message));
}
const taskFor = (deps, op, row, name = "") => ({
  op,
  name,
  row: { ...row },
  paths: locations(deps, row.target, row.id, row.project_id),
});

function finished(deps, a, id, operation, m) {
  const s = store(deps, a);
  const r = atomic(deps.db, () => {
    const old = s.find(table, id);
    if (!old) return;
    const summary = m.summary || { error: m.error },
      state = m.error
        ? "Failed"
        : m.summary.incomplete.length
          ? "Incomplete"
          : "Verified",
      failure = m.error || m.summary.incomplete.join("; ") || null;
    s.save(
      table,
      {
        state,
        failure,
        summary: JSON.stringify(
          m.error && old.summary
            ? { ...JSON.parse(old.summary), ...summary }
            : summary,
        ),
        ...(m.bytes ? { bytes: m.bytes, digest: m.digest } : {}),
      },
      old,
    );
    s.save("ops_backup_checks", {
      backup_id: id,
      operation,
      state,
      result: JSON.stringify(summary),
      quarter: quarter(today(deps)),
    });
    packAlert(deps, a, old.project_id);
    return s.find(table, id);
  });
  if (r?.state === "Verified") retain(deps, a, r);
}
// Old packs go only after a newer one of the same kind is Verified.
function retain(deps, a, r) {
  const s = store(deps, a),
    limit = planOf(s, r.project_id)[r.cadence + "_keep"];
  let verified = 0;
  for (const pack of packs(s, r.project_id)) {
    if (
      pack.cadence !== r.cadence ||
      pack.purged_at ||
      !pack.bytes ||
      pack.keep_forever ||
      pack.state === "Running"
    )
      continue;
    if (verified < limit) {
      if (pack.state === "Verified") verified++;
      continue;
    }
    if (
      active.has(pack.id) ||
      s.one(
        "SELECT 1 FROM " +
          requests +
          " WHERE company_id=? AND backup_id=? AND used_at IS NULL AND (state IN ('SUBMITTED','RETURNED') OR (state='APPROVED' AND expires_at>?))",
        s.c,
        pack.id,
        instant(deps),
      )
    )
      continue;
    purge(deps, pack, pack.project_id);
    atomic(deps.db, () => s.save(table, { purged_at: instant(deps) }, pack));
  }
}

export const holders = (s, role, permission = view) =>
  s
    .all(
      "SELECT DISTINCT user_id FROM iam_assignments WHERE company_id=? AND role_code=? AND deleted_at IS NULL",
      s.c,
      role,
    )
    .map((r) => s.person(r.user_id))
    .filter((u) => u && companyAccess(s, u, permission));
const page = "/admin/backups?project=all&tab=project";
export function tell(
  s,
  user,
  id,
  code,
  title,
  detail,
  on,
  link = page,
  permission = view,
) {
  const task = id + ":" + user.userId,
    old = s.find("ui_work_items", task);
  if (old?.completed_at)
    s.save("ui_work_items", { completed_at: null, detail, due: on }, old);
  else
    s.assign(
      task,
      user.userId,
      code,
      "ops",
      title,
      detail,
      on,
      link,
      permission,
    );
}
export function settle(s, prefix) {
  for (const { id } of s.all(
    "SELECT id FROM ui_work_items WHERE company_id=? AND substr(id,1,?)=? AND completed_at IS NULL",
    s.c,
    prefix.length,
    prefix,
  ))
    s.finish(id);
}
function packAlert(deps, a, code) {
  const s = store(deps, a),
    last = packs(s, code).find((p) => p.state !== "Running"),
    id = "ops-pack:" + code;
  if (!last || last.state === "Verified") return settle(s, id + ":");
  for (const user of holders(s, "ITADMIN"))
    tell(
      s,
      user,
      id,
      code,
      "Project backup needs attention",
      [code, last.state, last.failure]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 400),
      today(deps),
    );
}
// The month's pack, when it is due and not Verified.
function missing(deps, s, code) {
  const { dates: at } = dates(deps, s, planOf(s, code));
  if (!at.monthly) return null;
  if (
    s.one(
      "SELECT 1 FROM " +
        table +
        " WHERE company_id=? AND project_id=? AND cadence='monthly' AND period=? AND state='Verified' AND purged_at IS NULL",
      s.c,
      code,
      month(at.monthly),
    )
  )
    return null;
  const now = today(deps),
    late =
      now > offset(at.monthly, 1) ||
      (now > at.monthly && time(deps) >= company(s).params.escalate_time);
  return { code, due: at.monthly, late };
}
export function projectWarnings(deps, a) {
  if (!on(deps, a.companyId)) return [];
  const s = store(deps, a);
  return projects(s)
    .filter((p) => can(a, view, { projectId: p.code }))
    .map((p) => missing(deps, s, p.code))
    .filter((m) => m?.late);
}
function monthAlerts(deps, a) {
  const s = store(deps, a);
  for (const { code } of projects(s)) {
    const m = missing(deps, s, code),
      id = "ops-pack-month:" + code;
    if (!m) settle(s, id + ":");
    else if (m.late)
      for (const role of ["ITADMIN", "SUPERADMIN", "DIR"])
        for (const user of holders(s, role))
          tell(
            s,
            user,
            id + ":" + m.due,
            code,
            "Monthly project backup missing",
            code + " · " + m.due,
            m.due,
          );
  }
}

// `items` are {code, cadence, period, reason, key}. One snapshot serves them all.
function start(deps, a, items, runId = randomUUID()) {
  const s = store(deps, a),
    target = company(s).target ?? null,
    folder = join(workRoot(deps), runId),
    names = Object.fromEntries(listed(s).map((p) => [p.code, p.name]));
  const rows = atomic(deps.db, () =>
    items.map((i) =>
      s.find(
        table,
        s.save(table, {
          project_id: i.code,
          run_id: runId,
          cadence: i.cadence,
          period: i.period,
          reason: i.reason,
          request_key: i.key,
          target,
          state: "Running",
        }),
      ),
    ),
  );
  for (const r of rows) active.add(r.id);
  // Begin after the request has been answered and its record is kept.
  setImmediate(() => {
    if (!deps.db.isOpen) return;
    const tasks = [];
    for (const r of rows) {
      if (!s.find(table, r.id)) {
        active.delete(r.id);
        continue;
      }
      const done = (m) => {
        active.delete(r.id);
        finished(deps, a, r.id, "run", m);
      };
      try {
        tasks.push(taskFor(deps, "pack", r, names[r.project_id]));
      } catch (error) {
        done({
          error:
            error.status === 503
              ? error.message
              : "Backup unavailable. Check key and storage",
        });
      }
    }
    if (!tasks.length) return drop(folder);
    folderFor(deps, runId);
    work(
      deps,
      tasks,
      folder,
      (task, m) => {
        active.delete(task.row.id);
        finished(deps, a, task.row.id, "run", m);
      },
      true,
    ).then(() => drop(folder));
  });
  return rows.map((r) => ({ id: r.id, project: r.project_id, state: r.state }));
}
// Running packs of an earlier process did not finish.
function recover(deps, a) {
  const s = store(deps, a);
  for (const r of s.all(
    "SELECT * FROM " + table + " WHERE company_id=? AND state='Running'",
    s.c,
  )) {
    if (active.has(r.id)) continue;
    try {
      purge(deps, r, r.project_id);
    } catch {
      // The second location may be away. A new pack has a new name.
    }
    finished(deps, a, r.id, "run", {
      error: "Server restarted during the backup",
    });
  }
  // Leftovers of a stopped run or of a copy that was not collected.
  const root = workRoot(deps);
  if (fs.existsSync(root))
    for (const name of fs.readdirSync(root)) {
      const folder = join(root, name);
      if (!folders.has(folder))
        fs.rmSync(folder, { recursive: true, force: true });
    }
}
export function dueProjects(deps, a) {
  const s = store(deps, a),
    items = [];
  for (const { code } of projects(s))
    for (const [cadence, at] of Object.entries(
      dates(deps, s, planOf(s, code)).dates,
    )) {
      const period = cadence === "monthly" ? month(at) : at;
      if (
        !s.one(
          "SELECT 1 FROM " +
            table +
            " WHERE company_id=? AND project_id=? AND cadence=? AND period=?",
          s.c,
          code,
          cadence,
          period,
        )
      )
        items.push({
          code,
          cadence,
          period,
          reason: "Scheduled " + cadence,
          key: cadence + ":" + period,
        });
    }
  return items;
}
// `companyRun` makes the company backup and may leave its snapshot for the packs.
export function scheduledProjects(deps, a, companyRun) {
  if (!on(deps, a.companyId)) return companyRun();
  recover(deps, a);
  ensureSchedules(deps, a);
  const items = dueProjects(deps, a),
    runId = randomUUID(),
    folder = join(workRoot(deps), runId);
  const share = items.length > 0 && company(store(deps, a)).target;
  if (share) folderFor(deps, runId);
  const rest = () => {
    if (share) {
      // The packs use the newest company snapshot of this run.
      const [last] = fs
        .readdirSync(folder)
        .map((name) => join(folder, name))
        .sort((x, y) => fs.statSync(y).mtimeMs - fs.statSync(x).mtimeMs);
      if (last) fs.renameSync(last, join(folder, "snapshot.sqlite"));
    }
    if (items.length) start(deps, a, items, runId);
    atomic(deps.db, () => monthAlerts(deps, a));
  };
  const stop = (error) => {
    if (share) drop(folder);
    throw error;
  };
  let running;
  try {
    running = companyRun(share && snapshotIn(folder), share && folder);
  } catch (error) {
    stop(error);
  }
  return running?.then ? running.then(rest, stop) : rest();
}

const describe = (r) => ({
  id: r.id,
  kind: r.cadence,
  period: r.period,
  at: r.created_at,
  state: active.has(r.id) ? "Running" : r.state,
  size: r.bytes,
  reason: r.reason,
  failure: r.failure,
  summary: r.summary && JSON.parse(r.summary),
  keep: !!r.keep_forever,
  removed: r.purged_at,
});
const brief = (r) => r && { at: r.created_at, state: r.state };
const director = (a) =>
  a.roles.some((r) => r.code === "DIR") &&
  !a.roles.some((r) => r.code === "ITADMIN");
function space(deps, s, codes) {
  const { db } = deps;
  let used = 0,
    need = 0,
    estimate = false;
  for (const code of codes) {
    const kept = packs(s, code).filter((p) => p.bytes && !p.purged_at);
    used += kept.reduce((n, p) => n + p.bytes, 0);
    if (kept[0]) need += kept[0].bytes;
    else {
      // Before the first pack: the project's files and the whole database.
      estimate = true;
      need +=
        s.one(
          "SELECT COALESCE(sum(size_bytes),0) n FROM core_files WHERE company_id=? AND project_id=?",
          s.c,
          code,
        ).n +
        db.prepare("PRAGMA page_count").get().page_count *
          db.prepare("PRAGMA page_size").get().page_size;
    }
  }
  let free = null;
  try {
    const f = fs.statfsSync(deps.config.backupTargets[company(s).target]);
    free = f.bavail * f.bsize;
  } catch {
    // No second location yet.
  }
  return { used, need, estimate, free, low: free !== null && free < need };
}
const approvers = (a) => ({
  sealed: ["Super Admin"],
  readable: director(a) ? ["Super Admin"] : ["Super Admin", "Director"],
});
// The latest request of this person that is waiting or can be used.
const myRequest = (deps, s, code) =>
  s.one(
    "SELECT id,backup_id pack,copy_kind copy,state FROM " +
      requests +
      " WHERE company_id=? AND project_id=? AND operation='OPS_PROJECT_DOWNLOAD' AND created_by=? AND used_at IS NULL AND (state='SUBMITTED' OR (state='APPROVED' AND expires_at>?)) ORDER BY state='APPROVED' DESC,created_at DESC LIMIT 1",
    s.c,
    code,
    s.me,
    instant(deps),
  ) || null;
export function overview(deps, a) {
  const s = store(deps, a),
    all = listed(s).filter((p) => can(a, view, { projectId: p.code })),
    full = can(a, "admin.super.view"),
    live = new Set(projects(s).map((p) => p.code)),
    { params, target } = company(s);
  const rows = all.map((p) => {
    const history = packs(s, p.code),
      last = (kind) => history.find((r) => r.cadence === kind),
      { next } = dates(deps, s, planOf(s, p.code));
    const row = {
      code: p.code,
      name: p.name,
      weekly: brief(last("weekly")),
      monthly: brief(last("monthly")),
      next: live.has(p.code) ? Object.values(next).sort()[0] || null : null,
    };
    if (!full) return row;
    const kept = history.filter((r) => r.bytes && !r.purged_at),
      ready = kept.find((r) => r.state === "Verified" && !active.has(r.id));
    return {
      ...row,
      latest: history[0] && describe(history[0]),
      ready: ready && { id: ready.id, at: ready.created_at, size: ready.bytes },
      request: myRequest(deps, s, p.code),
      size: kept[0]?.bytes ?? null,
      used: kept.reduce((n, r) => n + r.bytes, 0),
      missing: live.has(p.code) ? missing(deps, s, p.code) : null,
      schedule: planOf(s, p.code),
    };
  });
  return {
    projects: rows,
    full,
    time: params.time,
    target: target ?? null,
    space: full ? space(deps, s, [...live]) : null,
    can: { run: can(a, run), download: can(a, download) },
    approvers: approvers(a),
  };
}
function readProject(s, a, code, permission) {
  const p = listed(s).find((x) => x.code === code);
  check(p, 404, "Project not found");
  check(can(a, permission, { projectId: code }), 403, "Access denied");
  return p;
}
export function historyOf(deps, a, code) {
  const s = store(deps, a),
    p = readProject(s, a, code, view),
    rows = packs(s, code);
  if (!can(a, "admin.super.view"))
    return {
      code,
      name: p.name,
      full: false,
      history: rows.map((r) => ({
        kind: r.cadence,
        at: r.created_at,
        state: r.state,
      })),
    };
  return {
    code,
    name: p.name,
    full: true,
    history: rows.map(describe),
    schedule: planOf(s, code),
    requests: s
      .all(
        "SELECT r.id,r.backup_id,r.copy_kind,r.reason,r.state,r.used_at,r.expires_at,r.created_by,r.created_at,w.id instanceId FROM ops_restore_requests r JOIN wf_instances w ON w.doc_id=r.id AND w.doc_type=r.operation AND w.company_id=r.company_id WHERE r.company_id=? AND r.project_id=? AND r.operation='OPS_PROJECT_DOWNLOAD' ORDER BY r.created_at DESC",
        s.c,
        code,
      )
      .map(({ created_by, ...r }) => ({
        ...r,
        mine: created_by === a.userId,
        by: s.one("SELECT name FROM iam_users WHERE id=?", created_by)?.name,
        expired: !!r.expires_at && r.expires_at <= instant(deps),
      })),
    changes: s
      .all(
        "SELECT r.id,r.setting,w.id instanceId FROM wf_policy_changes r JOIN wf_instances w ON w.doc_id=r.id AND w.company_id=r.company_id WHERE r.company_id=? AND r.project_id=? AND w.doc_type='OPS_PROJECT_POLICY' AND w.status='SUBMITTED'",
        s.c,
        code,
      )
      .map((r) => ({ ...r, setting: JSON.parse(r.setting) })),
  };
}
function backUp(deps, a, codes, b, key) {
  const s = store(deps, a);
  check(
    b.reason === undefined || (valid(b.reason) && b.reason.length <= 200),
    422,
    "Invalid reason",
  );
  const live = projects(s).map((p) => p.code);
  for (const code of codes) {
    readProject(s, a, code, run);
    check(live.includes(code), 409, "Project closed. Its packs are kept");
    check(
      !s.one(
        "SELECT 1 FROM " +
          table +
          " WHERE company_id=? AND project_id=? AND state='Running'",
        s.c,
        code,
      ),
      409,
      "A backup of this project is running",
    );
  }
  check(codes.length, 404, "Project not found");
  return {
    state: "Running",
    packs: start(
      deps,
      a,
      codes.map((code) => {
        // A run made while the month's pack is missing is the month's pack.
        const m = missing(deps, s, code);
        return {
          code,
          cadence: m ? "monthly" : "manual",
          period: m ? month(m.due) : today(deps),
          reason: b.reason || "Back up now",
          key,
        };
      }),
    ),
  };
}
function packOf(s, a, id, permission) {
  const r = valid(id) && s.find(table, id);
  check(r, 404, "Backup unavailable");
  readProject(s, a, r.project_id, permission);
  check(
    !r.purged_at && r.bytes && !active.has(r.id),
    404,
    "Backup unavailable",
  );
  return r;
}
function verifyPack(deps, a, id) {
  const s = store(deps, a),
    r = packOf(s, a, id, run),
    task = taskFor(deps, "verify", r),
    folder = folderFor(deps, randomUUID());
  active.add(r.id);
  setImmediate(() =>
    work(deps, [task], folder, (_, m) => {
      active.delete(r.id);
      finished(deps, a, r.id, "verify", m);
    }).then(() => drop(folder)),
  );
  return { id, state: "Running" };
}
function keepPack(deps, a, id, b) {
  const s = store(deps, a),
    r = packOf(s, a, id, run),
    keep = b.keep ?? true;
  check(typeof keep === "boolean", 422, "Invalid choice");
  if (!!r.keep_forever !== keep)
    s.save(table, { keep_forever: Number(keep) }, r);
  return { id, keep };
}
function validPlan(b) {
  const whole = (v, low, high) =>
    Number.isSafeInteger(v) && v >= low && v <= high;
  check(
    typeof b.monthly === "boolean" &&
      typeof b.weekly === "boolean" &&
      whole(b.monthly_day, 1, 28) &&
      whole(b.weekly_day, 0, 6) &&
      ["weekly_keep", "monthly_keep", "manual_keep"].every((k) =>
        whole(b[k], 1, 999),
      ),
    422,
    "Check the schedule",
  );
  return Object.fromEntries(
    Object.keys(defaults).map((k) => [k, Number(b[k])]),
  );
}
function changeSchedule(deps, a, code, b, key) {
  const s = store(deps, a);
  readProject(s, a, code, run);
  const plan = validPlan(b);
  check(
    !s.one(
      "SELECT 1 FROM wf_policy_changes r JOIN wf_instances w ON w.doc_id=r.id AND w.company_id=r.company_id WHERE r.company_id=? AND r.project_id=? AND w.doc_type='OPS_PROJECT_POLICY' AND w.status='SUBMITTED'",
      s.c,
      code,
    ),
    409,
    "A change is already waiting for approval",
  );
  const id = s.save("wf_policy_changes", {
    code: "ops.project_backup",
    setting: JSON.stringify(plan),
    project_id: code,
  });
  return workflow(deps).submit(
    a,
    {
      docType: "OPS_PROJECT_POLICY",
      docId: id,
      docNo: "Backup schedule · " + code,
      projectId: code,
      amount: 0,
      reasonType: director(a) ? "director" : "it",
    },
    key,
  );
}
function askDownload(deps, a, id, b, key) {
  const s = store(deps, a),
    r = packOf(s, a, id, download);
  check(["sealed", "readable"].includes(b.copy), 422, "Choose a copy");
  check(valid(b.reason) && b.reason.length <= 200, 422, "Reason required");
  check(r.state === "Verified", 422, "Verified backup required");
  const docId = s.save(requests, {
    backup_id: id,
    project_id: r.project_id,
    operation: "OPS_PROJECT_DOWNLOAD",
    copy_kind: b.copy,
    reason: b.reason,
    state: "SUBMITTED",
  });
  return {
    id: docId,
    ...workflow(deps).submit(
      a,
      {
        docId,
        docType: "OPS_PROJECT_DOWNLOAD",
        docNo:
          (b.copy === "sealed" ? "Sealed file" : "Readable copy") +
          " · " +
          r.project_id +
          " · " +
          todayIST(r.created_at),
        projectId: r.project_id,
        amount: 0,
        // The Director's own readable copy needs only the Super Admin.
        reasonType:
          b.copy === "readable" && !director(a) ? "readable" : "single",
      },
      key,
    ),
  };
}
export function projectResolver(deps, op) {
  const isPolicy = op === "OPS_PROJECT_POLICY",
    t = isPolicy ? "wf_policy_changes" : requests;
  return {
    chain: op,
    companyWide: true,
    canView(a, id, p) {
      const s = store(deps, a),
        r = s.find(t, id);
      return (
        r?.project_id === p &&
        (isPolicy ? r.code === "ops.project_backup" : r.operation === op) &&
        companyAccess(s, a, "admin.super.view")
      );
    },
    details(d) {
      const r = store(deps, { companyId: d.company_id }).find(t, d.doc_id);
      return {
        ops: isPolicy
          ? [r.project_id, r.setting]
          : [r.project_id, r.copy_kind, r.reason],
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find(t, d.doc_id);
      if (!isPolicy) {
        const fields = { state: d.status };
        if (d.status === "APPROVED") {
          const roles = s
            .all(
              "SELECT role FROM wf_history WHERE instance_id=? AND cycle=? AND action='approve' ORDER BY ordinal",
              d.id,
              d.cycle,
            )
            .map((x) => x.role);
          const both = JSON.parse(d.context).reasonType === "readable";
          check(
            roles[0] === "SUPERADMIN" && (!both || roles.at(-1) === "DIR"),
            403,
            "Complete the required review",
          );
          fields.expires_at = new Date(
            Date.parse(instant(deps)) + day,
          ).toISOString();
        }
        s.save(t, fields, r);
        return;
      }
      if (d.status !== "APPROVED") return;
      const b = JSON.parse(r.setting);
      const plan = validPlan({
        ...b,
        monthly: !!b.monthly,
        weekly: !!b.weekly,
      });
      s.save(
        schedules,
        { project_id: r.project_id, ...plan },
        s.one(
          "SELECT * FROM " + schedules + " WHERE company_id=? AND project_id=?",
          s.c,
          r.project_id,
        ),
      );
    },
  };
}
// Returns the file for one download. The caller removes its folder.
export async function collect(deps, a, id, requestId) {
  const s = store(deps, a);
  const { req, task } = atomic(deps.db, () => {
    const r = packOf(s, a, id, download),
      req = valid(requestId) && s.find(requests, requestId);
    check(
      req &&
        req.operation === "OPS_PROJECT_DOWNLOAD" &&
        req.backup_id === id &&
        req.created_by === s.me &&
        req.state === "APPROVED" &&
        !req.used_at &&
        req.expires_at > instant(deps),
      403,
      "Unused approval required",
    );
    check(r.state === "Verified", 409, "Verify first");
    const task = taskFor(deps, req.copy_kind, r);
    s.save(requests, { used_at: instant(deps) }, req);
    return { req, task };
  });
  const folder = folderFor(deps, req.id);
  let result;
  active.add(id);
  await work(deps, [task], folder, (_, m) => {
    result = m;
  });
  active.delete(id);
  if (result.error) {
    drop(folder);
    // The approval was not used up by a copy that could not be made.
    atomic(deps.db, () =>
      s.save(requests, { used_at: null }, s.find(requests, req.id)),
    );
    check(false, 409, result.error);
  }
  const { project_id: code, created_at } = task.row,
    extension = req.copy_kind === "sealed" ? ".cls" : ".zip",
    who = s.one("SELECT name FROM iam_users WHERE id=?", s.me).name,
    size = (result.size / 1048576).toFixed(1) + " MB";
  atomic(deps.db, () => {
    s.save("ops_backup_checks", {
      backup_id: id,
      operation: "download",
      state: "Verified",
      result: JSON.stringify({
        project: code,
        copy: req.copy_kind,
        by: who,
        userId: s.me,
        size: result.size,
        at: instant(deps),
      }),
      quarter: quarter(today(deps)),
    });
    for (const user of holders(s, "DIR"))
      tell(
        s,
        user,
        "ops-pack-download:" + req.id,
        code,
        "Project backup downloaded",
        [
          who,
          code,
          req.copy_kind === "sealed" ? "Sealed file" : "Readable copy",
          size,
        ].join(" · "),
        today(deps),
      );
  });
  return {
    file: result.file,
    name: code.replace(/[^\w-]/g, "-") + "-" + todayIST(created_at) + extension,
    done: () => drop(folder),
  };
}
const base = "/ops/project-backups";
export const projectRoutes = [
  ["get", base, view, "overview"],
  ["get", base + "/:projectCode", view, "history"],
  ["post", base + "/run-all", run, "runAll"],
  ["post", base + "/:projectCode/run", run, "run"],
  ["post", base + "/:projectCode/schedule", run, "schedule"],
  ["post", base + "/packs/:id/verify", run, "verify"],
  ["post", base + "/packs/:id/keep", run, "keep"],
  ["post", base + "/packs/:id/download-request", download, "ask"],
  ["post", base + "/packs/:id/download", download, "download"],
];
export function mountProjects(api, deps) {
  for (const [method, path, permission, op] of projectRoutes)
    api[method](path, async (req, res) => {
      const { actor: a, body: b, params } = req,
        key = req.get("Idempotency-Key");
      check(a, 401, "Sign in required");
      check(can(a, permission), 403, "Access denied");
      check(on(deps, a.companyId), 404, "Feature disabled");
      res.set("Cache-Control", "no-store");
      if (op === "overview") return res.json({ data: overview(deps, a) });
      if (op === "history")
        return res.json({ data: historyOf(deps, a, params.projectCode) });
      check(
        b &&
          req.is("application/json") &&
          req.get("sec-fetch-site") !== "cross-site",
        403,
        "Invalid request",
      );
      check(valid(key), 422, "Idempotency-Key required");
      if (op === "download") {
        const copy = await collect(deps, a, params.id, b.requestId);
        return res.download(
          copy.file,
          copy.name,
          { dotfiles: "allow" },
          (error) => {
            copy.done();
            if (error && !res.headersSent) res.status(500).end();
          },
        );
      }
      const actions = {
        run: () => backUp(deps, a, [params.projectCode], b, key),
        runAll: () =>
          backUp(
            deps,
            a,
            projects(store(deps, a)).map((p) => p.code),
            b,
            key,
          ),
        schedule: () => changeSchedule(deps, a, params.projectCode, b, key),
        verify: () => verifyPack(deps, a, params.id),
        keep: () => keepPack(deps, a, params.id, b),
        ask: () => askDownload(deps, a, params.id, b, key),
      };
      const result = replay(deps, req, () => ({
        status: 200,
        body: { data: actions[op]() },
      }));
      res.status(result.status).json(result.body);
    });
}
