import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { everySize } from "./admin-checks";
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;

everySize("revision parts", async (page, width) => {
  const response = await page.request.post("/api/v1/iam/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user: "kavitha.n", password },
  });
  expect(response.ok()).toBeTruthy();
  await page.goto("/#/work?project=LVR-A");
  await page.getByRole("button", { name: "Revisions", exact: true }).click();
  const view = page.locator(".revPage");
  const history = view.locator(".revHistory");
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready);
    for (const xl of [true, false]) {
      const issues = await page.evaluate((x) => {
        document.querySelector(".frame").classList.toggle("xl", x);
        const failures = [];
        if (document.documentElement.scrollWidth > innerWidth)
          failures.push("overflow");
        for (const el of document.querySelectorAll(
          ".revPage button,.revPage input,.revPage select,.revPage textarea",
        )) {
          const { width, height } = el.getBoundingClientRect();
          if (width && (height < 44 || width < 44)) failures.push(el.outerHTML);
        }
        return failures;
      }, xl);
      expect(issues).toEqual([]);
    }
    if (process.env.FILE_SHOTS && ["history", "start"].includes(name))
      await page.screenshot({
        path:
          "audit-reports/fresh-ui/006/revision-" + name + "-" + width + ".png",
      });
    if (process.env.FOUNDATION_SHOTS && ["history", "compare"].includes(name))
      await page.screenshot({
        path: "audit-reports/fresh-ui/009/" + name + "-" + width + ".png",
      });
    if (process.env.REVISION_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/005/" + name + "-" + width + ".png",
      });
  }
  await expect(history.locator(".revBadge")).toHaveText([
    "Rev 1 · in force",
    "Rev 0 · superseded by Rev 1",
  ]);
  await expect(history).toContainText("Lakshmi V");
  await capture("history");
  await view.getByRole("button", { name: "Compare", exact: true }).click();
  const comparison = view.locator(".revCompare");
  await expect(comparison.locator("tbody tr")).toHaveCount(3);
  await expect(comparison.locator("tfoot")).toContainText("+₹50,000");
  expect(
    await comparison
      .locator("tbody tr")
      .first()
      .evaluate((el) => getComputedStyle(el).display),
  ).toBe(width < 768 ? "block" : "table-row");
  await capture("compare");
  if (width < 768) {
    await comparison
      .locator("tfoot")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("totals");
    await page.evaluate(() => scrollTo(0, 0));
  }
  await comparison.getByRole("button").click();
  await expect(comparison.locator("tfoot")).toContainText("-₹50,000");
  await view.getByRole("button", { name: "Revision history" }).click();
  await view.getByRole("button", { name: "Start revision" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("select").selectOption("RATE_CHANGE");
  await sheet.locator("textarea").fill("too short");
  const start = sheet.getByRole("button", { name: "Start", exact: true });
  await expect(start).toBeDisabled();
  await sheet.locator("textarea").fill("Update the approved earthwork rate.");
  await expect(start).toBeEnabled();
  await expect(sheet.locator("input[type=file]")).toBeEnabled();
  await capture("start");
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await page.goto("/#/work/revisions?project=NH44-B");
  await expect(view.locator(".revBadge").first()).toContainText(
    "Rev 1 · waiting with Finance",
  );
  await expect(
    view.getByRole("button", { name: "Start revision" }),
  ).toHaveCount(0);
  await capture("waiting");
});
