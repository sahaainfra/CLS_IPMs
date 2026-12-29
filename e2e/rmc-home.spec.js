import {chooseProject} from "./admin-checks";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { expect, test } from "@playwright/test";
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
      .locator(".rmcHome,.rmcRegister")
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
  if (process.env.RMC_SHOTS || process.env.RMC98_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/18-rmc/" + (process.env.RMC98_SHOTS?"098-dashboard-":"") + key + "-" + w + ".png",
    });
}
everySize("Batching Plant dashboard", async (page, w) => {
  test.setTimeout(420000);
  await projectSession(page, "mahesh.r");
  const home = "/#/rmc/home?project=all";
  await page.goto(w === 360 ? "/#/batching?project=all" : home);
  const h = page.locator(".rmcHome"),
    tiles = h.locator(".stats strong"),
    rows = h.locator(".worklist .workRow"),
    chips = h.locator(".worklist>.chips button");
  await expect(tiles).toHaveText(["412 m³", "5", "7", "3"]);
  await expect(rows).toHaveCount(6);
  await expect(h.locator(".stats button svg")).toHaveCount(4);
  expect(
    await h
      .locator(".stats")
      .evaluate(
        (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(w < 768 ? 3 : 4);
  await expect(h.locator(".setupChart .metric")).toHaveCount(7);
  await expect(h.getByText("Dashboard snapshot")).toBeVisible();
  await expect(h.getByText(/Month close/).first()).toBeVisible();
  await review(page, w, "home");
  await review(page, w, "chart");
  if (w === 1280) {
    await h.getByText("Dashboard snapshot").click();
    for (const [label, ext] of [
      ["Excel", "xlsx"],
      ["PDF", "pdf"],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        h.getByRole("button", { name: label, exact: true }).click(),
      ]);
      expect(await file.failure()).toBeNull();
      expect(file.suggestedFilename()).toContain("rmc-dashboard");
      if (process.env.RMC_SHOTS)
        await file.saveAs("/workspace/090-plant." + ext);
    }
  }
  await chips.nth(3).click();
  await expect(rows).toHaveCount(0);
  await chips.nth(1).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("B-2291");
  await chips.nth(2).click();
  await expect(rows).toHaveCount(2);
  await rows.filter({ hasText: "DT-0398" }).click();
  const detail = h.locator(".detail:visible");
  await expect(detail).toContainText("Srinu M");
  await expect(detail.locator("[aria-current=step]")).toContainText("At site");
  await review(page, w, "detail");
  await detail.getByRole("button", { name: "Photo", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("DT-0398");
  const savePhoto = w === 390 || w === 1280;
  if (savePhoto) {
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ latitude: 17.43, longitude: 78.39 });
    const sheet = page.getByRole("dialog");
    await sheet
      .locator("input[capture]")
      .setInputFiles({
        name: "delivery.jpg",
        mimeType: "image/jpeg",
        buffer: await sitePhoto(),
      });
    await expect(sheet).toContainText("17.4300");
    await sheet.getByText("Save photo", { exact: true }).click();
    await expect(detail).toContainText("Photo saved");
  } else await page.keyboard.press("Escape");
  await detail.getByRole("button", { name: "Remind", exact: true }).click();
  await expect(detail).toContainText("Reminder sent");
  await detail.getByRole("button", { name: "Open", exact: true }).click();
  const r = page.locator(".rmcRegister");
  await expect(r.locator(":scope > article")).toContainText("DT-0398");
  if (savePhoto) await expect(r.locator(".proofThumb")).toBeVisible();
  await review(page, w, "record");
  await page.goto(home);
  await chooseProject(page, 1);
  await expect(tiles).toHaveText(["186 m³", "2", "3", "1"]);
  await chooseProject(page, 2);
  await expect(tiles).toHaveText(["226 m³", "3", "4", "2"]);
  await tiles.last().click();
  await expect(r.locator(".workRow")).toHaveCount(2);
  await review(page, w, "consumption");
  for (const [i, key, count] of [
    [0, "batches", 60],
    [1, "control", 5],
    [2, "delivery-tickets", 7],
  ]) {
    await page.goto(home);
    await expect(tiles.first()).toHaveText("412 m³");
    await tiles.nth(i).click();
    await expect(r.locator(".workRow")).toHaveCount(count);
    expect(page.url()).toContain("/rmc/" + key);
    await review(page, w, key);
  }
  await projectSession(page, "raju.k");
  await page.goto("/#/rmc/home?project=LVR-A");
  expect(
    (await (await page.request.get("/api/v1/ui/navigation")).json()).data.paths,
  ).not.toContain("/rmc/home");
  await expect(page.locator("[role=alert]").first()).toBeVisible();
  await expect(h).toHaveCount(0);
});
