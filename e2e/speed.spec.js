import { test, expect } from "@playwright/test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedDemo } from "../seeds/demo/index.js";
import { fill } from "../tests/helpers/large.js";
import { projectServer, projectSession } from "./two-projects-fixture";
import { noOverflow, bigEnough } from "./cls-page-helpers";

const folder = "audit-reports/fresh-ui/FX-C/";
let server, local, remote;
const messages = [];
const code = () => messages.at(-1).code;
test.use({
  baseURL: [
    async ({}, use) => {
      local = mkdtempSync(join(tmpdir(), "cls-speed-e2e-"));
      remote = mkdtempSync("/dev/shm/cls-speed-e2e-");
      writeFileSync(join(local, "key"), randomBytes(32), { mode: 0o600 });
      const { DEMO_PASSWORD } = parseEnv(readFileSync(".env.example", "utf8"));
      server = await projectServer(
        DEMO_PASSWORD,
        (m) => messages.push(m),
        Object.assign(
          (db, password, fileRoot) => {
            seedDemo(db, { mode: "test", demo: true, password, fileRoot });
            fill(db, fileRoot, {
              approvals: 1000,
              events: 100,
              postings: 10,
              messages: 150,
              audits: 0,
              files: 8,
              fileBytes: 1024,
            });
          },
          { startsFrom: "demo" },
        ),
        Date.now,
        {
          databasePath: join(local, "cls.sqlite"),
          backupKeyFile: join(local, "key"),
          backupRoot: join(local, "backup"),
          backupTargets: { second: remote },
        },
      );
      try {
        await use(server.base);
      } finally {
        server.close();
        rmSync(local, { recursive: true, force: true });
        rmSync(remote, { recursive: true, force: true });
      }
    },
    { timeout: 120000 },
  ],
});
test("long lists open page by page and a backup shows Running, then its result", async ({
  page,
}) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(20000);
  mkdirSync(folder, { recursive: true });
  const width =
    page.viewportSize().width < 768
      ? 360
      : page.viewportSize().width < 1024
        ? 768
        : 1280;
  await page.setViewportSize({
    width,
    height: width === 360 ? 740 : width === 768 ? 1024 : 800,
  });
  const shot = (name) =>
    page.screenshot({ path: folder + width + "-" + name + ".png" });

  await projectSession(page, "ramesh.p", code);
  await page.goto("/#/work?chip=Done");
  // The count covers every finished item, not only the 200 sent to the list.
  await expect(page.getByText(/^Done \d{3}$/)).toBeVisible();
  await expect(page.locator(".wfItem")).toHaveCount(25);
  await noOverflow(page);
  await shot("work-done");
  await page.goto("/#/work/approvals?chip=Done&project=LVR-A");
  await expect(page.locator(".wfItem")).toHaveCount(25);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Previous", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".wfItem")).toHaveCount(25);
  await noOverflow(page);
  await bigEnough(page);
  await shot("approvals-done");

  await projectSession(page, "it.admin", code);
  const saved = await page.request.post("/api/v1/ops/backups/location", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { target: "second" },
  });
  expect(saved.ok()).toBe(true);
  await page.goto("/#/admin/backups?project=all");
  await page.getByLabel("Reason").fill("Before the audit");
  await page.getByRole("button", { name: "Run backup now" }).click();
  const latest = page.locator(".ops details", { hasText: "monthly" }).last();
  await expect(page.locator(".ops")).toContainText(/Running/);
  await shot("backup-running");
  await expect(latest.locator("summary")).toContainText("Verified", {
    timeout: 60000,
  });
  await expect(page.locator(".resultNote")).toContainText("Verified");
  await latest.locator("summary").click();
  await expect(latest).toContainText("Before the audit");
  await noOverflow(page);
  await bigEnough(page);
  await shot("backup-verified");
});
