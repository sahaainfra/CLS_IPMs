import { test, expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
everySize("Estimates rate pages", async (page, w) => {
  test.setTimeout(420000);
  await projectSession(page, "lakshmi.k");
  const view = page.locator(".raPages");
  const tabs = page.locator(".raTabs");
  const press = async (label) => {
    await expect(tabs).toBeAttached();
    if (!(await tabs.isVisible()))
      await page.locator(".pageHeader .sheetToggle").click();
    await tabs.getByRole("button", { name: label, exact: true }).click();
  };
  const review = async (name) => {
    // More tools may join; these five stay, each once.
    for (const label of [
      "Rate library",
      "Schedule of rates",
      "Rate analyses",
      "Impact",
      "Overheads and profit",
    ])
      await expect(tabs.locator("button").getByText(label, { exact: true })).toHaveCount(1);
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate(
          (el, on) => el.classList.toggle("comfortable", on),
          comfortable,
        );
      await noOverflow(page);
      await bigEnough(page);
      const clipped = await page
        .locator(".raPages,.raTabs,.mdmBook")
        .evaluateAll((roots) =>
          roots.flatMap((root) =>
            Array.from(
              root.querySelectorAll(
                "h1,h2,button,.status,.steps li,label,.workRow b",
              ),
            )
              .filter((el) => {
                const css = getComputedStyle(el);
                return (
                  // The one-line page title: density.spec.js checks its tooltip.
                  !el.matches(".pageTitle[title] > h1") &&
                  el.checkVisibility() &&
                  el.clientWidth &&
                  ((el.scrollWidth > el.clientWidth + 2 &&
                    css.overflowX !== "visible") ||
                    (el.scrollHeight > el.clientHeight + 2 &&
                      css.overflowY !== "visible"))
                );
              })
              .map((el) => el.textContent.slice(0, 50)),
          ),
        );
      expect(clipped, name).toEqual([]);
    }
    await page.evaluate(() => scrollTo(0, 0));
    if (process.env.EST_MODULE_SHOTS || process.env.RATE_SHOTS)
      await page.screenshot({
        path:
          (process.env.EST_MODULE_SHOTS
            ? "audit-reports/fresh-ui/09-est/109-admin-"
            : "audit-reports/fresh-ui/09-rates/") +
          name +
          "-" +
          w +
          ".png",
      });
  };
  await page.goto("/#/admin/rate-analyses?project=LVR-A");
  const main = view.locator(".workRow").filter({ hasText: "RA-0231" });
  await expect(main).toBeVisible();
  await review("analyses");
  const filters = view.locator(".kitToolbar .sheetToggle");
  if (w < 768) await filters.click();
  await view.locator(".raScope").selectOption("Standard library");
  await expect(view.locator(".workRow")).toHaveCount(1);
  // Applying a scope reloads the register and closes its phone sheet.
  if (w < 768) await filters.click();
  await view.locator(".raScope").selectOption("All");
  await expect(main).toBeVisible();
  await view.getByRole("button", { name: /^Out of date/ }).click();
  await expect(view).toContainText("No matching tasks");

  await view.getByRole("button", { name: /^In approval/ }).click();
  await expect(view.locator(".workRow")).toHaveCount(1);
  await view.getByRole("button", { name: /^All / }).click();
  await main.click();
  if (w >= 1024) {
    await expect(view.locator(".detail .estMeter")).toHaveCount(4);
    await view.locator(".detail").getByText("Open", { exact: true }).click();
  }
  await expect(view.locator(".raResources tbody tr")).toHaveCount(6);
  await expect(view).toContainText("RCC slab and beam");
  const header = view.locator(".raRecordHeader");
  await expect(header.locator(".raReference")).toHaveText("RA-0231 · v1");
  await expect(w < 768 ? view.locator(".raRecordName") : header).toContainText(
    "RCC M30 slabs and beams",
  );
  if (w < 768) {
    const name = view.locator(".raRecordName");
    await expect(name).toBeVisible();
    const title = await header.locator("h1").boundingBox();
    expect((await name.boundingBox()).y).toBeGreaterThanOrEqual(title.y + title.height);
    const back = await header.locator(".pageBack").boundingBox();
    expect(Math.min(back.width, back.height)).toBeGreaterThanOrEqual(44);
    const icon = await header.locator(".deskGlyph > svg:not(.deskReturn)").boundingBox();
    expect(icon.width).toBeLessThanOrEqual(20);
  }
  const actions = view.locator(".raRecordActions");
  const approval = actions.getByRole("button", { name: "Open approval" });
  const print = actions.getByRole("button", { name: "Print" });
  await expect(approval).toBeVisible();
  await expect(print).toBeVisible();
  const approveBox = await approval.boundingBox();
  const printBox = await print.boundingBox();
  expect(Math.abs(approveBox.y - printBox.y)).toBeLessThan(1);
  expect(approveBox.x + approveBox.width).toBeLessThanOrEqual(printBox.x);
  if (w < 768)
    expect(Math.abs(approveBox.width - printBox.width)).toBeLessThan(1);
  const quantity = view.locator(".raResources thead th").nth(1);
  const firstQty = view.locator(".raResources tbody .priceSource").first();
  const col = await quantity.boundingBox();
  const cell = await firstQty.boundingBox();
  expect(Math.abs(col.x + col.width - cell.x - cell.width)).toBeLessThan(1);
  const facts = view.locator(":scope > details").first();
  await facts.locator("summary").click();
  await expect(facts.getByText("Direct cost", { exact: true })).toBeVisible();
  await facts.locator("summary").click();
  await expect(facts.getByText("Direct cost", { exact: true })).toBeHidden();
  await review("analysis");
  await press("Impact");
  await view.getByLabel("Resource").selectOption({ label: "LVR-A · MASON" });
  await view.locator("[name=price]").fill("1000");
  await view.getByText("Calculate impact").click();
  await expect(view.locator(".raResult article")).toHaveCount(3);
  await expect(view.locator(".raResult")).toContainText("EST-0012");
  await expect(view.locator(".raResult")).toContainText("Up");
  await review("impact");
  if (process.env.EST_MODULE_SHOTS || process.env.RATE_SHOTS) {
    await view
      .locator(".raResult")
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({
      path:
        (process.env.EST_MODULE_SHOTS
          ? "audit-reports/fresh-ui/09-est/109-admin-"
          : "audit-reports/fresh-ui/09-rates/") +
        "changes-" +
        w +
        ".png",
    });
  }
  await view.locator("[name=price]").fill("900");
  await expect(view.locator(".raResult")).toHaveCount(0);
  await view.getByText("Calculate impact").click();
  await expect(view.locator(".raResult")).toContainText("Down");

  await press("Schedule of rates");
  await expect(view.locator(".raBooks button")).toHaveCount(3);
  await review("editions");
  await view.locator(".raBooks button").filter({ hasText: "CPWD" }).click();
  await expect(view.locator(".scheduleItems tbody tr")).toHaveCount(2);
  await view.locator("input[type=search]").fill("concrete");
  await expect(view.locator(".scheduleItems tbody tr")).toHaveCount(1);
  await review("items");
  await view.getByText("New edition", { exact: true }).click();
  await expect(view.locator("[name=year_label]")).toBeVisible();
  await review("new-edition");
  if (w === 390 || w === 1280) {
    await view.locator("[name=year_label]").fill("2027");
    await view.locator("[name=effective_from]").fill("2027-04-01");
    await view.getByRole("button", { name: "Submit for approval" }).click();
    await expect(view.locator(".status")).toHaveText("In approval");
    await expect(view.getByText("Open approval")).toBeVisible();
  }
  await press("Rate library");
  await expect(page.locator(".mdmBook .workRow").first()).toBeVisible();
  await review("library");
  await press("Rate analyses");
  await expect(main).toBeVisible();
  await page.goto("/#/admin/rate-analyses?project=NH44-B");
  await expect(view.locator(".workRow")).toHaveCount(4);
  await expect(view).toContainText("RA-0244");
  await review("bridge");
  await page.goto("/#/admin/rate-analyses/analysis?project=NH44-B");
  await expect(view.locator("h1")).toContainText("RA-0244");

  await projectSession(page, "ramesh.p");
  await page.goto("/#/admin/rate-analyses?project=LVR-A");
  await main.click();
  if (w >= 1024)
    await view.locator(".detail").getByText("Open", { exact: true }).click();
  await expect(view.locator(".raResources tbody tr")).toHaveCount(6);
  await expect(view).not.toContainText("Direct cost");
});
