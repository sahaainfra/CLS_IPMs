import { seedTwoProjects } from "../seeds/demo/two-projects.js";
export function seedFixture(db, password) {
  return seedTwoProjects(db, {
    NODE_ENV: "test",
    ERP_DEMO_SEED: "true",
    DEMO_PASSWORD: password,
  });
}

// Browser tests share the real seeded Express server started by test-dev.
export async function projectSession(page, user) {
  const { signIn } = await import("./frame-review.js");
  await page.goto("about:blank");
  await page.context().clearCookies();
  await signIn(page, user);
  const response = await page.request.get("/api/v1/ui/context-options");
  if (!response.ok()) throw Error("Project context unavailable");
  return (await response.json()).data.projects;
}
