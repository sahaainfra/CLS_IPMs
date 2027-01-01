import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { epcContract } from "../tests/helpers/epcContract.js";
// The billing type of the parts on every size, on 18 Dec 2026 at 10:40: Harish N sees both
// contracts and the change BTC-0001, and asks for another type in a contract of two parts
// that only the tests have.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  pictures = "audit-reports/fresh-ui/ERP-146/";
let code;
usePersonalServer(
  ({ db, config, clock }) => epcContract({ db, config, clock }),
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
  "the type of every part, the change BTC-0001 and the types",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      lake = root.locator('[data-contract="LVR-A"]'),
      bridge = root.locator('[data-contract="NH44-B"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/types");
    await expect(lake).toHaveAttribute("data-word", "BOQ");
    await expect(lake.locator('[data-type="BOQ"]')).toHaveCount(3);
    await expect(lake.locator('[data-part="Civil and structure"]')).toContainText("BOQ item rate");
    await expect(lake.locator('[data-part="Civil and structure"]')).toContainText("₹1,18,40,00,000.00");
    await expect(lake.locator('[data-change="BTC-0001"]')).toHaveAttribute("data-state", "APPROVED");
    await expect(bridge).toHaveAttribute("data-word", "Stage payment");
    await expect(bridge.locator('[data-part="Bridge works"]')).toContainText("Stage payment");
    await review(page, w, "types");
    await button(lake.locator('[data-change="BTC-0001"]'), "BTC-0001").click();
    await expect(lake.locator('[data-change="BTC-0001"]')).toContainText("Stage payment → BOQ item rate");
    await expect(lake.locator('[data-change="BTC-0001"]')).toContainText("Milestone → BOQ item rate");
    await review(page, w, "change");
    await button(root, "Types registered").click();
    await expect(root.locator("[data-types]")).toHaveAttribute("data-types", "3");
    await expect(root.locator("[data-types]")).toContainText("docs/erp/BILLING_TYPES.md");
    await review(page, w, "registered");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#/bill/types");
      await page.reload();
      await expect(lake.locator('[data-type="BOQ"]')).toHaveCount(3);
      await review(page, w, "types-" + l);
    }
    await language(page, "en");
    // The same card stands on the page of the billing terms.
    await page.goto("/#/bill/terms?project=LVR-A");
    await page.reload();
    const card = page.locator('[data-card="TYPE"]');
    await expect(card).toHaveAttribute("data-word", "BOQ");
    await expect(card.locator('[data-type="BOQ"]')).toHaveCount(3);
    await review(page, w, "terms", ".billPage");
  },
  400000,
);
everySize(
  "a change of the type waits for the Project Manager and the Project Director",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      mine = root.locator('[data-contract="TST-EPC"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/types?project=TST-EPC");
    await expect(mine.locator("[data-part]")).toHaveCount(2);
    if (w < 768) {
      await expect(mine).toContainText("The type is changed on a computer or a tablet.");
      await expect(button(mine, "Change type")).toHaveCount(0);
      return;
    }
    await button(mine, "Change type").click();
    const form = page.getByRole("dialog");
    await form.getByLabel("E&M works").selectOption("BOQ");
    await form.getByLabel("Reason", { exact: true }).fill("The client pays the services by their items");
    await button(form, "Send for approval").click();
    await expect(form.getByRole("alert")).toContainText("Attach the client's agreement");
    await form.locator("input[type=file]:not([capture])").setInputFiles({
      name: "agreement.png",
      mimeType: "image/png",
      buffer: readFileSync("seeds/demo/service-after.png"),
    });
    await expect(form.locator(".sitePhotoPick")).toContainText("agreement");
    await page.screenshot({ path: pictures + "form-" + w + ".png" });
    await button(form, "Send for approval").click();
    await expect(mine.locator('[data-state="SUBMITTED"]')).toContainText("BTC-");
    await expect(mine.locator('[data-state="SUBMITTED"]')).toContainText("Venkat S");
    await expect(button(mine, "Change type")).toHaveCount(0);
    await review(page, w, "waiting");
  },
  300000,
);
test("who may not see it gets no page and no answer", async ({ page }) => {
  await projectSession(page, "kiran.j", () => code);
  expect((await page.request.get("/api/v1/bill/types")).status()).toBe(403);
  const menu = (await (await page.request.get("/api/v1/ui/navigation")).json()).data;
  expect(JSON.stringify(menu.groups)).not.toContain("/bill/types");
});
