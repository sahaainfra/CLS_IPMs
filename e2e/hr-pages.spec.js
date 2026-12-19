import { test, expect } from "@playwright/test";
import { hr } from "../src/client/modules/hr/index";
import { base, everySize } from "./admin-checks";
const routes = [
  ...hr,
  { path: "/admin/organisation?tab=Designations", label: "Organisation" },
];
test("HR routes everySize", async ({ page }) => {
  test.setTimeout(420000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const width = page.viewportSize().width;
  for (const w of width === 390 ? [360, 390] : [width]) {
    await page.setViewportSize({
      width: w,
      height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[w],
    });
    for (const { path, label } of routes) {
      await page.goto(base + path);
      await expect(page.locator("h1")).toHaveText(label);
      await page.evaluate(() => document.fonts.ready);
      const issues = await page.evaluate(() => {
        const root = document.querySelector(".frame");
        const failures = [];
        for (const xl of [true, false]) {
          root.classList.toggle("xl", xl);
          if (document.documentElement.scrollWidth > innerWidth)
            failures.push("overflow " + xl);
          for (const el of document.querySelectorAll(
            ".adminView button,.adminView input:not([hidden]),.adminView select,.adminView summary",
          )) {
            const { width, height } = el.getBoundingClientRect();
            if (
              width &&
              (height < 44 || width < 44 || el.scrollWidth > el.clientWidth + 1)
            )
              failures.push([
                el.tagName,
                el.textContent.slice(0, 18),
                width,
                height,
                xl,
              ]);
          }
        }
        return failures;
      });
      expect.soft(issues, path + " " + w).toEqual([]);
      if (process.env.HR_SHOTS && w !== 768)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/21-hr/" +
            path.slice(1).replaceAll("/", "-").split("?")[0] +
            "-" +
            w +
            ".png",
          fullPage: true,
          style: ".frame{position:relative}.frame .bottom{position:absolute}",
        });
    }
  }
  expect(errors).toEqual([]);
});
test("punch consent and site boundary", async ({ page }) => {
  await page.goto(base + "/att/punch");
  const punch = page.getByRole("button", { name: "Punch In", exact: true });
  await expect(punch).toBeVisible();
  await expect(punch).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page
    .locator(".punch input[type=file]")
    .setInputFiles("audit-reports/fresh-ui/step-01-login/credentials-360.png");
  await expect(page.getByAltText("Selfie preview")).toBeVisible({
    timeout: 15000,
  });
  await punch.click();
  await expect(page.getByAltText("Selfie preview")).toHaveCount(0);
  await page.getByLabel("Punch site").selectOption("NH44-B");
  await page.getByText("Simulate outside site").click();
  await expect(punch).toBeDisabled();
  await page.getByText("Simulate inside site").click();
  await punch.click();
  await expect(
    page.getByRole("button", { name: "Punch Out", exact: true }),
  ).toBeVisible();
});
test("leave dates and local draft", async ({ page }) => {
  await page.goto(base + "/leave/apply");
  await page.getByLabel("Leave type", { exact: true }).fill("Annual");
  await page.getByLabel("From", { exact: true }).fill("2026-12-22");
  await page.getByLabel("Until", { exact: true }).fill("2026-12-21");
  await page.getByLabel("Reason", { exact: true }).fill("Travel");
  await page.getByText("Save draft").click();
  await expect(page.getByRole("alert")).toContainText("End date");
  await page.getByLabel("Until", { exact: true }).fill("2026-12-23");
  await page.getByText("Save draft").click();
  await expect(page.locator(".detail:visible")).toContainText("Travel");
});

import { projectSession, projectServer } from "./two-projects-fixture";
import { review } from "./frame-review";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";

test.describe("Live HR", () => {
  test.use({
    baseURL: async ({}, use) => {
      const fixture = await projectServer(
        parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD,
      );
      try {
        await use(fixture.base);
      } finally {
        fixture.close();
      }
    },
  });
  everySize("Staff pages 1 to 6", async (page, w) => {
    await projectSession(page, "suresh.k");
    const names = [
      "overview",
      "workforce",
      "directory",
      "employee",
      "new",
      "requisitions",
    ];
    const checks = [
      ".stats strong",
      ".peopleGrid article",
      ".peopleGrid article",
      ".facts",
      "input[name=name]",
      ".worklist .workRow",
    ];
    for (const entry of hr.slice(1, 7)) {
      const i = entry.id - 1;
      await page.goto(
        "/?width=" +
          w +
          "#" +
          entry.path +
          "?project=all" +
          (entry.id === 4 ? "&id=E1001" : ""),
      );
      const root = page.locator(".staffPages");
      await expect(root.locator("h1")).toHaveText(entry.label);
      await expect(root.locator(checks[i]).first()).toBeVisible();
      if (i === 0)
        await expect(root.locator(".stats strong")).toHaveText([
          "322",
          "305",
          "2",
          "1",
          "176",
          "169",
          "4",
          "2",
        ]);
      if (i === 1) await expect(root).toContainText("498 people");
      if (i === 2) await expect(root).toContainText("52 people");
      if (i === 3) await expect(root).toContainText("Harish M");
      if (i === 5)
        await expect(root.locator(".worklist .workRow")).toHaveCount(2);
      await review(
        page,
        w,
        entry.path,
        ".adminView button,.adminView input:not([hidden]),.adminView select,.adminView summary",
      );
      if (process.env.STAFF_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/035/" + names[i] + "-" + w + ".png",
        });
    }
    await page.locator(".worklist .workRow").last().click();
    await expect(page.locator(".detail:visible")).toContainText("Surveyor");
    await page
      .locator(".detail:visible")
      .getByRole("button", { name: "Open", exact: true })
      .click();
    await expect(page.locator(".detail:visible")).toContainText("Road works");
    await page.goto("/#/hr/employees?project=NH44-B");
    await expect(page.locator(".staffPages")).toContainText("18 people");
    await page.getByLabel("Search people").fill("nobody in the list");
    await expect(page.locator(".staffPages")).toContainText(
      "No matching people",
    );
  });
  test("designation picker, directory, proof sheet and saved staff", async ({
    page,
  }) => {
    await projectSession(page, "suresh.k");
    await page.goto("/#/hr/employees?project=LVR-A");
    await page.getByLabel("Designation", { exact: true }).selectOption("SE");
    await expect(page.locator(".peopleGrid article").first()).toContainText(
      "Site engineer",
    );
    await page.getByText("Group by designation").click();
    await expect(page.locator("section h2").first()).toHaveText(
      "Site engineer",
    );
    await page.getByText("Add staff", { exact: true }).click();
    await expect(page.getByText(/No designation:/)).toBeVisible();
    await page.getByLabel("Full name").fill("Sample person");
    await page.locator("input[list]").fill("SE");
    await expect(page.getByLabel("Grade")).toHaveValue("G4");
    await page.getByText("Save employee").click();
    await expect(page.locator(".checks button")).toHaveCount(4);
    await page.locator(".checks button").first().click();
    await expect(page.locator("dialog")).toContainText(
      "Sample person · ID proof",
    );
    await page
      .locator("dialog input[type=file]")
      .first()
      .setInputFiles(
        "audit-reports/fresh-ui/step-01-login/credentials-360.png",
      );
    await page.getByText("Add document").click();
    await expect(page.locator(".checks button").first()).toContainText(
      "Pending",
    );
    await page.reload();
    await expect(page.locator(".checks button").first()).toContainText(
      "Pending",
    );
  });
});
