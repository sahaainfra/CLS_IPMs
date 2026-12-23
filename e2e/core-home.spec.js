import {chooseProject} from "./admin-checks";
import { expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { review } from "./frame-review";
import { projectSession } from "./two-projects-fixture";

everySize("Company setup", async (page, w) => {
  const projects = await projectSession(page, "sridhar.v");
  expect(projects.map((p) => p.code)).toEqual(["LVR-A", "NH44-B"]);
  await page.goto("/?w=" + w + "#/core/home?project=all");
  const home = page.locator(".setupHome"),
    tiles = home.locator(".stats strong"),
    rows = home.locator(".workRow"),
    chips = home.locator(".worklist>.chips button");
  await expect(tiles).toHaveText(["42", "2026-27", "22 days", "3"]);
  await expect(rows).toHaveCount(6);
  await expect(chips).toHaveText(["All 6", "Late 1", "Waiting 1", "Done 2"]);
  await expect(home.locator(".metric>div>div")).toHaveText([
    "38",
    "32",
    "3",
    "4",
    "2",
    "1",
  ]);
  await review(page, w, "company-setup", ".adminView button");
  const folder = process.env.CORE_CHECK
    ? "audit-reports/fresh-ui/25-core/"
    : "audit-reports/fresh-ui/023/";
  if (process.env.CAPTURE || process.env.CORE_CHECK) {
    await page.screenshot({
      path: folder + "home-" + w + ".png",
    });
    await page.screenshot({
      fullPage: true,
      style: ".frame{position:relative}.frame .bottom{position:absolute}",
      path: folder + "full-" + w + ".png",
    });
  }
  await rows.first().press("ArrowDown");
  await expect(rows.nth(1)).toHaveAttribute("aria-current", "true");
  await rows.nth(2).click();
  await expect(home.locator(".detail:visible")).toContainText("Sridhar V");
  await chips.nth(1).click();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(home.locator(".detail:visible")).toContainText("Andhra Pradesh");
  await home
    .locator(".detail:visible")
    .getByRole("button", { name: "Open", exact: true })
    .click();
  await expect(page).toHaveURL(/admin\/parameters.*project=NH44-B.*id=CORE-5/);
  await expect(page.locator(".workRow[aria-expanded=true]")).toHaveCount(1);
  await page.goBack();
  for (const [i, values] of [
    [1, ["24", "Open", "12 days", "1"]],
    [2, ["18", "Open", "10 days", "2"]],
  ]) {
    await chooseProject(page, i);
    await expect(tiles).toHaveText(values);
    await expect(rows).toHaveCount(3);
  }
  await chips.nth(2).click();
  await expect(home).toContainText("No matching tasks");
  await home.locator(".stats button").first().click();
  await expect(page).toHaveURL(/admin\/numbering.*project=NH44-B/);
  await page.goBack();
  await home.getByRole("button", { name: "New number series" }).click();
  const form = page.locator(".setupRegister form");
  await expect(form.locator("select").first()).toHaveValue("NH44-B");
  await review(
    page,
    w,
    "numbering draft",
    ".setupRegister button,.setupRegister input,.setupRegister select",
  );
  if (process.env.CORE_CHECK)
    await page.screenshot({ path: folder + "draft-" + w + ".png" });
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toHaveCount(0);
  await projectSession(page, "kiran.j");
  const menu = await page.request.get("/api/v1/ui/navigation");
  expect((await menu.json()).data.paths).not.toContain("/core/home");
  await page.goto("/?w=" + w + "#/core/home");
  await expect(page.locator("h1")).toContainText("unavailable");
  await expect(home).toHaveCount(0);
});
