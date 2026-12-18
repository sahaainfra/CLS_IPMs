import { readdirSync, statSync } from "node:fs";
// Use Vite's default JS chunk warning threshold until an ERP budget is supplied.
const limit = 500000;
const files = readdirSync("../../../../dist/frame/assets").filter((file) => file.endsWith(".js"));
if (!files.length) throw Error("Run the frame build first");
for (const file of files) {
  const bytes = statSync("../../../../dist/frame/assets/" + file).size;
  console.log(file, bytes, "bytes, limit", limit);
  if (bytes > limit) process.exitCode = 1;
}
