import { readFileSync, writeFileSync } from "node:fs";
const path = "src/shared/words/room.json";
const rooms = process.argv.includes("--refresh")
  ? {}
  : JSON.parse(readFileSync(path, "utf8"));
for (const line of readFileSync(process.argv[2], "utf8").trim().split("\n")) {
  if (!line) continue;
  const { id, px, size, place, path } = JSON.parse(line);
  if (
    px > 0 &&
    size > 0 &&
    path.startsWith("/") &&
    (!Object.hasOwn(rooms, id) || rooms[id].px > px)
  )
    rooms[id] = { px, size, place, path };
}
writeFileSync(
  path,
  JSON.stringify(
    Object.fromEntries(
      Object.entries(rooms).sort(([a], [b]) => a.localeCompare(b, "en")),
    ),
    null,
    2,
  ) + "\n",
);
