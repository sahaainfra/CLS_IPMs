import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// NH-44 starts without its open revision, so that a new one can be made.
usePersonalServer(({ db }) =>
  db.exec(`UPDATE bud_documents SET state='WITHDRAWN' WHERE project_id='NH44-B' AND kind='BUDGET' AND state='SUBMITTED';
    UPDATE core_revisions SET status='CANCELLED' WHERE project_id='NH44-B' AND entity_type='bud.budget' AND status='SUBMITTED'`),
);
const root = ".finMaster",
  path = "/#/finance/wbs-cost-codes";
everySize(
  "WBS lines to cost codes",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const m = page.locator(root),
      project = m.getByRole("combobox", { name: "Project" });
    await page.goto(path);
    // Lakeview has a revision with its approvers.
    await project.selectOption("LVR-A");
    await expect(m).toContainText("Waits until Rev 1 is decided");
    await expect(
      page.getByRole("button", { name: "Make the revision" }),
    ).toHaveCount(0);
    await review(page, w, "wbs-waits", root);
    // An override of a WBS section can be saved for later.
    await m.locator(".finRules summary").click();
    await m.getByLabel("WBS section").selectOption({ index: 1 });
    await m.getByRole("button", { name: "Add override" }).click();
    await page.getByRole("button", { name: "Save the proposal" }).click();
    await expect(m.getByRole("status")).toContainText("The proposal is saved");
    await expect(m.locator(".finRules")).toContainText("Proposal saved");
    await project.selectOption("NH44-B");
    await expect(m).toContainText("₹76,90,00,000.00");
    await expect(m).toContainText("11.52 %");
    await expect(m).toContainText("The totals agree");
    const rows = m.locator(".treeRow");
    // The second width of a phone run finds the draft of the first.
    const make = page.getByRole("button", { name: "Make the revision" });
    await expect(
      make.or(m.getByRole("button", { name: "Send for approval" })),
    ).toBeVisible();
    // Five reclassifications and two removals for contingency and reserve.
    await expect(rows).toHaveCount(7);
    await review(page, w, "wbs-cost-codes", root);
    if (w < 768) await page.getByRole("button", { name: "Filters" }).click();
    await page.getByRole("button", { name: "Changes only" }).click();
    if (w < 768)
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Close" })
        .click();
    await expect(rows).toHaveCount(18);
    if (await make.isVisible()) await make.click();
    await expect(m.locator(".finDraft")).toContainText(
      "Total and margin unchanged",
    );
    await expect(
      m.getByRole("button", { name: "Send for approval" }),
    ).toBeEnabled();
    await review(page, w, "wbs-draft", root);
    await inTelugu(page);
    await page.reload();
    await expect(m.locator("h1")).toHaveText(say("te", "WBS to Cost Codes"));
    await review(page, w, "wbs-telugu", root);
    await page.unroute("**/api/v1/auth/me");
    // Only the widest run sends it, so that no other width waits for it.
    if (w === 1280) {
      await page.reload();
      await project.selectOption("NH44-B");
      await m.getByRole("button", { name: "Send for approval" }).click();
      await expect(m).toContainText("Waits until Rev 2 is decided");
    }
    // A site engineer has neither the page nor its data.
    await projectSession(page, "kiran.j");
    await page.goto(path);
    await expect(m).toHaveCount(0);
  },
  420000,
);
