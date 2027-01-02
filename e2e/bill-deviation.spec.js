import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Deviations, extra items and the client's instructions on every size, on 18 Dec 2026 at
// 10:40: DS-03 past its limit, EI-04 that waits for Spectrum, and an instruction of today.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  pictures = "audit-reports/fresh-ui/ERP-137/",
  words = "Ask the client for it in writing; the site order book entry counts";
let code, data;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
async function review(page, w, name, root = ".sitePage") {
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, root);
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  bar = (page, w) => (w < 768 ? page.locator(".phoneAction") : page.locator(".sitePage")),
  row = (reference) => data.prepare("SELECT * FROM bill_extra_items WHERE reference=? AND deleted_at IS NULL").get(reference),
  photo = { name: "page-47.png", mimeType: "image/png", buffer: readFileSync("seeds/demo/service-after.png") },
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ language: l }),
        }),
      l,
    );
everySize(
  "the items against the limit and DS-03",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      item = (c) => root.locator(`[data-limit-item="${c}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/deviations?project=LVR-A");
    await expect(item("E-2.01")).toHaveAttribute("data-word", "BEYOND");
    await expect(item("E-2.01")).toContainText("+30.00 % (Limit 25 %)");
    await expect(item("E-2.01")).toContainText("DS-03 sent 10 Dec");
    await expect(item("E-1.03")).toHaveAttribute("data-word", "NEAR");
    await expect(item("E-1.03")).toContainText("84 % of the limit");
    await expect(item("E-1.03")).toContainText("Alert at 80 %");
    await expect(item("C-3.03")).toHaveAttribute("data-word", "WITHIN");
    await expect(root.locator('[data-statement="DS-03"]')).toContainText("Pending with the client");
    await review(page, w, "deviations");
    await button(root, "Near the limit or beyond").click();
    await expect(root.locator("[data-limit-item]")).toHaveCount(2);
    // The one quantity that is typed.
    await button(item("E-1.03"), "Change what is to come").click();
    const form = page.getByRole("dialog");
    await expect(form.getByLabel("Quantity still to come (m)")).toHaveValue("10895");
    await page.screenshot({ path: pictures + "to-come-" + w + ".png" });
    await form.getByText("Close", { exact: true }).click();
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(item("E-2.01")).toHaveAttribute("data-word", "BEYOND");
      await review(page, w, "deviations-" + l);
    }
    await language(page, "en");
  },
  400000,
);
everySize(
  "EI-04 waits for the client and stands beside the subcontractor",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      ei = root.locator('[data-extra="EI-04"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/extra-items?project=LVR-A");
    await expect(ei).toContainText("Pending with Spectrum Consultants");
    await expect(ei).toContainText("₹3,84,000.00");
    await expect(ei).toContainText("1,600.000 m × ₹240.00");
    await expect(ei).toContainText("CLI-0009");
    await expect(ei).toContainText("WO-0006");
    await expect(ei).toContainText("₹150.00 / m");
    await review(page, w, "extra-items");
    await (w < 768 ? ei : button(ei, "EI-04")).click();
    await expect(root.locator('section[data-extra="EI-04"]')).toHaveAttribute("data-state", "WITH_CLIENT");
    await expect(root.locator('section[data-extra="EI-04"]')).toContainText("RA-EI-04");
    await expect(root.locator('[data-beside="WO-0006"]')).toContainText("₹150.00 / m");
    await review(page, w, "extra-item");
    await button(root, "Record the answer").click();
    const form = page.getByRole("dialog");
    await expect(form.getByLabel("Approved rate (₹ / m)")).toHaveValue("240");
    await button(form, "Send for approval").click();
    await expect(form.getByRole("alert")).toContainText("Attach the client's document");
    await page.screenshot({ path: pictures + "answer-" + w + ".png" });
    await form.getByText("Close", { exact: true }).click();
    // The next bill names it as held.
    await page.goto("/#/bill/client-bill-new?project=LVR-A");
    await expect(root.locator('[data-left="EI-04"]')).toContainText("Held: extra item not approved");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#/bill/extra-items?project=LVR-A");
      await page.reload();
      await expect(ei).toContainText("WO-0006");
      await review(page, w, "extra-items-" + l);
    }
    await language(page, "en");
    // NH-44: two culverts, with the Authority's Engineer since 28 Nov.
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/bill/extra-items?project=NH44-B&id=" + row("COS-02").id);
    const cos = root.locator('section[data-extra="COS-02"]');
    await expect(cos).toContainText("₹62,40,000.00");
    await expect(cos).toContainText("28 Nov 2026");
    await button(root, "Record the answer").click();
    await expect(form.locator(".varStage")).toHaveCount(1);
    await button(form, "Add a stage").click();
    await expect(form.locator(".varStage")).toHaveCount(2);
    await noOverflow(page);
    await page.screenshot({ path: pictures + "order-" + w + ".png" });
  },
  500000,
);
everySize(
  "the instructions, and one that is recorded at the site",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      asked = "Provide a drip groove under the balcony slab " + w;
    await page.clock.setFixedTime(clock);
    await projectSession(page, "kiran.j", () => code);
    await page.goto("/#/bill/instructions?project=LVR-A");
    await expect(root.locator('[data-instruction="CLI-0009"]')).toContainText("Page 46");
    await expect(root.locator('[data-instruction="CLI-0009"]')).toContainText("EI-04");
    await review(page, w, "instructions");
    await button(bar(page, w), "Record instruction").click();
    const form = page.getByRole("dialog");
    await form.getByLabel("How did the client say it?").selectOption("PHONE");
    await expect(form.locator("[data-spoken]")).toHaveText(words);
    await form.getByLabel("How did the client say it?").selectOption("SITE_ORDER_BOOK");
    await form.getByLabel("Page or number of the document").fill("Page 47");
    await form.getByLabel("Given by").fill("Arvind S");
    await form.getByLabel("Firm").fill("Spectrum Consultants");
    await form.getByLabel("What the client asks").fill(asked);
    // Without the photo of the page it is refused, in words.
    await button(form, "Save").click();
    await expect(form.getByRole("alert")).toHaveText(words);
    await noOverflow(page);
    await page.screenshot({ path: pictures + "record-" + w + ".png" });
    await form.locator("input[type=file]:not([capture])").setInputFiles(photo);
    await expect(form.locator(".sitePhotoPick")).toContainText("page-47");
    await button(form, "Save").click();
    await expect(root.locator("[data-instruction]").filter({ hasText: asked })).toContainText("To decide");
    // The surveyor decides what it leads to.
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/instructions?project=LVR-A&id=" + data.prepare("SELECT id FROM bill_client_instructions WHERE description=?").get(asked).id);
    await button(root, "What it leads to").click();
    await form.getByLabel("What it leads to").selectOption("EXTRA");
    await button(form, "Save").click();
    await expect(button(root, "Make the item")).toBeVisible();
    await review(page, w, "instruction");
    await button(root, "Make the item").click();
    await expect(form.getByLabel("Description")).toHaveValue(asked);
    await form.getByLabel("Rate analysis").selectOption({ index: 1 });
    await expect(form.locator("[data-rate]")).toBeVisible();
    await page.screenshot({ path: pictures + "new-item-" + w + ".png" });
  },
  400000,
);
test("who may not see it gets no page and no answer", async ({ page }) => {
  await projectSession(page, "naresh.p", () => code);
  for (const path of ["instructions", "extra-items", "deviation-statements"]) expect((await page.request.get("/api/v1/bill/" + path)).status()).toBe(403);
  const menu = (await (await page.request.get("/api/v1/ui/navigation")).json()).data;
  expect(JSON.stringify(menu.groups)).not.toContain("/bill/deviations");
  // The site sees the instructions and not the money.
  await projectSession(page, "kiran.j", () => code);
  expect((await page.request.get("/api/v1/bill/extra-items")).status()).toBe(403);
});
