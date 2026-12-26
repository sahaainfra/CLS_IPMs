import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// The approved steel of the two sites can be asked for again.
usePersonalServer(({ db }) =>
  db.exec(
    "UPDATE proc_indent_lines SET rfq_line_id=NULL WHERE indent_id IN (SELECT id FROM proc_indents WHERE reference IN ('MR-0203','MR-0210'))",
  ),
);
const root = ".procPage";
everySize(
  "Requests for quotation",
  async (page, w) => {
    const m = page.locator(root),
      list = m.locator(".treeRow"),
      phone = w < 768;
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    const press = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const quote = async (rate, freight) => {
      await press("Enter a quote");
      const sheet = page.getByRole("dialog");
      await sheet.getByLabel("Rate / MT").fill(rate);
      await sheet.getByLabel("Freight / MT").fill(freight);
      await sheet.getByLabel("Credit days").fill("45");
      await sheet.getByLabel("Delivery days").fill("10");
      return sheet;
    };
    await projectSession(page, "rajesh.b");
    await page.goto("/#/proc/vendors-by-category?project=all");
    const tree = m.locator(".procTree");
    await expect(tree).toContainText("Cement");
    await review(page, w, "", root);
    await shot("vendors");
    await tree.getByRole("button", { name: /^Steel/ }).click();
    await expect(m).toContainText("Rayalaseema Steel Stockists");
    await expect(m).toContainText("Approved");
    await m.getByRole("button", { name: "Add a vendor" }).click();
    await expect(m.locator("select[name=vendor]")).toContainText(
      "Krishna Piling · On hold",
    );
    await review(page, w, "", root);
    await shot("vendors-steel");
    await page.goto("/#/proc/rfqs?project=all");
    const named = (reference) => list.filter({ hasText: reference });
    await expect(named("RFQ-0031")).toContainText("Closed");
    await review(page, w, "", root);
    await shot("rfqs");
    await named("RFQ-0031").getByRole("button").click();
    const row = (vendor) =>
      m
        .locator(phone ? ".procCards li" : ".procQuotes tbody tr")
        .filter({ hasText: vendor });
    await expect(row("Godavari")).toContainText("Lowest");
    await expect(row("Krishna Cement")).toContainText("Shorter credit");
    await review(page, w, "", root);
    await shot("rfq-cement");
    // The two phone sizes share one database, so the first makes the request.
    if (w !== 390) {
      // The buyer asks for the steel with two vendors, so the reason is asked.
      await projectSession(page, "anand.k");
      await page.goto("/#/proc/rfqs?project=NH44-B&q=new");
      await page.reload();
      const line = m.locator(".procPick label");
      await line.filter({ hasText: "MR-0210" }).locator("input").check();
      await line.filter({ hasText: "Deccan" }).locator("input").check();
      await line.filter({ hasText: "Rayalaseema" }).locator("input").check();
      await m.getByLabel("Due date").fill("2027-12-20");
      const reason = m.getByLabel("Why fewer than three vendors");
      await reason.fill("Only two approved steel vendors");
      await review(page, w, "", root);
      await shot("rfq-new");
      await press("Save");
      await press("Send");
      await m.getByRole("button", { name: "Vendors", exact: true }).click();
      const file = page.waitForEvent("download");
      await m.getByRole("button", { name: /Request PDF Deccan/ }).click();
      const paper = page.getByRole("dialog", { name: "Print" });
      await paper.getByRole("button", { name: "Download" }).click();
      expect((await file).suggestedFilename()).toMatch(/Deccan/);
      await paper.getByRole("button", { name: "Close" }).click();
      await review(page, w, "", root);
      await shot("rfq-vendors");
      const sheet = await quote("61900", "1350");
      await expect(sheet).toContainText("₹63,250.00");
      await sheet
        .getByLabel("Vendor")
        .selectOption({ label: "Deccan TMT Traders" });
      await shot("rfq-quote");
      await sheet.getByRole("button", { name: "Save" }).click();
      await expect(row("Deccan")).toContainText("Lowest");
      await (
        await quote("62400", "")
      )
        .getByRole("button", { name: "Save" })
        .click();
      await expect(row("Rayalaseema")).toContainText("Lowest");
      await expect(row("Deccan")).not.toContainText("Lowest");
      await press("Close request");
      await expect(
        page.getByRole("button", { name: "Enter a quote" }),
      ).toHaveCount(0);
      await expect(row("Deccan").getByRole("button")).toHaveCount(0);
      await m.getByRole("button", { name: "Files", exact: true }).click();
      await review(page, w, "", root);
    }
    // The person who sees the quotations but does not enter them.
    await projectSession(page, "ramesh.p");
    await page.goto("/#/proc/rfqs?project=LVR-A&id=RFQ-0032");
    await inTelugu(page);
    await page.reload();
    await expect(row("Deccan")).toContainText(say("te", "Lowest"));
    await review(page, w, "", root);
    await shot("rfq-te");
    await page.unrouteAll();
  },
  600000,
);
