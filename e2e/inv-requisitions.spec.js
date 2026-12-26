import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { withInv } from "../src/server/modules/inv/index.js";
import { post } from "../src/server/modules/inv/posting.js";
import { store } from "../src/server/modules/updates/store.js";
import { transaction } from "../src/server/platform/db/index.js";

const now = "2026-12-18T06:00Z",
  root = ".storesPage";
// The steel in the store is kept for SRQ-0014. 4.800 MT more is free.
usePersonalServer(
  ({ db, config, clock }) => {
    const deps = withInv({ db, config, clock }),
      s = store(deps, { companyId: "CLS" }),
      actor = s.person("CLS:naresh.p"),
      { id: itemId } = s.one(
        "SELECT id FROM mdm_items WHERE project_id='LVR-A' AND name='TMT Fe550D · Reinforcement'",
      ),
      { id: storeId } = s.one("SELECT id FROM inv_stores WHERE code='LVR-MS'");
    transaction(db, () =>
      post(
        { deps, actor, s: store(deps, actor), projectId: "LVR-A" },
        {
          docType: "TRY",
          docId: "e2e-steel",
          docNo: "e2e-steel",
          movedOn: "2026-12-18",
          lines: [
            {
              lineId: "e2e-steel",
              storeId,
              itemId,
              inMilli: 4800,
              valuePaise: 32136000,
            },
          ],
        },
      ),
    );
  },
  () => Date.parse(now),
);
const shoot = (page, w) => (name) =>
  page.screenshot({
    path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame{position:relative}.frame .bottom{position:absolute}",
  });
async function press(page, name) {
  const button = page
      .getByRole("button", { name, exact: true })
      .filter({ visible: true }),
    more = page
      .locator(".phoneAction .sheetToggle,.pageHeader .sheetToggle")
      .filter({ visible: true });
  await expect(button.or(more).first()).toBeVisible({ timeout: 15000 });
  if (!(await button.count())) await more.first().click({ timeout: 5000 });
  await button.first().click({ timeout: 5000 });
}
everySize(
  "A site requisition and the budget",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      // The second phone width works on after the first.
      second = w === 390;
    await page.clock.setFixedTime(now);
    await projectSession(page, "kiran.j");
    await page.goto("/#/inv/requisitions?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Requisitions");
    await expect(p.locator(".treeRow", { hasText: "SRQ-0014" })).toBeVisible();
    await press(page, "New requisition");
    await p.getByLabel("WBS code").fill("TMT");
    await p.getByRole("button", { name: /LVR-A\.04\.002/ }).click();
    await p.getByLabel("Item", { exact: true }).fill("TMT Fe550D");
    await p
      .locator(".procFound button")
      .filter({ hasText: "In the budget" })
      .first()
      .click();
    const quantity = p.getByLabel(/^Quantity/);
    await quantity.fill("2500");
    await expect(p.locator(".procGate")).toContainText("Over budget: blocked");
    await expect(p.locator(".storesWhat")).toContainText(
      "Ask for a budget revision: Kavitha N",
    );
    await quantity.fill("6");
    await expect(p.locator(".procGate")).toHaveText("Within budget · Rev 0");
    await expect(p.locator(".storesWhat")).toContainText(
      second
        ? "Free stock 0.000 MT · Lakeview main store · 6.000 MT short"
        : "Free stock 4.800 MT · Lakeview main store · 1.200 MT short",
    );
    await expect(p.locator(".storesWhat")).toContainText(
      "PO-0415 (Waiting for a revision)",
    );
    await p.getByLabel("Need by").fill("2026-12-22");
    await expect(p.locator(".storesWhat")).toContainText(
      `More than the December plan: 18.000 MT planned, ${second ? 30 : 24}.000 MT asked`,
    );
    await p.getByLabel("Purpose").fill("Slab 13 Tower B");
    await review(page, w, "", root);
    await shot("req-new");
    await press(page, "Send");
    await expect(p.locator(".pageHeader .status")).toHaveText(
      "Waiting for approval",
    );
    await expect(p.locator(".storesBand").first()).toContainText("Naresh P");
    await review(page, w, "", root);
    await shot("req-waiting");
    // The Storekeeper keeps what there is for the approved one.
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/requisitions?project=LVR-A");
    await p.getByRole("button", { name: /^Partly allocated 1$/ }).click();
    await expect(p.locator(".treeRow")).toHaveCount(1);
    await p.locator(".treeRow").getByText("SRQ-0014").click();
    await expect(p.locator(".pageHeader h1")).toHaveText("SRQ-0014");
    if (second) {
      await p.getByRole("button", { name: "Release 16.420 MT" }).click();
      await expect(p.locator(".pageHeader .status")).toHaveText("To allocate");
    }
    await press(page, "Allocate");
    const sheet = page.locator("dialog[open]");
    await expect(sheet.getByLabel(/^Quantity/)).toHaveValue(
      second ? "16.42" : "4.8",
    );
    await expect(sheet).toContainText(
      second
        ? "Free 16.420 MT · On hold 0.000 MT · Reserved 0.000 MT"
        : "Free 4.800 MT · On hold 0.000 MT · Reserved 11.620 MT",
    );
    await shot("req-allocate");
    await sheet.getByRole("button", { name: "Allocate" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(p.locator(".procLine")).toContainText("16.420 MT");
    await expect(p.locator(".procLine")).toContainText(
      "PO-0415 (Waiting for a revision) · 1.580 MT",
    );
    await expect(p.locator(".procLine")).toContainText("In the December plan");
    await review(page, w, "", root);
    await shot("req-0014");
  },
  120000,
);
everySize(
  "A requisition that is not in the budget",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    await page.unroute("**/api/v1/auth/me");
    await page.clock.setFixedTime(now);
    await projectSession(page, "sravani.t");
    await page.goto("/#/inv/requisitions");
    await p
      .getByRole("button", { name: /^Blocked by budget/ })
      .first()
      .click();
    await p.locator(".treeRow").getByText("SRQ-0016").click();
    await expect(p.locator(".pageHeader h1")).toHaveText("SRQ-0016");
    await expect(p.locator(".pageHeader .status")).toHaveText(
      "Blocked by budget",
    );
    await expect(p.locator(".procGate")).toContainText(
      "Not in the approved budget",
    );
    await expect(p.locator(".procGate button")).toHaveText(
      /Start a budget revision|Add to Rev 1/,
    );
    await expect(p.getByRole("button", { name: "Allocate" })).toHaveCount(0);
    await review(page, w, "", root);
    await shot("req-0016");
    await inTelugu(page);
    await page.goto("/#/inv/requisitions");
    await page.reload();
    await expect(p.locator(".treeRow").first()).toBeVisible();
    await expect(page.locator("h1")).toHaveText(say("te", "Requisitions"));
    await review(page, w, "", root);
    await shot("req-list-te");
  },
  90000,
);
