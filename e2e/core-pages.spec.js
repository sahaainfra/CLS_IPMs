import { execFileSync } from "node:child_process";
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
  let db, server, directory, base, code;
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
      deliver: (message) => {
        code = message.code;
      },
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
      if (path.includes("print")) {
        const editor = page.locator(".chainEditor").first();
        await expect(page.locator(".chainGrid>div>b")).toHaveText([
          "Payroll reports",
          "Staff and HR",
          "Item Master",
          "Purchase and stores",
          "Projects",
          "Billing",
          "Finance",
        ]);
        await editor.locator("summary").click();
        await check();
        if (process.env.PRINT_SHOTS)
          await page.evaluate(() => window.scrollTo(0, 0));
        if (process.env.PRINT_SHOTS)
          await page.screenshot({
            path: "audit-reports/fresh-ui/026/editor-" + w + ".png",
            fullPage: true,
            style: ".frame{position:relative}.frame .bottom{position:absolute}",
          });
        await editor.locator("summary").click();
        await page.getByText("Preview sample report").click();
        const preview = page.locator(".phoneReport");
        await expect(preview).toContainText("Lakeview Residency");
        await expect(preview).toContainText("NH-44 Bridge Package");
        await preview.scrollIntoViewIfNeeded();
        await check();
        if (w < 768) {
          const actions = await preview.locator(".downloads").boundingBox();
          const bottom = await page.locator(".frame .bottom").boundingBox();
          expect(actions.y + actions.height).toBeLessThanOrEqual(bottom.y + 1);
        }
        await page.getByText("Preview sample report").click();
      }
      if (process.env.CAPTURE || process.env.CORE_CHECK) {
        const folder = process.env.CORE_CHECK
          ? "audit-reports/fresh-ui/25-core/"
          : "audit-reports/fresh-ui/024/";
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: folder + name + "-" + w + ".png",
          fullPage: true,
          style: ".frame{position:relative}.frame .bottom{position:absolute}",
        });
      }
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
    const response = await page.request.get(
      base + "/api/v1/core/report-downloads",
    );
    const { data } = await response.json();
    expect(data).toHaveLength(2);
    expect(
      data.every((d) => d.rowCount === 2 && d.signOff[0].name === "Sridhar V"),
    ).toBeTruthy();
  });
  everySize("Director report", async (page, w) => {
    if (w !== 390) {
      await page.context().clearCookies();
      const auth = async (path, data) => {
        const res = await page.request.post(base + "/api/v1/auth/" + path, {
          headers: { "Idempotency-Key": crypto.randomUUID() },
          data,
        });
        expect(res.status()).toBe(200);
        return (await res.json()).data;
      };
      const { challenge } = await auth("login", { user: "ravi.s", password });
      await auth("otp/verify", { challenge, code });
    }
    await page.goto(
      base + "/?w=" + w + "#/admin/company-settings?tab=print&project=all",
    );
    await expect(page.locator(".chainGrid>div")).toHaveCount(7);
    await expect(page.locator(".chainEditor")).toHaveCount(0);
    if (process.env.PRINT_SHOTS)
      await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.PRINT_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/026/print-" + w + ".png",
        fullPage: true,
        style: ".frame{position:relative}.frame .bottom{position:absolute}",
      });
    if (process.env.PRINT_SHOTS && w === 360) {
      const files = [];
      page.on("download", (d) => files.push(d));
      await page.getByText("Download a sample page").click();
      await expect.poll(() => files.length, { timeout: 20000 }).toBe(2);
      for (const file of files)
        await file.saveAs(
          "audit-reports/samples/026/" + file.suggestedFilename(),
        );
    }
    await page.getByText("Preview sample report").click();
    const preview = page.locator(".phoneReport");
    await expect(preview).toContainText("Ravi S");
    await expect(preview).toContainText("2,34,00,00,000");
    await review(page, w, "Report", ".phoneReport button");
    if (process.env.REPORT_SHOTS) {
      await preview.evaluate((el) => {
        el.scrollIntoView({ block: "start" });
        window.scrollBy(0, -68);
      });
      await page.screenshot({
        path: "audit-reports/fresh-ui/025/preview-" + w + ".png",
      });
      await page.screenshot({
        path: "audit-reports/fresh-ui/025/print-" + w + ".png",
        fullPage: true,
        style:
          ".frame{position:relative}.frame .bottom{position:absolute}.phoneReport .downloads{position:static}",
      });
      if (w === 360)
        for (const name of ["Excel", "PDF"]) {
          const event = page.waitForEvent("download");
          await preview.getByRole("button", { name, exact: true }).click();
          const file = await event;
          await file.saveAs("../" + file.suggestedFilename());
        }
    }
  });
  test("effective settings reach the next paired sample and pending chain", async ({
    page,
  }, info) => {
    const print = base + "/api/v1/core/print-settings";
    const { data } = await (await page.request.get(print)).json();
    const changed = await page.request.put(print, {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: {
        effectiveFrom: data.today,
        margins: 18,
        footerText: "Controlled copy",
        showGstin: false,
        teluguLabels: true,
      },
    });
    expect(changed.status()).toBe(200);
    await page.goto(base + "/#/admin/company-settings?tab=print&project=all");
    await expect(page.locator(".printColumns")).toContainText(
      "Controlled copy",
    );
    await expect(page.locator(".letter")).not.toContainText("GSTIN");
    const downloads = [];
    page.on("download", (d) => downloads.push(d));
    await page.getByText("Download a sample page").click();
    await expect.poll(() => downloads.length, { timeout: 20000 }).toBe(2);
    for (const file of downloads) {
      const name = file.suggestedFilename();
      expect(name).toMatch(/^sample-.*-all\.(xlsx|pdf)$/);
      const path = info.outputPath(name);
      await file.saveAs(path);
      if (name.endsWith(".pdf")) {
        const contents = execFileSync("pdftotext", [path, "-"], {
          encoding: "utf8",
        });
        expect(contents).toContain("Controlled copy");
        expect(contents).toContain("తయారు చేసినవారు");
        expect(contents).not.toContain("GSTIN");
        expect(contents).toContain("Page 1 of 1");
      }
    }
    const log = await (
      await page.request.get(
        base + "/api/v1/core/report-downloads?reportKey=sample",
      )
    ).json();
    expect(
      log.data.filter((d) => d.printSettings.footerText === "Controlled copy"),
    ).toHaveLength(2);
    const editor = page.locator(".chainEditor").first();
    await editor.locator("summary").click();
    await editor.locator("[name=limit]").fill("1025.50");
    await editor.getByRole("button", { name: "Submit for approval" }).click();
    await page.getByText("Needs approval", { exact: true }).first().click();
    await expect(page.locator(".wfMaker")).toBeVisible();
    await expect(page.locator(".wfSteps")).toContainText(
      "Company Settings owner",
    );
    await expect(page.locator(".wfSteps")).toContainText("Director");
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
  test("company detail uses the current project name", async ({ page }) => {
    const rename = db.prepare(
      "UPDATE proj_projects SET name = ? WHERE code = 'LVR-A'",
    );
    const { name } = db
      .prepare("SELECT name FROM proj_projects WHERE code = 'LVR-A'")
      .get();
    try {
      rename.run("Lakeview Phase Two");
      await page.goto(base + "/#/core/home?project=LVR-A");
      const detail = page.locator(".setupHome .detail:visible");
      await expect(
        detail.getByText("Lakeview Phase Two", { exact: true }),
      ).toBeVisible();
      await expect(detail.getByText(name, { exact: true })).not.toBeVisible();
    } finally {
      rename.run(name);
    }
  });
});
