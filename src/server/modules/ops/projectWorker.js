import { parentPort, workerData } from "node:worker_threads";
import { rmSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { openDatabase } from "../../platform/db/index.js";
import { check } from "../eng/validators.js";
import { snapshot, seal, verifyArchive, unpack } from "./archive.js";
import { buildDatabase, packFiles, inspectDatabase } from "./projectPack.js";
import { readableCopy } from "./projectCopy.js";
const { work, source, config, time, tasks } = workerData;
const deps = { config },
  file = join(work, "snapshot.sqlite");
const inspect = (code) => (folder, m) => {
  check(m.project === code, 409, "Pack of another project");
  inspectDatabase(join(folder, "database.sqlite"), code);
};
function verified({ row, paths }) {
  const m = verifyArchive(deps, row, paths, inspect(row.project_id));
  return {
    fileCount: m.fileCount,
    size: m.size,
    rows: Object.values(m.rows).reduce((x, y) => x + y, 0),
    migration: m.migration,
    time: m.time,
    incomplete: m.incomplete,
    outside: m.outside,
  };
}
const jobs = {
  pack(task) {
    const { row, name, paths } = task,
      path = join(work, row.id + ".sqlite");
    const start = Date.now();
    try {
      const { unmapped, outside, files } = buildDatabase(
          file,
          path,
          row.project_id,
        ),
        stored = packFiles(config.fileRoot || "data/files", files);
      const incomplete = [
        ...unmapped.map((t) => "Table not in the backup map: " + t),
        ...stored.missing.map((f) => "File missing from the store: " + f),
      ];
      Object.assign(
        row,
        seal(
          deps,
          {
            id: row.id,
            company: row.company_id,
            project: row.project_id,
            projectName: name,
            time,
            incomplete,
            outside,
          },
          [{ name: "database.sqlite", path }, ...stored.entries],
          paths,
        ),
      );
      return {
        bytes: row.bytes,
        digest: row.digest,
        summary: { ...verified(task), milliseconds: Date.now() - start },
      };
    } catch (error) {
      for (const p of paths) rmSync(p, { force: true });
      throw error;
    } finally {
      rmSync(path, { force: true });
    }
  },
  verify: (task) => ({ summary: verified(task) }),
  sealed(task) {
    verified(task);
    const out = join(work, "copy.cls");
    copyFileSync(task.paths[0], out);
    return { size: task.row.bytes, file: out };
  },
  readable({ row, paths }) {
    const out = join(work, "copy.zip");
    let result;
    unpack(deps, row, paths[0], (folder, m) => {
      inspect(row.project_id)(folder, m);
      result = readableCopy(folder, m, out);
    });
    return { ...result, file: out };
  },
};
try {
  if (source) {
    const db = openDatabase(source);
    try {
      snapshot({ db }, file);
    } finally {
      db.close();
    }
  }
  for (const task of tasks) {
    let result;
    try {
      result = jobs[task.op](task);
    } catch (error) {
      console.error("Project backup", task.op, error.message);
      result = {
        error:
          error.status === 503 || error.status === 409
            ? error.message
            : "Backup unavailable. Check key and storage",
      };
    }
    parentPort.postMessage({ id: task.row.id, ...result });
  }
} finally {
  rmSync(file, { force: true });
}
