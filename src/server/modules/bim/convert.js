// The reading of one model file, in a process of its own. It never opens the database of
// the ERP: it gets a path, an empty folder and the options, and leaves files there.
import { closeSync, openSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { readElements } from "./reader/elements.js";
import { FileFault } from "./reader/step.js";
const [path, folder, options] = process.argv.slice(2);
try {
  const from = performance.now(),
    { elements, report } = readElements(path, JSON.parse(options)),
    out = openSync(join(folder, "elements.ndjson"), "w");
  for (let i = 0; i < elements.length; i += 500)
    writeSync(out, elements.slice(i, i + 500).map((e) => JSON.stringify(e) + "\n").join(""));
  closeSync(out);
  // Written last: its presence says that the reading is whole.
  writeFileSync(
    join(folder, "report.json"),
    JSON.stringify({
      ...report,
      milliseconds: Math.round(performance.now() - from),
      memoryMb: Math.ceil(process.resourceUsage().maxRSS / 1024),
    }),
  );
} catch (e) {
  if (!(e instanceof FileFault)) throw e;
  writeFileSync(join(folder, "fault.json"), JSON.stringify({ words: e.message }));
}
