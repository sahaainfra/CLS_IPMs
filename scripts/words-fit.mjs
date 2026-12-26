import { spawnSync } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const module = process.argv.find((s) => s.startsWith("--module="))?.slice(9);
const dir = mkdtempSync(join(tmpdir(), "words-fit-"));
console.log("Measurements and failures", dir);
const result = spawnSync(
  "npx",
  ["playwright", "test", "e2e/words-fit.spec.js"],
  {
    stdio: "inherit",
    env: { ...process.env, WORDS_MEASURE: dir, WORDS_MODULE: module || "" },
  },
);
const file = join(dir, "widths.jsonl");
if (existsSync(file)) {
  const generated = spawnSync(
    process.execPath,
    ["scripts/words-room.mjs", file, ...(module ? [] : ["--refresh"])],
    { stdio: "inherit" },
  );
  if (generated.status !== 0) process.exitCode = 1;
}
if (result.status !== 0) process.exitCode = 1;
