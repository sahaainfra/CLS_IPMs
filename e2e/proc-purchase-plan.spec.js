import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer();
const root = ".procPage";
everySize(
  "Purchase plans",
  async (page, w) => {
    const phone = w < 768,
      m = page.locator(root),
      line = (text) =>
        m
          .locator(phone ? ".procCards li" : ".procLines tbody tr")
          .filter({ hasText: text })
          .first();
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    await projectSession(page, "rajesh.b");
    await page.goto("/#/proc/purchase-plans?project=all");
    const plans = m.locator(".treeRow");
    await expect(plans.first()).toContainText("PPL-0006");
    await expect(plans.nth(1)).toContainText("PPL-0005");
    await review(page, w, "", root);
    await shot("plans");
    await plans.nth(1).getByRole("button").click();
    await expect(m).toContainText("PPL-0005 · January 2027");
    await expect(line("M-sand")).toContainText("25 Dec 2026");
    await expect(line("M-sand")).toContainText("860.000 m³");
    await expect(line("TMT Fe550D")).toContainText("22.000 MT left in Rev 0");
    await expect(line("APP waterproofing")).toContainText("Not in budget");
    await expect(
      line("M-sand").getByRole("button", { name: "Raise indent" }),
    ).toBeVisible();
    await review(page, w, "", root);
    await shot("plan-lakeview");
    await page.goto("/#/proc/purchase-plans?project=NH44-B");
    await plans.first().getByRole("button").click();
    await expect(line("Elastomeric bearing")).toContainText(
      "Waiting for item code",
    );
    await expect(m).toContainText("Venkat S");
    await review(page, w, "", root);
    await shot("plan-nh44");
    // A new plan, a line that is over the budget, and its correction.
    if (w === 360 || w === 1280) {
      const month = w === 360 ? "2027-04" : "2027-05";
      await page.goto("/#/proc/purchase-plans?project=LVR-A&q=new");
      await m.getByLabel("Project").selectOption("LVR-A");
      await m.getByLabel("Month").fill(month);
      await m.getByRole("button", { name: "Generate" }).click();
      await expect(m.getByRole("alert")).toContainText(
        "No approved material plan for this month",
      );
      await m.getByLabel("Start without the material plan").check();
      await m.getByRole("button", { name: "Generate" }).click();
      await m.getByRole("button", { name: "Add a line" }).click();
      const choice = m.getByLabel("Budget line");
      await choice.selectOption({
        label: "TMT Fe550D · Reinforcement · LVR-A.04.002",
      });
      await m.getByLabel("Quantity").fill("30");
      await m.getByLabel("Need by").fill(month + "-20");
      await m.getByLabel("Item category").selectOption("STL");
      await review(page, w, "", root);
      await shot("plan-line");
      await m.getByRole("button", { name: "Save" }).click();
      await expect(line("TMT Fe550D")).toContainText("Blocked");
      await line("TMT Fe550D").getByRole("button", { name: "Change" }).click();
      await m.getByLabel("Quantity").fill("20");
      await m.getByRole("button", { name: "Save" }).click();
      await expect(line("TMT Fe550D")).toContainText("To indent");
      await m.getByRole("button", { name: "Submit" }).click();
      await expect(m).toContainText("Waiting for approval");
    }
    // Project controls start the budget revision from the stopped line.
    await projectSession(page, "sravani.t");
    await page.goto("/#/proc/purchase-plans?project=LVR-A&id=PPL-0005");
    await page.reload();
    await line("APP waterproofing")
      .getByRole("button", { name: /budget revision|Add to Rev/ })
      .click();
    await expect(page).toHaveURL(/#\/bud\/budget\?.*NEW_ITEM/);
    await page.goto("/#/proc/purchase-plans?project=LVR-A&id=PPL-0005");
    await expect(m.getByRole("button", { name: "Raise indent" })).toHaveCount(
      0,
    );
    await inTelugu(page);
    await page.reload();
    await expect(line("M-sand")).toContainText("ఇండెంట్ వేయాలి");
    await review(page, w, "", root);
    await shot("plan-te");
    await page.unrouteAll();
  },
  600000,
);
