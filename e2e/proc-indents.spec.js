import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// The steel of the demo is asked for already. Here it is still open, so that
// the 46.800 MT can be raised again.
usePersonalServer(({ db }) =>
  db.exec(`UPDATE proc_indents SET deleted_at='2026-12-18' WHERE reference IN ('MR-0203','MR-0204');
    UPDATE proc_indent_lines SET deleted_at='2026-12-18' WHERE indent_id IN (SELECT id FROM proc_indents WHERE deleted_at IS NOT NULL);
    DELETE FROM bud_cost_entries WHERE doc_no='MR-0203';
    UPDATE proc_purchase_plan_lines SET indent_id=NULL WHERE indent_id IN (SELECT id FROM proc_indents WHERE deleted_at IS NOT NULL)`),
);
const root = ".procPage";
everySize(
  "Indents",
  async (page, w) => {
    const m = page.locator(root),
      list = m.locator(".treeRow");
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    await projectSession(page, "rajesh.b");
    await page.goto("/#/proc/indents?project=all");
    const named = (reference) => list.filter({ hasText: reference });
    await expect(named("MR-0210")).toContainText("Approved");
    await expect(named("MR-0207")).toContainText("Waiting for item code");
    await expect(named("MR-0205")).toContainText("Blocked");
    await review(page, w, "", root);
    await shot("indents");
    await named("MR-0210").getByRole("button").click();
    await expect(m).toContainText("23.320 MT");
    await expect(m).toContainText("₹17,54,520.00");
    await expect(m).toContainText("Split P7 and P8 by delivery date");
    await review(page, w, "", root);
    await shot("indent-piers");
    // Project controls find the way to the budget from the membrane.
    await projectSession(page, "sravani.t");
    await page.goto("/#/proc/indents?project=LVR-A&id=MR-0205");
    await page.reload();
    await m.getByRole("button", { name: /budget revision|Add to Rev/ }).click();
    await expect(page).toHaveURL(/#\/bud\/budget\?.*NEW_ITEM/);
    // The site engineer raises an indent.
    await projectSession(page, "kiran.j");
    await page.goto("/#/proc/indents?project=LVR-A&q=new");
    await page.reload();
    const search = m.getByRole("searchbox");
    await search.fill("04.002");
    await m.locator(".procFound button").first().click();
    await m
      .locator(".procFound button")
      .filter({ hasText: "TMT Fe550D" })
      .click();
    await m.getByLabel("Quantity").fill("46.8");
    await expect(m.locator(".procGate")).toContainText(
      /Over budget: blocked · (22|0)\.000 MT left in Rev 0/,
    );
    await m.getByLabel("Need by").fill("2027-01-06");
    await m.getByLabel("Purpose").fill("Slab of level 14");
    await review(page, w, "", root);
    await shot("indent-new");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const submit = page.getByRole("button", { name: "Submit", exact: true });
    await expect(submit).toBeDisabled();
    await review(page, w, "", root);
    await shot("indent-blocked");
    const now = m.getByRole("button", { name: /Raise now/ });
    await now.click();
    await expect(m).toContainText("Within budget · Rev 0");
    await expect(m.locator(".procPapers .finLink")).toHaveCount(1);
    await expect(submit).toBeEnabled();
    await shot("indent-now");
    await m.locator(".procPapers .finLink").click();
    await expect(m).toContainText("24.800 MT");
    await expect(m).toContainText("0.000 MT left in Rev 0");
    await inTelugu(page);
    await page.reload();
    await expect(m).toContainText(
      say("te", "Over budget: blocked · {amount} left in {code}", {
        amount: "0.000 MT",
        code: "Rev 0",
      }),
    );
    await review(page, w, "", root);
    await shot("indent-te");
    await page.unrouteAll();
  },
  600000,
);
