import { hrProjects } from "./hr.js";
import { provisionHr } from "../../src/server/modules/hr/index.js";
import { designations } from "./designations.js";
import { provisionDirectory } from "../../src/server/modules/iam/directory.js";
import { accessProjects } from "./iam.js";
import { provisionAccess } from "../../src/server/modules/iam/access.js";
import { setups } from "./core.js";
import { provisionSetup } from "../../src/server/modules/core/setup.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { transaction } from "../../src/server/platform/db/index.js";
import { identity } from "../../src/server/platform/authz/index.js";
import { createCompany } from "../../src/server/modules/core/demo.js";
import { createProject } from "../../src/server/modules/proj/index.js";
import { seedUsers } from "./users.js";
import { seedFlags } from "./flags.js";
import { seedNumbering } from "./numbering.js";
import { projects } from "./catalog.js";
export { projects, people } from "./catalog.js";

const actor = (db, login) =>
  identity(
    db,
    db
      .prepare(
        "SELECT * FROM iam_users WHERE company_id='CLS' AND demo=1 AND login=? AND deleted_at IS NULL",
      )
      .get(login),
  );

export function seedCoreRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  function populate() {
    const before = db.prepare("SELECT total_changes() AS n").get().n;
    const maker = actor(db, "admin.cls"),
      approver = actor(db, "sridhar.v");
    for (const setup of setups)
      provisionSetup({ db, config }, maker, approver, setup);
    return db.prepare("SELECT total_changes() AS n").get().n - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
export function seedIamRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = count();
    const maker = actor(db, "sridhar.v"),
      admin = actor(db, "admin.cls");
    provisionDirectory(db, maker, accessProjects, designations);
    for (const data of accessProjects)
      provisionAccess({ db, config }, maker, {
        ...data,
        manager: actor(db, data.manager),
        admin,
      });
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
export function seedHrRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = count();
    const hr = actor(db, "suresh.k"),
      maker = actor(db, "swathi.g");
    for (const data of hrProjects)
      provisionHr({ db, config }, hr, maker, {
        ...data,
        manager: actor(db, data.manager),
      });
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
export const moduleRows = [seedCoreRows, seedIamRows, seedHrRows];
export function seedTwoProjects(db, env = process.env) {
  const config = loadConfig(env);
  if (!config.demo) throw Error("Demo seeding disabled");
  if (!config.password?.trim())
    throw Error("DEMO_PASSWORD is required for demo users");
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = count();
    createCompany(db, {
      code: "CLS",
      name: "CLS Infra",
      address: "Hyderabad, Telangana",
      gstin: "36XXXXX0000X1ZX",
    });
    seedFlags(db, config);
    seedUsers(db, config);
    seedNumbering(db, config);
    const manager = identity(
      db,
      db
        .prepare(
          "SELECT * FROM iam_users WHERE id=? AND demo=1 AND deleted_at IS NULL",
        )
        .get("CLS:sravani.t"),
    );
    for (const p of projects) {
      const [start, end] = p.dates;
      const [year, month] = end.split("-").map(Number);
      createProject(db, manager, {
        ...p,
        valuePaise: p.value * 1_000_000_000,
        startDate: start + "-01",
        endDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
      });
    }
    for (const seed of moduleRows) seed(db, config);
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
