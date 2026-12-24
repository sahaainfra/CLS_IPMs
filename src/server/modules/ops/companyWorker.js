import { parentPort, workerData } from "node:worker_threads";
import { openDatabase } from "../../platform/db/index.js";
import { store } from "../updates/store.js";
import { finishBackup, record, scheduledBackups } from "./backups.js";
import { checkAudit } from "./auditCheck.js";
import { snapshotIn } from "./archive.js";
const { path, config, time, actor, op, id, folder } = workerData;
const db = openDatabase(path);
try {
  const deps = { db, config, clock: () => time },
    row = id && store(deps, actor).find("ops_backups", id);
  parentPort.postMessage(
    op === "audit"
      ? (checkAudit(deps, actor), {})
      : op === "scheduled"
        ? (scheduledBackups(deps, actor, folder && snapshotIn(folder)), {})
        : op === "run"
          ? finishBackup(deps, actor, row)
          : record(deps, actor, row, op),
  );
} finally {
  db.close();
}
