import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { loadConfig } from "../src/server/platform/config/index.js";
import { openDatabase } from "../src/server/platform/db/index.js";
import { seedDemo } from "../seeds/demo/index.js";
const config = loadConfig();
if (!config.demo)
  throw Error(
    "Demo seeding disabled. Set ERP_DEMO_SEED=true in development or test.",
  );
const db = openDatabase(config.path);
try {
  console.log("Rows written including audit:", seedDemo(db, config));
  if (process.argv.includes("--subcontractor-dashboard"))
    console.log(
      "Dashboard scenario rows including audit:",
      seedDashboard({ db, config }),
    );
} finally {
  db.close();
}
