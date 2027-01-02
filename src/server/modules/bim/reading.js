// The queue of the model files. One file is read at a time, in a process of its own with
// a low priority and a limit of memory and time. The elements come back in small saves, so
// that nobody else waits for the database.
import { fork } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { constants, setPriority, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { memoryKey, modelManage, setsKey, shapeKey, timeKey } from "../../../shared/bim.js";
import { audit } from "../../platform/audit/index.js";
import { emit } from "../../platform/events/index.js";
import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { versionFields } from "./events.js";
import { moveVersion, record } from "./models.js";
import { optionOf } from "./options.js";
import { readElements } from "./reader/elements.js";
import { FileFault } from "./reader/step.js";
import { judge } from "./judge.js";
import { openJob, reportRow, versions, versionScope } from "./service.js";
const jobs = "bim_jobs",
  reports = "bim_version_reports",
  script = fileURLToPath(new URL("./convert.js", import.meta.url)),
  batch = 500,
  most = 2,
  closed = ["RELEASED", "SUPERSEDED"];
/** A file goes into the queue. A released version is read once and then stays as it is:
 *  what was approved with it does not change. */
export function askForReading(g, version) {
  check(!openJob(g.s, version.id), 409, "This file is being read already");
  return atomic(g.deps.db, () => {
    if (closed.includes(version.state)) check(!reportRow(g.s, version.id), 409, "A released version is not read again");
    else moveVersion(g, version, "CONVERTING");
    return g.s.save(jobs, { project_id: g.projectId, version_id: version.id });
  });
}
function convert(deps, r) {
  const g = versionScope(deps, r.actor, r.params.id, modelManage);
  check(g.model.state === "ACTIVE", 409, "This model is retired");
  askForReading(g, g.version);
  deps.bimReading?.wake();
  return record(deps, r.actor, g.model.id);
}
// ---------- what came out of a file ----------
const columns = {
  guid: "guid",
  localId: "local_id",
  category: "category",
  name: "name",
  tag: "tag",
  storey: "storey",
  building: "building",
  material: "material",
  typeName: "type_name",
  grade: "grade",
  size: "size_text",
  thickness: "thickness_mm",
  code: "class_code",
  props: "props_json",
  volume: "qty_volume",
  area: "qty_area",
  length: "qty_length",
  weight: "qty_weight",
  source: "qty_source",
  side: "face_side",
  bottom: "face_bottom",
  top: "face_top",
};
const names = Object.values(columns),
  fixed = ["id", "company_id", "project_id", "created_at", "created_by", "updated_at", "updated_by", "version_id", "job_id"],
  // The same element keeps its row when its file is read again.
  saveElement = `INSERT INTO bim_elements(${[...fixed, ...names].join()}) VALUES(${[...fixed, ...names].map(() => "?").join()})
    ON CONFLICT(version_id,guid) DO UPDATE SET ${["updated_at", "updated_by", "job_id", ...names.slice(1)].map((n) => `${n}=excluded.${n}`).join()},version=version+1,deleted_at=NULL`;
function saveElements(g, job, rows) {
  const at = instant(g.deps),
    save = g.deps.db.prepare(saveElement);
  for (const e of rows)
    save.run(
      crypto.randomUUID(), g.s.c, job.project_id, at, g.s.me, at, g.s.me, job.version_id, job.id,
      ...Object.keys(columns).map((k) => (k === "props" ? e.props && JSON.stringify(e.props) : e[k]) ?? null),
    );
}
function finished(g, job, { milliseconds, memoryMb, ...found }) {
  const { deps, s } = g,
    version = s.find(versions, job.version_id);
  check(found.hash === version.file_hash, 409, "The stored file is not the one that was uploaded");
  // What an earlier reading had and this one has not.
  deps.db
    .prepare("UPDATE bim_elements SET deleted_at=?,updated_at=?,updated_by=? WHERE version_id=? AND job_id<>? AND deleted_at IS NULL")
    .run(instant(deps), instant(deps), s.me, version.id, job.id);
  const { state, ...judged } = judge(g, version, found),
    old = reportRow(s, version.id);
  s.save(
    reports,
    {
      project_id: g.projectId,
      version_id: version.id,
      job_id: job.id,
      element_count: found.elements,
      steel_count: found.steel.bars + found.steel.meshes,
      milliseconds,
      peak_memory_mb: memoryMb ?? null,
      report_json: JSON.stringify({ ...found, ...judged }),
    },
    old,
  );
  // One line in the audit for the elements of a file, not one for each of them.
  audit(deps.db)(g.actor, {
    entity: "bim_elements",
    entityId: version.id,
    action: "create",
    after: { event: "Elements read", elements: found.elements, job: job.id },
  });
  s.save(
    jobs,
    { state: "DONE", finished_at: instant(deps), peak_memory_mb: memoryMb ?? null, message: null },
    s.find(jobs, job.id),
  );
  const now = closed.includes(version.state) ? version : moveVersion(g, version, state);
  emit(deps, g.actor, "bim.version.ready", { ...versionFields(now), state: now.state, elements: found.elements });
}
function failed(g, job, words, final) {
  const { deps, s } = g,
    row = s.find(jobs, job.id),
    over = final || row.tries >= most;
  atomic(deps.db, () => {
    s.save(jobs, { state: over ? "FAILED" : "WAITING", finished_at: over ? instant(deps) : null, message: words }, row);
    if (!over) return;
    const version = s.find(versions, job.version_id);
    // A file that gave nothing leaves nothing. A reading before this one stays.
    if (!reportRow(s, version.id)) deps.db.prepare("DELETE FROM bim_elements WHERE version_id=?").run(version.id);
    if (!closed.includes(version.state)) moveVersion(g, version, "FAILED", words);
    emit(deps, g.actor, "bim.version.failed", { ...versionFields(version), reason: words });
  });
}
// What the reading does is done for the person who asked for it.
const scopeOf = (deps, job) => {
  const actor = { companyId: job.company_id, userId: job.created_by, roles: [], permissions: [] };
  return { deps, actor, s: store(deps, actor), projectId: job.project_id };
};
const wishes = (s) => ({ shapeVolume: optionOf(s, shapeKey), keepSets: optionOf(s, setsKey) });
const begin = (g, job) => g.s.save(jobs, { state: "RUNNING", tries: job.tries + 1, started_at: instant(g.deps), message: null }, job);
const source = (g, job) => files(g.deps).diskPath(g.s.find(versions, job.version_id).file_id);
/** In the same process and at once: for the small files of the demo. */
export function readHere(deps, actor, versionId) {
  const s = store(deps, actor),
    version = s.find(versions, versionId),
    g = { deps, actor, s, projectId: version.project_id },
    job = s.find(jobs, askForReading(g, version)),
    from = performance.now();
  begin(g, job);
  const { elements, report } = readElements(source(g, job), wishes(s));
  saveElements(g, job, elements);
  finished(g, job, { ...report, milliseconds: Math.round(performance.now() - from) });
}
// ---------- the process ----------
const noAnswer = "The reading stopped before it was finished",
  tooLong = "The reading took longer than the setting allows",
  tooLarge = "The reading needed more memory than the setting allows";
function inItsOwnProcess(path, folder, options, { memory, minutes }, started) {
  return new Promise((resolve) => {
    const child = fork(script, [path, folder, JSON.stringify(options)], {
      execArgv: ["--max-old-space-size=" + memory],
      // No key and no password of the ERP goes along.
      env: {},
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    let late = false,
      said = "";
    const clock = setTimeout(() => {
      late = true;
      child.kill("SIGKILL");
    }, minutes * 60000);
    child.stderr.on("data", (x) => (said = (said + x).slice(-4000)));
    try {
      setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      // A system without priorities reads the file all the same.
    }
    started(child);
    const end = (code) => {
      clearTimeout(clock);
      resolve(code === 0 ? null : late ? tooLong : /heap out of memory|Invalid (array|string) length/i.test(said) ? tooLarge : noAnswer);
    };
    child.once("error", () => end(-1));
    child.once("close", end);
  });
}
async function readOne(deps, job, started, stopped) {
  const g = scopeOf(deps, job),
    folder = mkdtempSync(join(tmpdir(), "cls-model-"));
  try {
    begin(g, job);
    const limits = { memory: optionOf(g.s, memoryKey), minutes: optionOf(g.s, timeKey) },
      wrong = await inItsOwnProcess(source(g, job), folder, wishes(g.s), limits, started),
      fault = join(folder, "fault.json");
    // The server goes down: the next start finds this job open.
    if (stopped()) return;
    if (wrong) return failed(g, job, wrong, false);
    // What is wrong with the file itself does not change by reading it again.
    if (existsSync(fault)) return failed(g, job, JSON.parse(readFileSync(fault, "utf8")).words, true);
    let rows = [];
    const keep = async () => {
      if (rows.length) atomic(deps.db, () => saveElements(g, job, rows));
      rows = [];
      await new Promise(setImmediate);
    };
    for await (const line of createInterface({ input: createReadStream(join(folder, "elements.ndjson")) })) {
      rows.push(JSON.parse(line));
      if (rows.length === batch) await keep();
    }
    await keep();
    const report = JSON.parse(readFileSync(join(folder, "report.json"), "utf8"));
    atomic(deps.db, () => finished(g, job, report));
  } catch (e) {
    if (!(e instanceof FileFault)) console.error("Reading of a model failed", e.message);
    failed(g, job, e.status ? e.message : noAnswer, false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
/** The worker of the server. wake: there is a new file. idle: resolves when all is read. */
export function modelReading(deps) {
  let running = null,
    child = null,
    over = false;
  const next = () =>
    deps.db.prepare("SELECT * FROM bim_jobs WHERE state='WAITING' AND deleted_at IS NULL ORDER BY created_at,rowid LIMIT 1").get();
  // What a stop of the server left open goes back into the queue, once.
  for (const job of deps.db.prepare("SELECT * FROM bim_jobs WHERE state='RUNNING' AND deleted_at IS NULL").all()) failed(scopeOf(deps, job), job, noAnswer, false);
  async function work() {
    for (let job; !over && (job = next()); ) await readOne(deps, job, (c) => (child = c), () => over);
  }
  const wake = () => {
    running ??= work()
      .catch((e) => console.error("Reading of models failed", e.message))
      .finally(() => {
        running = null;
        if (!over && next()) setTimeout(wake, 1000).unref();
      });
    return running;
  };
  return {
    wake: () => void setImmediate(wake),
    idle: wake,
    process: () => child,
    stop() {
      over = true;
      child?.kill("SIGKILL");
    },
  };
}
export const routes = [["post", "/bim/versions/:id/convert", modelManage, convert, 202]];
