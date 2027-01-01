import { buildClient } from "./build-client.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { createApp } from "../src/server/app.js";
import express from "express";
import { mkdtempDisposableSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";

import { seedTwoProjects } from "../seeds/demo/two-projects.js";
import { loadDemo, openDemo } from "../tests/helpers/seeded.js";
export function seedFixture(db, password,fileRoot=undefined) {
  return seedTwoProjects(db, {
    NODE_ENV: "test",
    ERP_DEMO_SEED: "true",
    DEMO_PASSWORD: password,
  },fileRoot);
}

// The rows that a kept copy already holds. A seed that starts with seedDemo says
// "demo": it then runs on a database that has those rows and adds only its own.
seedFixture.startsFrom = "two-projects";

// Browser tests share the real seeded Express server started by test-dev.
export async function projectSession(page, user, otp = null) {
  const { signIn } = await import("./frame-review.js");
  await page.goto("about:blank");
  await page.context().clearCookies();
  await signIn(page, user, otp);
  const response = await page.request.get("/api/v1/ui/context-options");
  if (!response.ok()) throw Error("Project context unavailable");
  return (await response.json()).data.projects;
}

// Keep each server, database, upload root and clock independent.
export async function projectServer(
  password,
  deliver = () => {},
  seed = seedFixture,
  clock = Date.now,
  { databasePath = ":memory:", ...settings } = {},
) {
  // Standalone fixture calls outside Playwright still build their own client.
  const shared = process.env.TEST_WORKER_INDEX !== undefined && process.env.CLS_E2E_CLIENT;
  let local;
  const files = mkdtempDisposableSync(join(tmpdir(), "cls-file-test-"));
  const ready = { password, fileRoot: files.path },
    inFile = databasePath !== ":memory:";
  const db =
    inFile && seed.startsFrom
      ? openDemo(databasePath, ready, seed.startsFrom)
      : openDatabase(databasePath);
  let server;
  function close() {
    server?.close();
    db.close();
    local?.remove();
    files.remove();
  }
  try {
    if (!shared) local = await buildClient();
    if (!seed.startsFrom) migrateUp(db);
    else if (!inFile) loadDemo(db, ready, seed.startsFrom);
    if (seed !== seedFixture) seed(db, password, files.path);
    const app = createApp({
      clock,
      db,
      config: { mode: "test", demo: true, password, fileRoot: files.path, ...settings },
      deliver,
    });
    server = express()
      .use(express.static(shared || local.path))
      .use(app)
      .listen(0, "127.0.0.1");
    await once(server, "listening");
    return { db, base: "http://127.0.0.1:" + server.address().port, close };
  } catch (error) {
    close();
    throw error;
  }
}
