import { provision } from "../../src/server/modules/iam/provision.js";
import { assignments } from "./catalog.js";
export function seedUsers(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  assignments.forEach(([name, role, scope], i) =>
    provision(db, {
      company: "CLS",
      name,
      role,
      login: name.toLowerCase().replace(" ", "."),
      mobile: String(i + 1).padStart(10, "0"),
      projects: [...scope].map(
        (x) => ({ A: "LVR-A", B: "NH44-B", C: null })[x],
      ),
      password: config.password,
    }),
  );
}
