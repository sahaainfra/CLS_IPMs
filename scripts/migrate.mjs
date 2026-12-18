import { loadConfig } from "../src/server/platform/config/index.js";
import {
  openDatabase,
  migrateUp,
  migrateDown,
} from "../src/server/platform/db/index.js";
const db = openDatabase(loadConfig().path);
try {
  const down = process.argv[2] === "down";
  const applied = down ? migrateDown(db) : migrateUp(db);
  console.log(
    applied.length
      ? (down ? "Reverted " : "Applied ") + applied.join(", ")
      : "Nothing to apply",
  );
} finally {
  db.close();
}
