import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { loadConfig } from "../src/server/platform/config/index.js";
import { openDatabase } from "../src/server/platform/db/index.js";
import { seedDemo } from "../seeds/demo/index.js";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { seedPostings } from "../seeds/demo/postings.js";
const config = loadConfig();
if (!config.demo)
  throw Error(
    "Demo seeding disabled. Set ERP_DEMO_SEED=true in development or test.",
  );
const db = openDatabase(config.path);
try {
  console.log(
    "Rows written including audit:",
    seedDemo(db, config) +
      seedAccountsPeople(db, config) +
      // The books open last: they post the papers of every step before.
      seedPostings(db, config),
  );
  if (process.argv.includes("--subcontractor-dashboard"))
    console.log(
      "Dashboard scenario rows including audit:",
      seedMaterial({ db, config }),
    );
} finally {
  db.close();
}
