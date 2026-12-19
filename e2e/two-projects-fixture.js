import { seedTwoProjects } from "../seeds/demo/two-projects.js";
export function seedFixture(db, password) {
  return seedTwoProjects(db, {
    NODE_ENV: "test",
    ERP_DEMO_SEED: "true",
    DEMO_PASSWORD: password,
  });
}
