import { everySize } from "./admin-checks";
import { test, expect } from "@playwright/test";
import { core } from "../src/client/modules/core/index";
import { review } from "./frame-review";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { seedFixture } from "./two-projects-fixture";
import { createApp } from "../src/server/app.js";
import express from "express";
import { mkdtempDisposableSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";

// Isolate logins and writes from the shared server's rate limits and dashboard counts.
test.describe("Company pages", () => {
  let db, server, directory, base;
  const password = crypto.randomUUID();
  const errors = [];
  test.afterEach(() => expect(errors.splice(0)).toEqual([]));
  test.beforeAll(async () => {
    test.setTimeout(120000);
    const { build } = await import("vite");
    directory = mkdtempDisposableSync(join(tmpdir(), "cls-admin-"));
    await build({ logLevel: "error", build: { outDir: directory.path } });
    db = openDatabase(":memory:");
    migrateUp(db);
    seedFixture(db, password);
    const app = createApp({
      db,
      config: { mode: "test", demo: true, password },
    });
    server = express()
      .use(express.static(directory.path))
      .use(app)
      .listen(0, "127.0.0.1");
    await once(server, "listening");
    base = "http://127.0.0.1:" + server.address().port;
  });
  test.afterAll(async () => {
    server?.close();
    directory?.remove();
    db?.close();
  });
  test.beforeEach(async ({ page }) => {
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));
    const login = await page.request.post(base + "/api/v1/auth/login", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { user: "sridhar.v", password },
    });
    expect(login.status()).toBe(200);
  });
  everySize("Company administration", async (page, w) => {
    for (const { path, label } of [
      ...core.slice(1),
      { ...core[1], path: core[1].path + "?tab=print" },
    ]) {
      const name = path.split("/").pop().replace("?tab=", "-");
      await page.goto(
        base +
          "/?w=" +
          w +
          "#" +
          path +
          (path.includes("?") ? "&" : "?") +
          "project=all",
      );
      await expect(page.locator(".adminView h1").first()).toHaveText(label);
      await expect(page.locator(".setupRegister")).toBeVisible();
      if (path.includes("print"))
        await expect(page.locator(".chainGrid>div")).toHaveCount(7);
      else if (path.includes("company-settings"))
        await expect(page.locator("[name=name]")).toHaveValue("CLS Infra");
      else await expect(page.locator(".setupGroup")).toHaveCount(2);
      const check = () =>
        review(
          page,
          w,
          name,
          ".adminView button,.adminView input,.adminView select,.adminView summary",
        );
      await check();
      if (process.env.CAPTURE)
        await page.screenshot({
          path: "audit-reports/fresh-ui/024/" + name + "-" + w + ".png",
          fullPage: true,
          style: ".frame{position:relative}.frame .bottom{position:absolute}",
        });
      if (path.includes("numbering")) {
        await page
          .locator(".workRow")
          .filter({ hasText: "Material receipt number series" })
          .click();
        await expect(page.locator(".wfMaker")).toBeVisible();
        await check();
        if (process.env.CAPTURE)
          await page.locator(".setupDetail").screenshot({
            style:
              ".frame .bottom{visibility:hidden}.setupDetail .phoneAction{position:static}",
            path: "audit-reports/fresh-ui/024/approval-" + w + ".png",
          });
      }
      if (!path.includes("company-settings")) {
        await page.locator(".setupTools input").fill("no-match-xyz");
        await expect(page.locator(".setupRegister")).toContainText(
          "No matching records",
        );
      }
    }
  });

  test("create and edit financial years, parameters and holidays", async ({
    page,
  }) => {
    for (const [path, button, fields, change] of [
      [
        "financial-years",
        "New financial year",
        { year: "2028" },
        { state: "Closed" },
      ],
      [
        "parameters",
        "New parameter",
        { code: "dispatch", value: "Site" },
        { value: "Store" },
      ],
      [
        "holidays",
        "New holiday",
        { title: "Staff day", date: "2027-07-05" },
        { title: "Company day" },
      ],
    ]) {
      await page.goto(base + "/#/admin/" + path + "?project=NH44-B");
      await page.getByRole("button", { name: button }).click();
      for (const [name, value] of Object.entries(fields))
        await page.locator("[name=" + name + "]").fill(value);
      await review(
        page,
        page.viewportSize().width,
        path,
        ".adminView form :is(input,select,button)",
      );
      await page.getByRole("button", { name: "Save", exact: true }).click();
      const active = page.locator(".workRow[aria-expanded=true]");
      await expect(active).toBeVisible();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      for (const [name, value] of Object.entries(change)) {
        const field = page.locator("[name=" + name + "]");
        if (name === "state") await field.selectOption(value);
        else await field.fill(value);
      }
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(active).toContainText(Object.values(change)[0]);
      await page.reload();
      await expect(active).toContainText(Object.values(change)[0]);
    }
  });
  test("company and sample exports", async ({ page }, info) => {
    await page.goto(base + "/#/admin/company-settings?project=all");
    const address = "Hyderabad · హైదరాబాద్ · हैदराबाद";
    await page.locator("[name=address]").fill(address);
    await page.getByText("Save changes").click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator("[name=address]")).toHaveValue(address);
    await page.getByText("Print and reports", { exact: true }).click();
    await expect(page.locator(".letter")).toContainText(address);
    for (const [name, ext] of [
      ["Excel", "xlsx"],
      ["PDF", "pdf"],
    ]) {
      const event = page.waitForEvent("download");
      await page.getByRole("button", { name, exact: true }).first().click();
      const file = await event;
      expect(file.suggestedFilename()).toMatch(new RegExp("all." + ext + "$"));
      await file.saveAs(info.outputPath("sample." + ext));
    }
  });
  test("server draft survives reload and enters approval", async ({ page }) => {
    await page.goto(base + "/#/admin/numbering?project=all");
    await page.getByText("New number series").click();
    await page.getByLabel("Series name").fill("Service bills");
    await page.getByLabel("Prefix").fill("SB");
    await page.locator("[name=due]").fill("2026-12-24");
    await page.getByText("Save draft").click();
    await expect(page.locator(".workRow[aria-expanded=true]")).toContainText(
      "Service bills",
    );
    await page.reload();
    await expect(page.locator(".workRow[aria-expanded=true]")).toContainText(
      "Service bills",
    );
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(page.locator(".wfWaiting")).toContainText("Admin CLS");
  });
});
