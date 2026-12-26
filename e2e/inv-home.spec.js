import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { chooseProject } from "./admin-checks";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { storyRows } from "../tests/helpers/storesStory";
import { withInv } from "../src/server/modules/inv";
let code;
// The figures of the day of the demo story, 18 Dec 2026.
usePersonalServer(
  (deps) => storyRows(withInv(deps)),
  () => Date.parse("2026-12-18T06:00Z"),
  (m) => (code = m.code),
);
const root = ".storesHome";
everySize(
  "Stores home",
  async (page, w) => {
    const shot = (name) =>
      page.screenshot({
        path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
        fullPage: true,
      });
    const h = page.locator(root),
      tiles = h.locator(".stats strong"),
      chips = h.locator(".worklist>.chips button"),
      rows = h.locator(".workRow");
    await projectSession(page, "naresh.p");
    // The old menu address opens the same page. The Storekeeper's phone opens on
    // the day, with the figures behind a button.
    await page.goto("/#/inventory?project=LVR-A");
    if (w < 768) await page.getByRole("button", { name: "Figures" }).click();
    await expect(tiles).toHaveCount(10);
    // Two loads of PO-0398 are received, the third waits for its photo.
    await expect(tiles.nth(0)).toHaveText("0");
    await expect(tiles.nth(1)).toHaveText("1");
    await expect(tiles.nth(5)).toHaveText("2");
    const out = h.locator(".storesOut");
    await expect(out).toContainText(
      "Cement OPC 53 grade, Lakeview main store: 94.000 t, about 5 days",
    );
    await expect(out).toContainText("STO-0001 40.000 t in transit");
    await expect(out).toContainText("PO-0412 3,200.000 bag · 4 Jan 2027");
    await expect(out).toContainText("No open order");
    await expect(chips).toHaveText([
      "All 7",
      "Today 5",
      "Waiting with me 0",
      "Waiting for photo 1",
      "In transit 1",
    ]);
    await expect(h.locator(".storesWeek")).toHaveCount(4);
    await review(page, w, "", root);
    await shot("home");
    await chips.nth(3).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("GRN-0003");
    await chips.nth(4).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("STO-0001");
    await review(page, w, "", root);
    await shot("home-transit");
    // One store at a time.
    const store = h.getByLabel("Store", { exact: true });
    await store.selectOption({ label: "Lakeview aggregate yard" });
    await expect(tiles.nth(5)).toHaveText("1");
    await expect(out).not.toContainText("Cement");
    await expect(h.locator(".storesWeek")).toHaveCount(2);
    await projectSession(page, "mahesh.r", () => code);
    await page.goto("/#/inv?project=all");
    await page.reload();
    await expect(tiles.nth(7)).toHaveText("1");
    await expect(store.locator("option")).toHaveCount(5);
    await review(page, w, "", root);
    await shot("home-both");
    await chooseProject(page, 1);
    await expect(store.locator("option")).toHaveCount(3);
    await inTelugu(page);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: say("te", "Stores"), exact: true }).first(),
    ).toBeVisible();
    await review(page, w, "", root);
    await shot("home-te");
    await page.unrouteAll();
    // A site engineer sees no value. Without the right there is no page.
    await projectSession(page, "kiran.j");
    await page.goto("/#/inv?project=LVR-A");
    await page.reload();
    await expect(tiles).toHaveCount(7);
    await expect(h.locator(".storesWeeks")).toHaveCount(0);
    await projectSession(page, "kavitha.n");
    await page.goto("/#/inv?project=LVR-A");
    await page.reload();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(h).toHaveCount(0);
  },
  420000,
);
