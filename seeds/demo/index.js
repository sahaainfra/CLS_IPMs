import { seedCaptures } from "./captures.js";
import { seedHome } from "./home.js";
import { seedNumbering } from "./numbering.js";
import { seedRevisions } from "./revisions.js";
import { seedWorkflow } from "./workflow.js";
import { seedUsers } from "./users.js";
import { seedTwoProjects } from "./two-projects.js";
export function loadDemo(env = process.env) {
  const db = new Map();
  seedTwoProjects(db, env);
  return db;
}

import { transaction } from "../../src/server/platform/db/index.js";
import {
  createCompany,
  storeDemoRecord,
} from "../../src/server/modules/core/demo.js";
import { seedFlags } from "./flags.js";
export function seedDemo(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  if (!config.password?.trim())
    throw Error("DEMO_PASSWORD is required for demo users");
  return transaction(db, () => {
    const changes = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = changes();
    createCompany(db, {
      code: "CLS",
      name: "CLS Infra",
      address: "Hyderabad, Telangana",
      gstin: "36XXXXX0000X1ZX",
    });
    seedFlags(db, config);
    const records = loadDemo({ NODE_ENV: config.mode, ERP_DEMO_SEED: "true" });
    for (const [key, record] of records)
      if (key !== "CLS" && !record.role) storeDemoRecord(db, "CLS", record);
    seedUsers(db, config);
    seedNumbering(db, config);
    seedWorkflow(db, config);
    seedRevisions(db, config);
    seedHome(db, config);
    seedCaptures(db, config);
    return changes() - before;
  });
}
