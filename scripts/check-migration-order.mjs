// A new migration must sort after every migration already on origin/main.
// Otherwise the runner (src/server/platform/db/index.js) refuses to start with
// "Migration history mismatch" on a database that has applied main's migrations.
// Run `git fetch origin` first so that origin/main is current.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const isUp = (file) => file.endsWith(".up.sql");
const onMain = execFileSync(
  "git",
  ["ls-tree", "-r", "--name-only", "origin/main", "migrations/"],
  { cwd: root, encoding: "utf8" },
)
  .split("\n")
  .filter(isUp)
  .map((path) => path.slice("migrations/".length))
  .sort();
const latest = onMain.at(-1);
const known = new Set(onMain);
const early = readdirSync(new URL("../migrations/", import.meta.url))
  .filter((file) => isUp(file) && !known.has(file) && latest && file < latest)
  .sort();

if (early.length) {
  console.error(
    "Migration order check failed. These new migrations sort before " +
      latest +
      " on origin/main:",
  );
  for (const file of early) console.error("  migrations/" + file);
  console.error("Give each one a later id, and update docs/erp/DB_CHANGES.md.");
  process.exit(1);
}
console.log(
  "Migration order check passed: every new migration sorts after " +
    (latest ?? "(none on origin/main)") +
    ".",
);
