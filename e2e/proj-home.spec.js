import {cash} from "../src/shared/rupees";
import {chooseProject} from "./admin-checks";
import { test, expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { reviewProjects } from "./proj-review";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize("Projects dashboard", async (page, w) => {
  test.setTimeout(340000);
  await projectSession(page, "sravani.t");
  const home = "/#/proj/home?project=all";
  await page.goto(home);
  const h = page.locator(".projHome"),
    tiles = h.locator(".stats strong"),
    chips = h.locator(".worklist>.chips button"),
    rows = h.locator(".workRow");
  await expect(tiles).toHaveText([
    "54%",
    (w < 768 ? "₹234.00 Cr" : cash(234000000000)),
    "7",
    "3",
    "1",
    "2",
    (w < 768 ? "₹86.00 L" : cash(860000000)), // M-04, kept back from SPS-14
    "1",
    (w < 768 ? "₹72.39 Cr" : cash(72390000000)),
    "106",
  ]);
  await expect(rows).toHaveCount(6);
  await expect(h.locator(".setupChart .metric")).toHaveCount(3);
  await expect(h.getByText("Dashboard snapshot")).toBeVisible();
  await expect(h.locator(".closeDetails summary")).toContainText("Month close");
  expect(
    await h
      .locator(".stats")
      .evaluate(
        (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(w < 768 ? 3 : 10);
  await reviewProjects(page, w, "home");
  const upcoming = h.locator(".msHomeNext");
  if (w < 768) {
    await expect(upcoming).toContainText("4 days left");
    await expect(upcoming).toContainText("M-14");
    await expect(upcoming).toContainText("F-39");
    await expect(upcoming).toBeVisible();
  }
  if (process.env.MILESTONE_SHOTS) {
    await page.screenshot({
      path: "audit-reports/fresh-ui/11-proj/120-dashboard-" + w + ".png",
    });
    if (w < 768) {
      await upcoming.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: "audit-reports/fresh-ui/11-proj/120-upcoming-" + w + ".png",
      });
    }
  }
  await reviewProjects(page, w, "chart");
  if (w === 1280) {
    await h.getByText("Dashboard snapshot").click();
    for (const [name, ext] of [
      ["PDF", "pdf"],
      ["Excel", "xlsx"],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        h.getByRole("button", { name, exact: true }).click(),
      ]);
      expect(await file.failure()).toBeNull();
      expect(file.suggestedFilename()).toContain("proj-dashboard");
      if (process.env.PROJ_SHOTS)
        await file.saveAs(process.env.PROJ_SHOTS + "/projects." + ext);
    }
  }
  for (const [i, n] of [
    [3, 2],
    [2, 2],
    [1, 1],
    [0, 6],
  ]) {
    await chips.nth(i).click();
    await expect(rows).toHaveCount(n);
  }
  await rows.filter({ hasText: "Pier P7 pile cap" }).click();
  const detail = h.locator(".detail:visible");
  await expect(detail).toContainText("Venkat S");
  await expect(detail).toContainText("3 days late");
  await expect(detail.locator("[aria-current=step]")).toContainText("Build");
  await reviewProjects(page, w, "detail");
  await detail.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.locator(".projPage article")).toContainText("M-09");
  await page.goto(home);
  await chooseProject(page, 1);
  await expect(tiles).toHaveText([
    "62%",
    (w < 768 ? "₹148.00 Cr" : cash(148000000000)),
    "4",
    "1",
    "0",
    "0",
    (w < 768 ? "₹0.00" : cash(0)),
    "0",
    // Every part is paid by its items since BTC-0001 (ERP-146): no stage is claimed.
    (w < 768 ? "₹0.00" : cash(0)),
    "76",
  ]);
  await chooseProject(page, 2);
  await expect(tiles).toHaveText([
    "38%",
    (w < 768 ? "₹86.00 Cr" : cash(86000000000)),
    "3",
    "2",
    "1",
    "2",
    (w < 768 ? "₹86.00 L" : cash(860000000)), // M-04, kept back from SPS-14
    "1",
    (w < 768 ? "₹4.90 Cr" : cash(4902000000)),
    "30",
  ]);
  await chooseProject(page, 0);
  await expect(rows).toHaveCount(6);
  for (const [i, n] of [
    [0, 2],
    [1, 2],
    [2, 7],
    [3, 3],
  ]) {
    await tiles.nth(i).click();
    await expect(
      page.locator(i < 2 ? ".projCard" : ".projPage .workRow"),
    ).toHaveCount(n);
    await reviewProjects(page, w);
    await page.goto(home);
  }
  await tiles.nth(5).click();
  await page.locator(".projPage button").filter({ hasText: "NH-44" }).click();
  await expect(page.locator(".msRegister .workRow")).toHaveCount(2);
  await page.goto(home);
  await chooseProject(page, 2);
  await expect(tiles.first()).toHaveText("38%");
  await tiles.nth(6).click();
  await expect(page.locator(".msRegister .chips")).toContainText(
    "Still held 1",
  );
  await page.goto(home);
  await h.locator(".pageHeader .sheetToggle").click();
  await h.getByRole("button", { name: "Risks" }).click();
  await expect(
    page.locator(".projPage .workRow").filter({ hasText: "R-04" }),
  ).toHaveCount(1);
  await page.goto(home);
  await h.getByRole("button", { name: "New milestone" }).click();
  const form = page.locator(".projEditor");
  await expect(form).toBeVisible();
  await reviewProjects(page, w, "new-milestone");
  if (w !== 360) {
    await form.locator("[name=title]").fill("Deck handover inspection");
    await form.locator("[name=description]").fill("Verify final levels");
    await form.locator("[name=category]").fill("Structure");
    await form.locator("[name=ownerId]").selectOption("CLS:ramesh.p");
    await form.getByRole("button", { name: "Save draft" }).click();
    await expect(page.locator(".projPage article")).toContainText(
      "Deck handover inspection",
    );
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(page.locator(".projPage article")).toContainText("Submitted");
  }
  await projectSession(page, "swathi.g");
  await page.goto(home);
  expect(
    (await (await page.request.get("/api/v1/ui/navigation")).json()).data.paths,
  ).not.toContain("/proj/home");
  await expect(h).toHaveCount(0);
  await expect(page.getByRole("alert").first()).toBeVisible();
});
