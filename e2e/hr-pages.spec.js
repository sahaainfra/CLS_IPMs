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
  everySize("Onboarding and attendance pages 13 to 18", async (page, w) => {
    await projectSession(page, "suresh.k");
    const names = [
      "onboarding",
      "shifts",
      "shift-editor",
      "policies",
      "policy-editor",
      "assignment",
    ];
    for (const entry of hr.slice(13, 19)) {
      const i = entry.id - 13;
      await page.goto("/?width=" + w + "#" + entry.path + "?project=all");
      const root = page.locator(".staffPages");
      await expect(root.locator(":scope > .heading h1")).toHaveText(
        entry.label,
      );
      if (i === 0) {
        await expect(root.locator(".induction")).toContainText("ID proof");
        await expect(root.locator("[name=induction]")).toBeChecked();
        await expect(root.locator(".protocol")).toContainText("EMP-0001");
      }
      if (i === 1 || i === 3 || i === 5) {
        await expect(root.locator(".ruleList .workRow")).toHaveCount(2);
        await expect(root.locator(".ruleList")).toContainText(
          i === 1 ? "Night shift" : "Bridge roster",
        );
      }
      if (i === 2 || i === 4)
        await expect(
          root.locator(".ruleEditor input[name=name]"),
        ).toBeVisible();
      if (i === 5)
        await expect(root.locator("select[name=policyId]")).toContainText(
          "Office hours",
        );
      await review(
        page,
        w,
        entry.path,
        ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
      );
      if (process.env.ATTENDANCE_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/037/" + names[i] + "-" + w + ".png",
        });
    }
    const root = page.locator(".staffPages");
    await root.locator(".ruleEditor select").first().selectOption("NH44-B");
    await expect(root.locator("[name=policyId]")).toContainText(
      "Bridge roster",
    );
    await expect(root.locator("[name=policyId]")).not.toContainText(
      "Office hours",
    );
    await expect(root.locator("[name=employee] option")).toHaveCount(19);
  });
  test("persist onboarding, overnight shift, policy and assignment", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const root = page.locator(".staffPages");
    const click = (name) =>
      root.getByRole("button", { name, exact: true }).click();
    const field = (name) => root.locator("[name=" + name + "]");
    await projectSession(page, "suresh.k");
    await page.goto("/#/hr/onboarding?project=LVR-A");
    await field("safetyKit").check();
    const saved = page.waitForResponse(
      (r) =>
        r.url().includes("/onboarding/E1001") &&
        r.request().method() === "PUT" &&
        r.ok(),
    );
    await click("Save checklist");
    await saved;
    await page.reload();
    await expect(field("safetyKit")).toBeChecked();
    await projectSession(page, "swathi.g");
    await page.goto("/#/hr/attendance/shifts?project=LVR-A");
    await click("New shift");
    await field("name").fill("Evening crew");
    await field("start").fill("20:00");
    await field("end").fill("04:00");
    await field("breakMinutes").fill("30");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("Next day");
    await click("Edit");
    await field("breakMinutes").fill("45");
    await click("Save changes");
    await expect(root.locator(".detail")).toContainText("45 minutes break");
    await click("Submit for approval");
    await expect(root.locator(".protocol")).toContainText("Ramesh P");
    await page.goto("/#/hr/attendance/policies/policy?project=LVR-A");
    await field("name").fill("Flexible hours");
    await field("graceMinutes").fill("12");
    await field("hours").fill("7.5");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("7.5 hours minimum");
    await page.goto("/#/hr/attendance/assignment?project=LVR-A");
    await field("employee").selectOption("E1002");
    await field("policyId").selectOption({ label: "Office hours" });
    await field("effectiveFrom").fill("2027-01-10");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("Swathi G");
    await page.reload();
    await expect(root.locator(".detail")).toContainText("2027-01-10");
  });
  everySize("Recruitment pages 7 to 12", async (page, w) => {
    await projectSession(page, "suresh.k");
    const names = [
      "requisition",
      "new-requisition",
      "pipeline",
      "candidate",
      "offers",
      "offer-builder",
    ];
    for (const entry of hr.slice(7, 13)) {
      const i = entry.id - 7;
      await page.goto("/?width=" + w + "#" + entry.path + "?project=all");
      const root = page.locator(".staffPages");
      await expect(root.locator(":scope > .heading h1")).toHaveText(
        entry.label,
      );
      if (i === 0)
        await expect(root.locator(".detail")).toContainText("Site engineer");
      if (i === 1)
        await expect(root.locator("select[name=owner] option")).toHaveCount(35);
      if (i === 2 || i === 4) {
        await expect(root.locator(".workRow")).toHaveCount(i === 2 ? 4 : 2);
        await expect(root).toContainText("Uma A");
        await expect(root).toContainText("Rohit N");
      }
      if (i === 3)
        await expect(root.locator(".detail")).toContainText("Site engineer");
      if (i === 5)
        await expect(root.locator("select[name=candidate]")).toContainText(
          "Aruna S",
        );
      await review(
        page,
        w,
        entry.path,
        ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
      );
      if (process.env.HIRING_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/036/" + names[i] + "-" + w + ".png",
        });
    }
    await page.goto("/#/hr/recruitment?project=NH44-B");
    await expect(page.locator(".recruitList .workRow")).toHaveCount(2);
    await page
      .locator(".staffPages input[type=search]")
      .fill("absent candidate");
    await expect(page.locator(".staffPages")).toContainText(
      "No matching records",
    );
  });
  test("save candidate, edit offer and submit for independent approval", async ({
    page,
  }) => {
    await projectSession(page, "swathi.g");
    const root = page.locator(".staffPages");
    const click = (name) =>
      root.getByRole("button", { name, exact: true }).click();
    await page.goto("/#/hr/recruitment?project=LVR-A");
    await click("Add candidate");
    await root.locator("[name=name]").fill("Test Applicant");
    await root.locator("[name=designation]").fill("Engineer");
    await root.locator("[name=experience]").fill("3.5");
    await click("Save candidate");
    await expect(root.locator(".detail")).toContainText("Test Applicant");
    await click("Edit");
    await root.locator("[name=stage]").selectOption("Selected");
    await click("Save changes");
    await expect(root.locator(".detail")).toContainText("Selected");
    await click("New offer");
    await root.locator("[name=pay]").fill("625200.75");
    await root.locator("[name=joining]").fill("2027-05-20");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("6,25,200.75");
    await click("Edit");
    await root.locator("[name=pay]").fill("650000");
    await click("Save changes");
    await expect(root.locator(".detail")).toContainText("6,50,000");
    await click("Submit for approval");
    await expect(root.locator(".detail")).toContainText("Ramesh P");
    await page.reload();
    await expect(root.locator(".detail")).toContainText("Submitted");
    await expect(
      root.getByRole("button", { name: "Edit", exact: true }),
    ).toHaveCount(0);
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
      await expect(root.locator(":scope > .heading h1")).toHaveText(
        entry.label,
      );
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
