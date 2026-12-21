import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { operations, formKind } from "../src/shared/plantPages";
usePersonalServer();
async function checkPage(page, w, key, group) {
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const xl of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("xl", x), xl);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await page
      .locator(".plantRegister,.plantHome")
      .evaluate((root) =>
        [
          ...root.querySelectorAll(
            "button,summary,label,h1,h2,.status,.facts dd,select",
          ),
        ]
          .filter(
            (el) =>
              el.checkVisibility() &&
              el.clientWidth > 0 &&
              ((getComputedStyle(el).overflowX !== "visible" &&
                el.scrollWidth > el.clientWidth + 2) ||
                (getComputedStyle(el).overflowY !== "visible" &&
                  el.scrollHeight > el.clientHeight + 2)),
          )
          .map((el) => el.textContent.slice(0, 40)),
      );
    expect(clipped, key + " " + w + " XL=" + xl).toEqual([]);
  }
  if (process.env.PLANT_SHOTS && group)
    await page.screenshot({
      path: "audit-reports/fresh-ui/" + group + "/" + key + "-" + w + ".png",
    });
}
everySize("Machinery operations", async (page, w) => {
  await projectSession(page, "ganesh.p");
  await page.goto("/#/plant/home?project=LVR-A");
  await expect(page.getByRole("button", { name: "Log a shift" })).toBeVisible();
  await expect(page.locator(".plantHome .workRow")).toHaveCount(3);
  await checkPage(page, w, "shift-action", "075");
  await page
    .getByRole("button", { name: "Log a shift" })
    .click({ timeout: 10000 });
  await expect(page.locator("h1")).toHaveText("Daily Equipment Log");
  const root = page.locator(".plantRegister");
  for (const [i, o] of [
    { key: "dashboard", label: "Plant Dashboard", path: "/plant/dashboard" },
    ...operations,
  ].entries()) {
    await page.goto("/#" + o.path + "?project=LVR-A");
    await expect(root.locator("h1")).toHaveText(o.label);
    const form = formKind(o.key);
    await expect(
      root
        .locator(
          form ? "form select" : o.key === "gantt" ? "tbody tr" : ".workRow",
        )
        .first(),
    ).toBeVisible();
    await checkPage(
      page,
      w,
      o.key.replace("/", "-"),
      "07" + (5 + Math.floor(i / 6)),
    );
    if (["fuel-reports", "utilisation"].includes(o.key) && w === 1280) {
      for (const [name, ext] of [
        ["Excel", ".xlsx"],
        ["PDF", ".pdf"],
      ]) {
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: 15000 }),
          root.getByRole("button", { name, exact: true }).click(),
        ]);
        expect(file.suggestedFilename()).toContain(ext);
        expect(await file.failure()).toBeNull();
      }
    }
    if (["log-verification", "fuel-anomalies", "allocations"].includes(o.key)) {
      await root.locator(".workRow").first().click();
      await expect(root.locator(".detail")).toBeVisible();
      await checkPage(page, w, o.key + "-detail");
    }
  }
  if (w === 360 || w === 1280) {
    await page.goto("/#/plant/log-entry?project=LVR-A");
    await root.locator("[name=machineId]").selectOption({ index: 4 });
    await root.locator("[name=day]").fill("2026-12-28");
    await root.locator("[name=shift]").selectOption("Night");
    for (const [name, value] of Object.entries({
      opening: "322",
      closing: "327",
      available: "8",
      note: "Night test",
    }))
      await root.locator("[name=" + name + "]").fill(value);
    await root.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(root.getByText(/LOG-.*DRAFT/).first()).toBeVisible();
    await root.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(root.locator(".detail")).toContainText("Night test");
    await expect(root.locator(".detail")).toContainText("SUBMITTED");
    if (w === 360) {
      await page.goto("/#/plant/requisitions/new?project=LVR-A");
      await root.locator("[name=note]").fill("Offline hoist");
      await root.locator("[name=day]").fill("2027-01-02");
      await root.locator("[name=through]").fill("2027-01-05");
      await page.context().setOffline(true);
      await root
        .getByRole("button", { name: "Save draft", exact: true })
        .click();
      await expect(root.getByText(/Queued as draft/)).toBeVisible();
      await page.context().setOffline(false);
      await expect(
        root.getByRole("button", { name: /Offline hoist/ }),
      ).toBeVisible();
    }
  }
});
