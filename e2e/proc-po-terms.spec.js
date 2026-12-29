import { expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, link, db;
usePersonalServer(
  (d) => {
    db = d.db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
    link = m.kind === "vendor-order-link" ? m.link : link;
  },
);
everySize(
  "The terms of an order",
  async (page, w) => {
    page.setDefaultTimeout(25000);
    await page.clock.setFixedTime(clock);
    const root = page.locator(".termsPage").last(),
      main = page.locator(".procPage").first(),
      band = page.locator(".termsBand").first(),
      dialog = page.getByRole("dialog"),
      // The two phone sizes share one database: the first writes.
      first = w !== 390,
      button = (name, place = page) =>
        place.getByRole("button", { name, exact: true }),
      clause = (title) =>
        page.locator(".termsClause").filter({
          has: page.locator("b", { hasText: new RegExp("^" + title + "$") }),
        });
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .first()
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        await designD(page, ".termsPage");
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-241/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    const terms = async (reference, more = "") => {
      await page.goto(
        "/#/proc/orders/" + reference + "?project=LVR-A&tab=terms" + more,
      );
      await page.reload();
      await expect(page.locator("h1")).toContainText(reference);
      await expect(root).toBeVisible();
    };
    const expandAll = async (place = root) => {
      for (
        let n = await place.locator(".deskToggle[aria-expanded=false]").count();
        n > 0;
        n--
      )
        await place.locator(".deskToggle[aria-expanded=false]").first().click();
    };

    // Our own order: 14 standard clauses, and the vendor accepted them.
    await projectSession(page, "sunil.t", () => code);
    if (first) {
      await terms("PO-0412");
      await expect(band).toContainText("All terms standard");
      await expect(root).toContainText("Cement and binders");
      await expect(root).toContainText("14 clauses");
      await expect(root).toContainText("Terms accepted");
      await expect(root).toContainText("Srinivas Rao G");
      await expect(root).toContainText("17 Dec 2026, 6:42 pm");
      await expect(button("Add clause")).toHaveCount(0);
      await expandAll();
      await expect(root).toContainText("45 days from goods received");
      await expect(root).toContainText("0.5 %");
      await review("terms-standard");
      // The page of the order says the same in one line.
      await button("Order", main).click();
      await expect(page.locator(".termsLine")).toContainText("Terms accepted");
      await review("order-line", false);
      await button("Open the terms").click();
      await expect(band).toContainText("All terms standard");
    }

    // A draft with a clause of its own.
    await terms("PO-0415");
    if (first) {
      await expect(band).toContainText(
        "Terms deviation: 1 change needs Project Director (Mahesh R)",
      );
      await expect(root).toContainText("16 clauses + 1 own");
      await review("terms-deviation");
      await expandAll();
      await expect(clause("Mill test certificate")).toContainText("Own clause");
      // A mandatory clause has no way out.
      const rejected = clause("Rejection and replacement");
      await expect(rejected.getByRole("switch")).toBeDisabled();
      // One text is edited for this order, and the standard stays beside it.
      await button("Edit text", rejected).click();
      const standard = await dialog
        .getByLabel("Text for this order")
        .inputValue();
      await dialog
        .getByLabel("Text for this order")
        .fill(standard.replace("7 days", "3 days"));
      await dialog
        .getByLabel("Reason")
        .fill("The yard has no room for rejected bars");
      await review("edit-text", false);
      await button("Save", dialog).click();
      await expect(dialog).toHaveCount(0);
      await expect(band).toContainText("2 changes need Project Director");
      await expect(rejected).toContainText("Edited");
      const compare = page
        .locator(".termsItem")
        .filter({ hasText: "Rejection" });
      await expect(compare).toContainText("7 days");
      await expect(compare).toContainText("3 days");
      // An optional clause is switched off with a reason.
      const optional = page
        .locator(".termsClause")
        .filter({
          has: page.locator(".termsSwitch:enabled[aria-checked=true]"),
        })
        .filter({ hasText: "Standard" })
        .last();
      const optionalName = await optional.locator(".termsText b").innerText();
      await optional.getByRole("switch").click();
      await dialog.getByLabel("Reason").fill("Not needed for bars from stock");
      await review("switch-off", false);
      await button("Switch off", dialog).click();
      await expect(dialog).toHaveCount(0);
      await expect(clause(optionalName)).toContainText("Switched off");
      // Add from the library: by category and by words.
      await button("Add clause").click();
      await expect(dialog.locator(".termsPick li")).not.toHaveCount(0);
      await dialog.getByLabel("Category").selectOption("QUALITY");
      await expect(dialog.locator(".termsPick li").first()).toContainText(
        "Quality and testing",
      );
      await dialog.getByLabel("Search the library").fill("third-party");
      await dialog.getByLabel("Search the library").press("Enter");
      await expect(dialog.locator(".termsPick li").first()).toContainText(
        /third-party/i,
      );
      await review("add-clause", false);
      await button("Close", dialog).first().click();
      await button("Add own clause").click();
      await expect(dialog.getByLabel("Text")).toBeVisible();
      await review("own-clause", false);
      await button("Close", dialog).first().click();
      await button("Change the values").click();
      await expect(dialog.getByLabel("Late delivery, highest %")).toHaveValue(
        "5",
      );
      await review("values", false);
      await button("Close", dialog).first().click();
    }
    await expect(band).toContainText("2 changes need Project Director");
    await expandAll();
    await review("terms-changed");
    // The annexure is a page of the order's own paper.
    await button("Preview annexure").click();
    await expect(dialog.getByRole("img", { name: "Page 1" })).toContainText(
      "PURCHASE ORDER",
    );
    await expect(dialog).toContainText("Annexure page 1 of");
    await button("Close", dialog).first().click();
    await expect(dialog).toHaveCount(0);

    // The three languages.
    await inTelugu(page);
    await page.reload();
    await expect(band).toContainText("Mahesh R");
    await expect(root).toContainText(say("te", "Preview annexure"));
    await review("terms-te");
    await page.unrouteAll();

    // The Project Director reads the changes first.
    await projectSession(page, "mahesh.r", () => code);
    await terms("PO-0415");
    await expect(page.locator(".termsItem").first()).toContainText("Standard");
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(button("Add own clause")).toHaveCount(0);

    // The library.
    await projectSession(page, "rajesh.b", () => code);
    await page.goto("/#/proc/terms?project=all");
    await page.reload();
    await expect(page.locator("h1")).toHaveText("Terms and conditions library");
    await expect(root).toContainText(
      "review them with the company's legal adviser",
    );
    await expect(root).toContainText("Clauses · Payment");
    await review("library");
    await page.getByLabel("Search the library").fill("Rejection");
    await expect(page.locator(".termsTable tbody tr")).toHaveCount(1);
    await page.locator(".termsTable tbody button").first().click();
    await expect(dialog).toContainText("Mandatory");
    await review("library-clause", false);
    await button("Close", dialog).first().click();
    await button("Templates", root).click();
    const template = root.locator(".termsCard").filter({ hasText: "NH-44" });
    await template.locator(".deskToggle").click();
    await expect(template).toContainText("19");
    await review("library-templates");
    await button("Versions", root).click();
    await expect(root).toContainText("Version 3");
    if (first) {
      await button("New version").click();
      await button("Change a clause").click();
      await dialog
        .getByLabel("Clause")
        .selectOption({ label: "Q-06 · Rejection and replacement" });
      await button("Change", dialog).click();
      const words = dialog.getByLabel("Text", { exact: true });
      await words.fill((await words.inputValue()).replace("7 days", "5 days"));
      await review("version-clause", false);
      await button("Keep", dialog).click();
      await button("Change or add a template").click();
      await dialog.getByLabel("Template").selectOption({ label: "Steel" });
      await expect(dialog.getByRole("checkbox").first()).toBeVisible();
      await review("version-template", false);
      await button("Close", dialog).first().click();
      await page
        .getByLabel("Reason")
        .fill("Rejected goods stand in the way for too long");
      await review("version-new");
      await button("Send for approval").click();
      await expect(root).toContainText("Waiting for approval");
    } else
      await root
        .locator(".termsVersions button")
        .filter({ hasText: "Version 4" })
        .click();
    await expect(page.locator(".termsItem").first()).toContainText("5 days");
    await review("version-waits");

    // The request for quotation carries the same terms.
    await projectSession(page, "sunil.t", () => code);
    await page.goto("/#/proc/rfqs?project=LVR-A&id=RFQ-0032");
    await page.reload();
    await button("Terms", main).click();
    await expect(main).toContainText("16 clauses");
    await review("rfq-terms");
    await page.goto("/#/proc/comparisons?project=LVR-A&id=CS-0019");
    await page.reload();
    await expect(main).toContainText("Terms exceptions");
    await review("comparison-exceptions");

    // The vendor's own page. We send it, and only the vendor accepts.
    if (first) {
      db.exec(
        "UPDATE proc_vendor_links SET deleted_at='2026-12-18' WHERE accepted_at IS NOT NULL",
      );
      await terms("PO-0412");
      await expect(root).toContainText("Waiting for the vendor");
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      await button("Send to the vendor").click();
      await expect(root).toContainText("Sent to ******");
      await expandAll();
      await review("terms-sent");
    }
    await page.goto("about:blank");
    await page.context().clearCookies();
    await page.goto("/" + new URL(link, "http://vendor.test").hash);
    await page.reload();
    await expect(page.locator("h1")).toHaveText("PO-0412");
    await expect(root).toContainText("Godavari Cement Agencies");
    if (first) {
      await review("vendor");
      const accept = button("Accept the terms");
      await expect(accept).toBeDisabled();
      await expect(button("Acknowledge the order")).toHaveCount(0);
      await page.getByRole("checkbox").check();
      await page.getByLabel("Your name").fill("Srinivas Rao G");
      await accept.click();
      await expect(root).toContainText("Terms accepted");
      await button("Acknowledge the order").click();
    }
    await expect(root).toContainText("Order acknowledged");
    await button("हिंदी").click();
    await expect(root).toContainText(say("hi", "Terms accepted"));
    await review("vendor-hi");
  },
  600000,
);
