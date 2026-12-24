// The company backup in a worker thread with its own database connection.
// A database in memory has no second connection, so it is backed up in place.
import { Worker } from "node:worker_threads";
import { check } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { locations } from "./archive.js";
import {
  available,
  beginBackup,
  claim,
  consume,
  due,
  failed,
  month,
  runBackup,
  scheduledBackups,
  verify,
} from "./backups.js";
import { active, enqueue } from "./queue.js";
const table = "ops_backups";
export const databaseFile = (deps) =>
  deps.db.prepare("PRAGMA database_list").get().file;
export function work(deps, actor, task) {
  const { mode, demo, backupKeyFile, backupRoot, backupTargets, fileRoot } =
    deps.config;
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./companyWorker.js", import.meta.url), {
      workerData: {
        ...task,
        actor: { companyId: actor.companyId, userId: actor.userId },
        path: databaseFile(deps),
        time: Date.parse(instant(deps)),
        config: {
          mode,
          demo,
          backupKeyFile,
          backupRoot,
          backupTargets,
          fileRoot,
        },
      },
    });
    worker.unref();
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", () => reject(Error("Backup worker stopped")));
  });
}
async function background(deps, a, op, id) {
  active.add(id);
  try {
    return await enqueue(() => work(deps, a, { op, id }));
  } catch (error) {
    console.error("Company backup", error.message);
    const s = deps.db.isOpen && store(deps, a),
      r = s && s.find(table, id);
    return r
      ? failed(deps, a, r, op, "Backup stopped before it finished")
      : { id, state: "Failed" };
  } finally {
    active.delete(id);
  }
}
export function startBackup(deps, a, ...details) {
  if (!databaseFile(deps)) return runBackup(deps, a, ...details);
  const { row, result } = beginBackup(deps, a, ...details);
  if (result) return result;
  background(deps, a, "run", row.id);
  return { id: row.id, state: "Running" };
}
const free = (id) => check(!active.has(id), 404, "Backup unavailable");
export function startVerify(deps, a, id) {
  if (!databaseFile(deps)) return verify(deps, a, id);
  free(id);
  const r = available(store(deps, a), id);
  background(deps, a, "verify", r.id);
  return { id: r.id, state: "Running" };
}
export function startRestoreTest(deps, a, id) {
  if (!databaseFile(deps)) return consume(deps, a, id);
  const r = claim(deps, a, id);
  free(r.id);
  background(deps, a, "restore", r.id);
  return { id: r.id, state: "Running" };
}
export async function download(deps, a, requestId, id) {
  if (!databaseFile(deps))
    return atomic(deps.db, () => consume(deps, a, requestId, id));
  const r = atomic(deps.db, () => {
    free(id);
    return claim(deps, a, requestId, id);
  });
  const result = await background(deps, a, "download", r.id);
  return result.state === "Verified"
    ? { file: locations(deps, r.target, r.id)[0] }
    : result;
}
// Running backups of an earlier process did not finish.
function recover(deps, a) {
  const s = store(deps, a);
  for (const r of s.all(
    "SELECT * FROM ops_backups WHERE company_id=? AND state='Running'",
    s.c,
  ))
    if (!active.has(r.id))
      failed(deps, a, r, "run", "Server restarted during the backup");
}
// A run of the clock. It returns a promise only when a backup is due.
export function scheduledCompany(deps, a, keep, folder) {
  if (!databaseFile(deps)) return scheduledBackups(deps, a, keep);
  recover(deps, a);
  const s = store(deps, a);
  const waiting = Object.entries(due(deps, s).dates).some(
    ([cadence, day]) =>
      !s.one(
        "SELECT 1 FROM ops_backups WHERE company_id=? AND created_by=? AND request_key=?",
        s.c,
        s.me,
        cadence + ":" + (cadence === "monthly" ? month(day) : day),
      ),
  );
  if (!waiting) return scheduledBackups(deps, a, keep);
  return enqueue(() => work(deps, a, { op: "scheduled", folder }));
}
// False while the backup before the month's close is still running.
export function beforeClose(deps, a, period) {
  if (deps.db.isTransaction) return true;
  const actor = { companyId: a.companyId, userId: "scheduler" };
  const { state } = startBackup(
    deps,
    actor,
    "Before MIS close",
    "mis:" + period,
    "mis",
    period,
  );
  return state !== "Running";
}
