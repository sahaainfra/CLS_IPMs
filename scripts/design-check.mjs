// Pair two private ERP-073 capture roots. Missing data is a failure even if
// both runs omitted the same test, and a visual review must match the exact PNG.
import { createHash } from "node:crypto";
import {
  realpathSync,
  readFileSync,
  existsSync,
  globSync,
  writeFileSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const manifest = new URL(
  "../audit-reports/fresh-ui/ERP-073/baseline/",
  import.meta.url,
);
const read = (file) => readFileSync(file, "utf8").trim();
const hash = (data) => createHash("sha256").update(data).digest("hex");
const cases = new Map();
const screens = ["inventory.json", "supplement.json", "journeys.json"].flatMap(
  (name) => JSON.parse(read(new URL(name, manifest))),
);
if (!screens.length) throw Error("Empty capture inventory");
for (const screen of screens) {
  if (!screen.id || !screen.path || !screen.module)
    throw Error("Incomplete capture requirement");
  for (const lang of ["en", "te", "hi"]) {
    for (const [width, height] of [
      [360, 740],
      [390, 844],
      [768, 1024],
      [1280, 800],
    ]) {
      for (const mode of ["compact", "comfortable"]) {
        const id = [screen.id, lang, width, mode].join("-");
        if (cases.has(id)) throw Error("Duplicate requirement " + id);
        cases.set(id, { screen, lang, width, height, mode });
      }
    }
  }
}
export function inspect(root) {
  const results = new Map();
  const errors = [];
  const files = globSync(
    [
      "matrix/*/cases.jsonl",
      "billing-audit/*/cases.jsonl",
      "journeys2/cases.jsonl",
    ],
    { cwd: root },
  );
  for (const file of files) {
    const folder = dirname(file);
    const journey = folder === "journeys2";
    const log = read(resolve(root, file));
    if (!log) {
      errors.push("Empty " + file);
      continue;
    }
    for (const line of log.split("\n")) {
      const r = JSON.parse(line),
        c = cases.get(r.id);
      if (!c || results.has(r.id)) {
        errors.push((!c ? "Unexpected " : "Duplicate ") + r.id);
        continue;
      }
      const { screen } = c;
      const faults = journey ? r.faults : r.issues;
      const problems = [];
      if (!Array.isArray(faults)) problems.push("no assertions");
      if (
        !["lang", "width", "height", "mode"].every(
          (key) => r[key] === c[key],
        ) ||
        r.user !== screen.user
      )
        problems.push("fixture mismatch");
      if (journey) {
        if (r.route !== screen.path || !screen.journey)
          problems.push("journey mismatch");
      } else {
        const a = r.actual;
        if (
          r.surface !== screen.id ||
          screen.journey ||
          !folder.endsWith("/" + screen.module)
        )
          problems.push("surface mismatch");
        if (
          !a ||
          a.route !== screen.path ||
          a.lang !== c.lang ||
          !a.content ||
          a.loading ||
          (!a.root && !a.matches)
        )
          problems.push("page mismatch");
        if (a && Array.isArray(faults)) {
          if (a.headings !== 1 || !a.heading) faults.push("semantic heading");
          if (a.nested) faults.push("nested interactive");
        }
        if (r.marker && !a?.matches) problems.push("missing marker");
        if (a?.project && a.project !== "all" && !r.scope?.includes(a.project))
          problems.push("unauthorized project");
        if (screen.user && !r.scope?.length)
          problems.push("missing authorized scope");
      }
      const image = folder + "/" + r.id + ".png";
      if (!journey && r.image !== screen.module + "/" + r.id + ".png")
        problems.push("invalid image reference");
      const source = resolve(root, image);
      if (!existsSync(source)) problems.push("missing image");
      else {
        const png = readFileSync(source);
        if (
          hash(png) !== r.sha256 ||
          png.length < 57 ||
          png.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
          png.readUInt32BE(8) !== 13 ||
          png.toString("ascii", 12, 16) !== "IHDR" ||
          png.toString("hex", png.length - 12) !== "0000000049454e44ae426082" ||
          png.readUInt32BE(16) !== c.width ||
          png.readUInt32BE(20) !== c.height
        )
          problems.push("invalid image");
      }
      results.set(r.id, {
        image,
        sha256: r.sha256,
        scope: r.scope,
        project: r.actual?.project,
        marker: r.marker,
        faults: Array.isArray(faults) ? [...new Set(faults)] : [],
        problems,
      });
    }
  }
  return { results, errors };
}
export function compare(before, after, review = {}) {
  const counts = {},
    rows = [],
    errors = [...before.errors, ...after.errors];
  for (const [id, { screen }] of cases) {
    const a = before.results.get(id),
      b = after.results.get(id);
    const status = !a
      ? "missing baseline"
      : !b
        ? "unrun"
        : a.problems.length || b.problems.length
          ? "evidence gap"
          : a.marker && !b.marker
            ? "marker dropped"
            : !isDeepStrictEqual(a.scope, b.scope) || a.project !== b.project
              ? "scope changed"
              : b.faults.length
                ? a.faults.length
                  ? "existing flag"
                  : "new flag"
                : a.faults.length
                  ? "cleared flag"
                  : "clear";
    const inspected =
      !!b?.sha256 &&
      review[id]?.sha256 === b.sha256 &&
      review[id]?.result === "pass" &&
      typeof review[id]?.reviewer === "string" &&
      review[id].reviewer.trim().length > 0;
    counts[status] = (counts[status] || 0) + 1;
    rows.push({
      id,
      module: screen.module,
      status,
      inspected,
      before: a,
      after: b,
    });
  }
  const unreviewed = rows.filter((r) => !r.inspected).length;
  return { expected: cases.size, counts, unreviewed, errors, rows };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base, candidate, output, review] = process.argv.slice(2);
  if (
    !base ||
    !candidate ||
    !output ||
    realpathSync(base) === realpathSync(candidate)
  )
    throw Error(
      "Provide separate baseline and candidate roots and a new local report filename",
    );
  const result = compare(
    inspect(base),
    inspect(candidate),
    review ? JSON.parse(read(review)) : {},
  );
  const lineage = JSON.parse(read(new URL("manifest.json", manifest)));
  const revisions = [];
  for (const dir of [base, candidate]) {
    const commit = resolve(dir, "commit");
    if (!existsSync(commit) || !/^[a-f0-9]{40}$/.test(read(commit)))
      result.errors.push("Missing revision");
    else revisions.push(read(commit));
  }
  if (revisions[0] !== lineage.commit) result.errors.push("Wrong baseline");
  if (revisions[1] === revisions[0])
    result.errors.push("Candidate repeats baseline");
  result.revisions = revisions;
  for (const dir of ["matrix", "billing-audit", "journeys2"]) {
    if (
      !existsSync(resolve(base, dir, "exit")) ||
      read(resolve(base, dir, "exit")) !== "0"
    )
      result.errors.push("Baseline " + dir + " incomplete");
  }
  const expectedPaths = new Set(
    screens.filter((s) => s.user && !s.journey).map((s) => s.path),
  );
  for (const dir of [base, candidate]) {
    const file = resolve(dir, "roles.json");
    if (!existsSync(file)) {
      result.errors.push("Missing access matrix");
      continue;
    }
    const grants = JSON.parse(read(file));
    const actualPaths = new Set(
      Object.values(grants).flatMap((user) =>
        user.entries.map((entry) => entry.path),
      ),
    );
    for (const path of actualPaths)
      if (!expectedPaths.has(path)) result.errors.push("Unknown path " + path);
    for (const path of expectedPaths)
      if (!actualPaths.has(path)) result.errors.push("Missing path " + path);
    for (const s of screens.filter((s) => s.user && !s.journey)) {
      const entry = grants[s.user]?.entries.find((e) => e.path === s.path);
      if (!entry || entry.permission !== s.permission || entry.flag !== s.flag)
        result.errors.push("Permission or feature mismatch " + s.id);
    }
  }
  for (const dir of ["matrix", "billing-audit", "journeys2"]) {
    const exit = resolve(candidate, dir, "exit");
    if (!existsSync(exit) || read(exit) !== "0")
      result.errors.push("Candidate " + dir + " not green");
  }
  writeFileSync(output, JSON.stringify(result, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  const { rows, ...summary } = result;
  console.log(JSON.stringify(summary));
  if (
    result.errors.length ||
    result.unreviewed ||
    rows.some((r) => !["clear", "cleared flag"].includes(r.status))
  )
    process.exitCode = 1;
}
