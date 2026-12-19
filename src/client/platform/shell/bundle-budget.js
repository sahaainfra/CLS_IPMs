import { readdirSync, statSync } from "node:fs";
// Use Vite's default JS chunk warning threshold until an ERP budget is supplied.
const limit = 500000;
const assets = process.argv[2] ?? "../../../../dist/frame/assets";
const files = readdirSync(assets).filter((file) => file.endsWith(".js"));
if (!files.length) throw Error("Run the build first");
for (const file of files) {
  const bytes = statSync(assets + "/" + file).size;
  console.log(file, bytes, "bytes, limit", limit);
  if (bytes > limit) process.exitCode = 1;
}
