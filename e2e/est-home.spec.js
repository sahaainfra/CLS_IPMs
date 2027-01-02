import {chooseProject} from "./admin-checks";
import { expect, test } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { sitePhoto } from "../seeds/demo/site-photo.js";

usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
async function review(page, w, name = "") {
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await page
      .locator(".estHome,.estRecords")
      .evaluateAll((roots) =>
        roots.flatMap((root) =>
          Array.from(
            root.querySelectorAll(
              "button,summary,h1,h2,label,.status,.steps li,td,th",
            ),
          )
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
            .map((el) => el.textContent.slice(0, 70)),
        ),
      );
    expect(clipped).toEqual([]);
  }
  if ((process.env.EST_MODULE_SHOTS || process.env.EST_SHOTS) && name) {
    if (name === "home") await page.evaluate(() => window.scrollTo(0, 0));
    else
      await page
        .locator(name === "chart" ? ".setupChart" : ".detail:visible")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.screenshot({
      path: (process.env.EST_MODULE_SHOTS ? "audit-reports/fresh-ui/09-est/109-dashboard-" : "audit-reports/fresh-ui/09-est/") + name + "-" + w + ".png",
    });
  }
}
everySize("Estimates dashboard", async (page, w) => {
  test.setTimeout(360000);
  await projectSession(page, "lakshmi.k");
  const home = "/#/est/home?project=all";
  await page.goto(w === 360 ? "/#/estimates?project=all" : home);
  const h = page.locator(".estHome"),
    tiles = h.locator(".stats strong"),
    rows = h.locator(".worklist .workRow"),
    chips = h.locator(".worklist>.chips button"),
    detail = h.locator(".detail:visible"),
    records = page.locator(".estRecords");
  await expect(tiles).toHaveText(["4", "29", "9", "3"]);
  // With the analysis of extra item EI-04 (ERP-137).
  await expect(rows).toHaveCount(7);
  await expect(h.locator(".estRates button")).toHaveCount(4);
  await expect(h.locator(".mixBar")).toHaveCount(2);
  await expect(h.getByText("Dashboard snapshot")).toBeVisible();
  expect(
    await h
      .locator(".stats")
      .evaluate(
        (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(w < 768 ? 3 : 4);
  await review(page, w, "home");
  await review(page, w, "chart");
  if (w === 1280) {
    await h.getByText("Dashboard snapshot").click();
    for (const [label, ext] of [
      ["PDF", "pdf"],
      ["Excel", "xlsx"],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        h.getByRole("button", { name: label, exact: true }).click(),
      ]);
      expect(await file.failure()).toBeNull();
      expect(file.suggestedFilename()).toContain("est-dashboard");
      if (process.env.EST_SHOTS)
        await file.saveAs(process.env.EST_SHOTS + "/est-dashboard." + ext);
    }
  }
  for (const [key, count] of [
    [3, 2],
    [2, 1],
    [1, 4],
    [0, 7],
  ]) {
    await chips.nth(key).click();
    await expect(rows).toHaveCount(count);
  }
  await rows.filter({ hasText: "EST-0012" }).click();
  await expect(detail).toContainText("₹147.85 Cr");
  await expect(detail.locator("[aria-current=step]")).toContainText(
    "In approval",
  );
  await review(page, w, "detail");
  await rows.filter({ hasText: "EST-0013" }).click();
  await detail.getByRole("button", { name: "Photo", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("EST-0013");
  if (w === 390 || w === 1280) {
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ latitude: 17.43, longitude: 78.39 });
    await sheet.locator("input[capture]").setInputFiles({
      name: "BOQ.jpg",
      mimeType: "image/jpeg",
      buffer: await sitePhoto(),
    });
    await expect(sheet).toContainText("17.4300");
    await sheet.getByText("Save photo", { exact: true }).click();
    await expect(detail).toContainText("Photo saved");
  } else await page.keyboard.press("Escape");
  await detail.getByRole("button", { name: "Open", exact: true }).click();
  await expect(records.locator(":scope > article")).toHaveCount(14);
  if (w === 390 || w === 1280)
    await expect(records.locator(".proofThumb")).toBeVisible();
  await review(page, w);
  await page.goto(home);
  await chooseProject(page, 1);
  await expect(tiles).toHaveText(["2", "14", "3", "2"]);
  await chooseProject(page, 2);
  await expect(tiles).toHaveText(["2", "15", "6", "1"]);
  await chooseProject(page, 0);
  await expect(tiles).toHaveText(["4", "29", "9", "3"]);
  for (const [i, count] of [
    [0, 4],
    [1, 15],
    [2, 6],
    [3, 3],
  ]) {
    await tiles.nth(i).click();
    await expect(
      records.locator(i === 1 || i === 2 ? "article" : ".workRow"),
    ).toHaveCount(count);
    await review(page, w);
    await page.goto(home);
  }
  if(w<768)await h.locator(".pageHeader .sheetToggle").click();
  await h.getByRole("button", { name: "Rate analysis" }).click();
  await records.locator(".workRow").filter({ hasText: "RA-0231" }).click();
  if (w >= 1024)
    await records.locator(".detail").getByText("Open", { exact: true }).click();
  await expect(records.locator(".raResources tbody tr")).toHaveCount(6);
  await page.goto(home);
  for (const [i, tab] of [
    "materials",
    "machines",
    "plant",
    "labour",
  ].entries()) {
    await h.locator(".estRates button").nth(i).click();
    const rates = page.locator(".rmcRegister .rateTable tbody tr");
    await expect(rates).toHaveCount(tab === "materials" ? 4 : 3);
    if (tab === "materials") {
      for (const code of ["CURING", "CEM-00019", "FE550D", "ITM-06000"])
        await expect(rates.filter({ hasText: code })).toHaveCount(1);
    }
    const source=await page.request.get("/api/v1/est/rate-sources?projectId=all");
    const records=(await source.json()).data.rows.filter(r=>r.tab===tab);
    expect(records.length).toBeGreaterThan(0);
    await expect(page.locator(".rmcRegister .rateTable tbody tr")).toHaveCount(records.length);
    expect(page.url()).toContain("tab=" + tab);
    await page.goto(home);
  }
  if (w !== 360) {
    await rows.filter({ hasText: "EST-0015" }).click();
    await detail.getByRole("button", { name: "Re-price" }).click();
    await expect(tiles.nth(2)).toHaveText("3");
    await h.getByRole("button", { name: "New estimate" }).click();
    await records.locator("[name=title]").fill("Tender estimate");
    await records.locator("[name=region]").fill("TS");
    await records.locator("[name=due]").fill("2027-06-30");
    await review(page, w);
    await records.getByText("Save draft").click();
    await expect(records.locator("h1")).toContainText("Tender estimate");
  }
  await projectSession(page, "ramesh.p");
  await page.goto("/#/est/home?project=LVR-A");
  await expect(tiles).toHaveText([w === 360 ? "2" : "3", "14", "3", "2"]);
  await expect(h.locator(".setupChart")).toHaveCount(0);
  await expect(h.getByText("New estimate")).toHaveCount(0);
  await projectSession(page, "kiran.j");
  await page.goto("/#/est/home?project=LVR-A");
  expect(
    (await (await page.request.get("/api/v1/ui/navigation")).json()).data.paths,
  ).not.toContain("/est/home");
  await expect(page.locator("[role=alert]").first()).toBeVisible();
  await expect(h).toHaveCount(0);
});
