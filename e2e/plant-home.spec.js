import {chooseProject} from "./admin-checks";
import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer();
async function review(page, w, key) {
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((node, large) => node.classList.toggle("comfortable", large), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await page
      .locator(".plantHome,.plantRegister")
      .evaluateAll((roots) =>
        roots.flatMap((root) =>
          [
            ...root.querySelectorAll(
              "button,summary,h1,h2,label,.status,.steps li",
            ),
          ]
            .filter((el) => {
              const css = getComputedStyle(el);
              return (
                // The one-line page title: density.spec.js checks its tooltip.
                !el.matches(".pageTitle[title] > h1") &&
                el.checkVisibility() &&
                el.clientWidth &&
                ((css.overflowX !== "visible" &&
                  el.scrollWidth > el.clientWidth + 2) ||
                  (css.overflowY !== "visible" &&
                    el.scrollHeight > el.clientHeight + 2))
              );
            })
            .map((el) => el.textContent.slice(0, 60)),
        ),
      );
    expect(clipped).toEqual([]);
  }
  if (key === "detail" || key === "chart")
    await page
      .locator(key === "detail" ? ".detail:visible" : ".setupChart")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
  if (process.env.MODULE_SHOTS && ([360, 390, 1280].includes(w) || key === "home"))
    await page.screenshot({
      path: "audit-reports/fresh-ui/17-plant/" + key + "-" + w + ".png",
    });
  if (process.env.PLANT_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/074/" + key + "-" + w + ".png",
      fullPage: false,
    });
}
everySize("Machinery home", async (page, w) => {
  await projectSession(page, "mahesh.r");
  const home = "/#/plant/home?project=all";
  await page.goto(w === 360 ? "/#/plant?project=all" : home);
  const h = page.locator(".plantHome"),
    tiles = h.locator(".stats strong"),
    chips = h.locator(".worklist>.chips button"),
    rows = h.locator(".workRow");
  await expect(tiles).toHaveText(["38", "33", "6", "4"]);
  await expect(chips).toHaveText(["All 6", "Late 3", "Waiting 2", "Done 0"]);
  await expect(h.locator(".metric>div>div")).toHaveText([
    "82",
    "74",
    "64",
    "71",
    "58",
    "66",
  ]);
  await expect(h.getByText("Dashboard snapshot")).toBeVisible();
  await expect(h.getByText(/Month close/).first()).toBeVisible();
  const columns = await h
    .locator(".stats")
    .evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
    );
  expect(columns).toBe(w < 768 ? 3 : 4);
  await expect(h.locator(".stats strong .machineBadge svg")).toHaveCount(4);
  await expect(rows.locator(".machineBadge svg")).toHaveCount(6);
  await review(page, w, "home");
  const close = h.locator(".closeDetails");
  await close.locator("summary").click();
  await expect(close).toContainText("LVR-A");
  await expect(close).toContainText("NH44-B");
  await review(page, w, "close");
  await close.locator("summary").click();
  await review(page, w, "chart");
  if (w === 1280) {
    await h.getByText("Dashboard snapshot").click();
    for (const [label, extension] of [
      ["Excel", "xlsx"],
      ["PDF", "pdf"],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        h.getByRole("button", { name: label, exact: true }).click(),
      ]);
      expect(file.suggestedFilename()).toMatch(
        new RegExp("^plant-dashboard-.*-all[.]" + extension + "$"),
      );
      expect(await file.failure()).toBeNull();
    }
  }
  await chips.last().click();
  await expect(rows).toHaveCount(0);
  await expect(h.getByText("No matching tasks")).toBeVisible();
  await chips.nth(1).click();
  await expect(rows).toHaveCount(3);
  await chips.nth(2).click();
  await expect(rows).toHaveCount(2);
  await rows.first().click();
  const detail = h.locator(".detail:visible");
  await expect(detail).toContainText("Ganesh P");
  await expect(detail.locator("[aria-current=step]")).toContainText("Checked");
  await review(page, w, "detail");
  await detail.getByRole("button", { name: "Open", exact: true }).click();
  const r = page.locator(".plantRegister");
  await expect(r).toContainText("Tower crane TC-2");
  await expect(r).toContainText("SUBMITTED");
  await review(page, w, "record");
  await page.goto(home);
  for (const [i, values] of [
    [1, ["21", "19", "2", "1"]],
    [2, ["17", "14", "4", "3"]],
  ]) {
    await chooseProject(page, i);
    await expect(tiles).toHaveText(values);
  }
  await tiles.nth(2).click();
  await expect(r.locator(".workRow")).toHaveCount(4);
  await review(page, w, "maintenance");
  await page.goto(home);
  await expect(tiles.first()).toHaveText("38");
  await tiles.nth(1).click();
  await expect(r.locator(".workRow")).toHaveCount(33);
  await review(page, w, "fleet");
  await r.locator(".workRow").first().click();
  await expect(r.locator("article")).toBeVisible();
  await projectSession(page, "kiran.j");
  await page.goto("/#/plant/home?project=LVR-A");
  expect(
    (await (await page.request.get("/api/v1/ui/navigation")).json()).data.paths,
  ).not.toContain("/plant/home");
  await expect(page.locator("[role=alert]").first()).toBeVisible();
  await expect(h).toHaveCount(0);
});
