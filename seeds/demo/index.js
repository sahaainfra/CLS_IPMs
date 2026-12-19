import { seedCaptures } from "./captures.js";
import { seedHome } from "./home.js";

import { seedRevisions } from "./revisions.js";
import { seedWorkflow } from "./workflow.js";

import { seedTwoProjects } from "./two-projects.js";
import { transaction } from "../../src/server/platform/db/index.js";
import { storeDemoRecord } from "../../src/server/modules/core/demo.js";
import { coreRows, iamRows, hrRows } from "./catalog.js";
export function seedDemo(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  if (!config.password?.trim())
    throw Error("DEMO_PASSWORD is required for demo users");
  return transaction(db, () => {
    const changes = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = changes();
    seedTwoProjects(db, {
      NODE_ENV: config.mode,
      ERP_DEMO_SEED: String(config.demo),
      DEMO_PASSWORD: config.password,
    });
    for (const record of [...coreRows, ...iamRows, ...hrRows])
      storeDemoRecord(db, "CLS", record);
    seedWorkflow(db, config);
    seedRevisions(db, config);
    seedHome(db, config);
    seedCaptures(db, config);
    return changes() - before;
  });
}
