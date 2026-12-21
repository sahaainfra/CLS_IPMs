import { test, expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { pages } from "../src/shared/rmcPages";
import { review, download } from "./rmc-review";
usePersonalServer();
everySize("Batching registers", async (page, w) => {
  test.setTimeout(340000);
  await projectSession(page, "ravi.t");
  const root = page.locator(".rmcOps");
  for (const [i, p] of pages.slice(1).entries()) {
    const name = (i < 6 ? "091/" : "092/") + p.key;
    await page.goto("/#" + p.path + "?project=LVR-A");
    await expect(root.locator(".workRow").first()).toBeVisible();
    await review(page, w, name);
    if (p.key === "delivery-tickets") {
      await expect(
        root.getByText("Average load", { exact: false }).first(),
      ).toBeVisible();
      await review(
        page,
        w,
        "094/trips",
        '.rmcOps section.stack:has(> h2:text-is("Transit mixer trips"))',
      );
    }
    if (w === 1280 && p.key === "cost-report")
      await download(page, root, "Excel");
    await root.locator(".workRow").first().click();
    await expect(root.locator(".rmcDetail")).toBeVisible();
    await review(page, w, name + "-record");
    if (
      [
        "plants",
        "mix-designs",
        "batches",
        "transfer-rates",
        "delivery-tickets",
      ].includes(p.key)
    ) {
      await page.goto("/#" + p.path + "?project=LVR-A&tab=new");
      await review(page, w, name + "-new", ".rmcEntry");
    }
  }
});
