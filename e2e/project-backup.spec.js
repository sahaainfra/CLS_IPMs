import { say } from "../src/shared/words/say.js";
import { test, expect } from "@playwright/test";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedDemo } from "../seeds/demo/index.js";
import { projectServer, projectSession } from "./two-projects-fixture";
import { noOverflow, bigEnough } from "./cls-page-helpers";

const folder = "audit-reports/fresh-ui/PBK-A/";
let server, local, remote;
const messages = [];
const code = () => messages.at(-1).code;
// A throwaway key and a second volume, as tests/backups.test.js uses.
test.use({
  baseURL: [
    async ({}, use) => {
      local = mkdtempSync(join(tmpdir(), "cls-pack-e2e-"));
      remote = mkdtempSync("/dev/shm/cls-pack-e2e-");
      writeFileSync(join(local, "key"), randomBytes(32), { mode: 0o600 });
      const { DEMO_PASSWORD } = parseEnv(readFileSync(".env.example", "utf8"));
      server = await projectServer(
        DEMO_PASSWORD,
        (m) => messages.push(m),
        Object.assign(
          (db, password, fileRoot) =>
            seedDemo(db, { mode: "test", demo: true, password, fileRoot }),
          { startsFrom: "demo" },
        ),
        Date.now,
        {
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
const post = (page, path, data) =>
  page.request.post("/api/v1/" + path, {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data,
  });
async function approve(page, user, taskId) {
  await projectSession(page, user, code);
  const r = await post(page, "workflow/tasks/" + taskId + "/act", {
    action: "approve",
  });
  expect(r.ok(), await r.text()).toBe(true);
  return (await r.json()).data.taskId;
}
const open = (page) => page.goto("/#/admin/backups?project=all&tab=project");

test("a project is backed up, asked for, approved and downloaded once", async ({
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
          : 1280,
    phone = width < 768;
  await page.setViewportSize({
    width,
    height: phone ? 740 : width === 768 ? 1024 : 800,
  });
  await projectSession(page, "it.admin", code);
  expect(
    (await post(page, "ops/backups/location", { target: "second" })).ok(),
  ).toBe(true);

  await page.goto("/#/admin/backups?project=all");
  await expect(page.locator("h1")).toHaveText("Backups");
  await expect(
    page.getByRole("button", { name: "Run backup now" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Project-wise" }).click();
  await expect(page.locator(".packs")).toContainText("Not yet");
  await page.getByRole("button", { name: "Back up all now" }).click();
  await expect(page.locator(".packs")).toContainText("Verified", {
    timeout: 60000,
  });
  const box = phone
    ? page.locator(".packCard").filter({ hasText: "Lakeview Residency" })
    : page.locator(".packTable tr").filter({ hasText: "Lakeview Residency" });
  if (phone) await box.locator(".packName").click();
  await expect(page.locator(".packDetail")).toContainText("Lakeview Residency");
  const entry = page.locator(".packDetail .entry").first();
  await expect(entry).toContainText("Verified");
  await entry.getByRole("button", { name: "Keep for ever" }).click();
  await expect(entry).toContainText("Kept for ever");
  await entry.getByRole("button", { name: "Check again" }).click();
  // The check waits for the other project's pack, one job at a time.
  await expect(
    entry.getByRole("button", { name: "Check again" }),
  ).toBeVisible({ timeout: 60000 });
  await expect
    .poll(
      async () =>
        (
          await (await page.request.get("/api/v1/ops/project-backups")).json()
        ).data.projects.map((p) => p.latest.state),
      { timeout: 60000 },
    )
    .toEqual(["Verified", "Verified"]);
  await page.getByRole("status").getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".packs")).not.toContainText("Running");
  await noOverflow(page);
  await bigEnough(page);
  await page.screenshot({
    path: folder + width + "-projects.png",
    fullPage: true,
  });

  await box
    .getByRole("button", { name: "Download", exact: true })
    .first()
    .click();
  const sheet = page.locator("dialog.packSheet");
  await expect(sheet).toContainText("Super Admin → Director");
  await sheet.getByRole("radio", { name: /Readable copy/ }).check();
  await sheet.getByLabel("Reason").fill("Client handover");
  await page.screenshot({ path: folder + width + "-download.png" });
  const asked = page.waitForResponse((r) =>
    r.url().endsWith("/download-request"),
  );
  await sheet.getByRole("button", { name: "Ask for approval" }).click();
  const { taskId } = (await (await asked).json()).data;
  await expect(box).toContainText("Waiting for approval");

  const next = await approve(page, "super.admin", taskId);
  await approve(page, "ravi.s", next);
  await projectSession(page, "it.admin", code);
  await open(page);
  page.once("dialog", (d) => d.accept());
  const saved = page.waitForEvent("download");
  await box
    .getByRole("button", { name: "Download", exact: true })
    .first()
    .click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^LVR-A-\d{4}-\d{2}-\d{2}\.zip$/);
  const bytes = readFileSync(await file.path());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.includes("excel/Budget.xlsx")).toBe(true);
  // The approval is used, so the button asks again.
  await expect(page.getByRole("status")).toContainText("Downloaded");
  await box
    .getByRole("button", { name: "Download", exact: true })
    .first()
    .click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();

  // Telugu and Comfortable keep the same page without cut words.
  await page.request.post("/api/v1/ops/project-backups/NH44-B/run", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: {},
  });
  server.db.exec("UPDATE iam_users SET language='te' WHERE login='it.admin'");
  await projectSession(page, "it.admin", code);
  await open(page);
  await expect(page.getByRole("tab", { name: say("te", "Project-wise") })).toBeVisible();
  await expect(page.locator(".packs")).toContainText(say("te", "Verified"));
  await noOverflow(page);
  await page.screenshot({
    path: folder + width + "-projects-te.png",
    fullPage: true,
  });
});

test("a Project Director sees dates and states only, others are refused", async ({
  page,
}) => {
  await projectSession(page, "swathi.g");
  expect((await page.request.get("/api/v1/ops/project-backups")).status()).toBe(
    403,
  );
  // Leave this Project Director with the bridge project only.
  server.db.exec(
    "UPDATE iam_assignments SET deleted_at='2026-12-24' WHERE user_id='CLS:mahesh.r' AND project_id='LVR-A'",
  );
  await projectSession(page, "mahesh.r", code);
  await open(page);
  await expect(page.locator("h1")).toHaveText("Backups");
  await expect(page.locator(".packs")).toContainText("NH-44");
  await expect(page.locator(".packs")).not.toContainText("Lakeview");
  await expect(page.getByRole("button", { name: "Back up now" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
});
