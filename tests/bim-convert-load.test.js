import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { clock } from "./helpers/auth.js";
import { sampleModel } from "../seeds/demo/bim.js";
import { withBim } from "../src/server/modules/bim/index.js";
import { addVersion, createModel } from "../src/server/modules/bim/models.js";
import { modelReading } from "../src/server/modules/bim/reading.js";
import { provideFile } from "../src/server/modules/bim/uploads.js";
// The sample building many times over, each copy with numbers of its own.
function town(copies) {
  const text = sampleModel("no-quantities").toString("latin1"),
    start = text.indexOf("DATA;") + 5,
    end = text.lastIndexOf("ENDSEC;"),
    lines = text.slice(start, end),
    sign = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
  let body = "";
  for (let i = 0; i < copies; i++)
    body += lines
      .replace(/#(\d+)/g, (_, n) => "#" + (Number(n) + i * 10000))
      .replace(/\('([0-3])([0-9A-Za-z_$]{2})([0-9A-Za-z_$]{19})'/g, (_, a, _b, c) => `('${a}${sign[i >> 6]}${sign[i & 63]}${c}'`);
  return Buffer.from(text.slice(0, start) + body + text.slice(end), "latin1");
}
const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
test("the ERP answers as before while a large model is read", async (t) => {
  const reading = modelReading({ ...base, clock }),
    deps = withBim({ ...base, clock, bimReading: { wake() {} } }),
    planner = actor("anitha.r"),
    ask = await login("ramesh.p"),
    modelId = createModel(deps, planner, { projectId: "LVR-A", title: "Large model", building: "Town", discipline: "COMBINED" });
  async function times(n, still = () => true) {
    const out = [];
    while (out.length < n && still()) {
      const from = performance.now();
      await ask("ui/my-day");
      out.push(performance.now() - from);
    }
    return out;
  }
  await times(20);
  // Other test files run on the same machine: three rounds, and the best of them counts.
  const rounds = [];
  for (let round = 0; round < 3; round++) {
    const usual = middle(await times(60)),
      bytes = town(40 + round);
    addVersion(deps, planner, modelId, { uploadId: provideFile(deps, planner, { modelId, name: "town.ifc", bytes }) }, crypto.randomUUID());
    let reads = true;
    const done = reading.idle().then(() => (reads = false)),
      busy = await times(200, () => reads || !rounds.length);
    await done;
    rounds.push(middle(busy) / usual);
    t.diagnostic(`${(bytes.length / 1048576).toFixed(1)} MB, usual ${usual.toFixed(1)} ms, while reading ${middle(busy).toFixed(1)} ms in ${busy.length} calls`);
    if (rounds.at(-1) <= 1.5) break;
  }
  const report = db.prepare("SELECT element_count n,milliseconds,peak_memory_mb mb FROM bim_version_reports ORDER BY rowid DESC LIMIT 1").get();
  t.diagnostic(`${report.n} elements in ${report.milliseconds} ms with ${report.mb} MB`);
  assert.ok(report.n >= 417 * 40);
  assert.ok(Math.min(...rounds) <= 1.5, "times the usual time: " + rounds.map((r) => r.toFixed(2)).join());
});
