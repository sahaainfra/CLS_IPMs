import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// Two test categories without a mapping, one for each width, and one mapping
// whose cost code stands on another account.
usePersonalServer(({ db }) => {
  for (const [code, name] of [
    ["TIL", "Tiles"],
    ["PNT", "Paints"],
  ])
    db.prepare(
      `INSERT INTO mdm_catalog(id,company_id,project_id,page,code,name,details,state,created_at,created_by,updated_at,updated_by)
 SELECT 'test-'||?,company_id,project_id,page,?,?,details,state,created_at,created_by,updated_at,updated_by
 FROM mdm_catalog WHERE page='categories' AND code='CEM' AND project_id='LVR-A' LIMIT 1`,
    ).run(code, code, name);
  db.exec(
    "UPDATE fin_category_mappings SET expense_account_id=(SELECT id FROM fin_accounts WHERE code='560004') WHERE category='EQUIPMENT'",
  );
});
test.use({ actionTimeout: 15000 });
const root = ".finMaster";
everySize(
  "Item category mapping",
  async (page, w) => {
    await projectSession(page, "naveen.k");
    const m = page.locator(root);
    const open = async (path) => {
      await page.goto("/#/finance/" + path);
      await expect(m.locator("h1").first()).toBeVisible();
    };
    await open("category-mapping");
    await expect(m.locator(".treeRow")).toHaveCount(11);
    await expect(m.locator(".finUnmapped li")).toHaveCount(2);
    await expect(m.locator(".finUnmapped .status").first()).toHaveText(
      "Not mapped",
    );
    await expect(m).toContainText("Cost code points to another account");
    await review(page, w, "mapping-list", root);
    await open("category-mapping?id=EQUIPMENT");
    await expect(m.locator(".finWarning")).toContainText(
      "PLT-HIRE → 560002 · Expense account 560004",
    );
    await open("category-mapping?id=CEMENT");
    await expect(m).toContainText("Use for the budget mapping");
    await review(page, w, "mapping-record", root);
    // The second width finds the first category waiting for approval.
    const [code, name, mapping] =
      w === 390 ? ["PNT", "Paints", "TOOLS"] : ["TIL", "Tiles", "CONSUMABLE"];
    await open("category-mapping");
    await m.getByRole("button", { name: "Map " + name }).click();
    await expect(m.locator("[name=itemCategory]")).toHaveValue(code);
    await m.locator("[name=mapping]").selectOption(mapping);
    await m.locator("[name=reason]").fill("New category in the Item Master");
    await review(page, w, "mapping-map", root);
    await m.getByRole("button", { name: "Send for approval" }).click();
    await expect(m.getByText("Sent for approval")).toBeVisible();
    await inTelugu(page);
    await open("category-mapping");
    await page.reload();
    await expect(m).toContainText(say("te", "Not mapped"));
    await review(page, w, "mapping-telugu", root);
    await page.unroute("**/api/v1/auth/me");
  },
  420000,
);
