import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { createApp } from "../src/server/app.js";
import express from "express";
import { mkdtempDisposableSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";

import { seedTwoProjects } from "../seeds/demo/two-projects.js";
export function seedFixture(db, password,fileRoot=undefined) {
  return seedTwoProjects(db, {
    NODE_ENV: "test",
    ERP_DEMO_SEED: "true",
    DEMO_PASSWORD: password,
  },fileRoot);
}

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

// A Vite build can change NODE_ENV inside a reused Playwright worker.
// Restore it so later tests load matching React and renderer builds.
export async function projectServer(
  password,
  deliver = () => {},
  seed = seedFixture,
  clock = Date.now,
  { databasePath = ":memory:", ...settings } = {},
) {
  const directory = mkdtempDisposableSync(join(tmpdir(), "cls-admin-"));
  const files = mkdtempDisposableSync(join(tmpdir(), "cls-file-test-"));
  const db = openDatabase(databasePath);
  let server;
  function close() {
    server?.close();
    db.close();
    directory.remove();
    files.remove();
  }
  try {
    const previous = process.env.NODE_ENV;
    try {
      const { build } = await import("vite");
      await build({ logLevel: "error", build: { outDir: directory.path } });
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
    migrateUp(db);
    seed(db, password,files.path);
    const app = createApp({
      clock,
      db,
      config: { mode: "test", demo: true, password, fileRoot: files.path, ...settings },
      deliver,
    });
    server = express()
      .use(express.static(directory.path))
      .use(app)
      .listen(0, "127.0.0.1");
    await once(server, "listening");
    return { db, base: "http://127.0.0.1:" + server.address().port, close };
  } catch (error) {
    close();
    throw error;
  }
}
