import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// BOQ billing on every size, on 18 Dec 2026 at 10:40: the items of Lakeview with what is
// done, billed and left, and the card of two of them.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  pictures = "audit-reports/fresh-ui/ERP-147/";
let code;
usePersonalServer(
  () => {},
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
const language = (page, l) =>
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
  "the items of Lakeview, and the card of one",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      item = (c) => root.locator(`[data-item="${c}"]`),
      filter = (k) => root.locator(`[data-word-filter="${k}"]`),
      card = page.locator("[data-card]");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/boq?project=LVR-A");
    await expect(item("C-3.03")).toHaveAttribute("data-word", "WITHIN");
    await expect(item("C-3.03")).toContainText("9,800.000 m³");
    await expect(item("C-3.03")).toContainText("5,612.400 m³");
    await expect(item("C-3.03")).toContainText("4,187.600 m³");
    await expect(item("E-2.01")).toContainText("Beyond the limit +30.00 %");
    await expect(item("E-1.03")).toContainText("Near the limit 84 %");
    await expect(root.locator('[data-boq-bill="LVR-A/RA-18"]')).toContainText("₹2,66,40,000.00");
    await expect(root.locator('[data-boq-bill="LVR-A/RA-18"]')).toContainText("₹25,96,200.00");
    await expect(root.locator('[data-boq-bill="LVR-A/RA-19"]')).toContainText("₹74,50,150.00");
    await review(page, w, "items");
    await filter("BEYOND").click();
    await expect(root.locator("[data-item]")).toHaveCount(1);
    await filter("ALL").click();
    await root.locator('[data-part="Lifts and E&M"]').click();
    await expect(root.locator("[data-item]")).toHaveCount(5);
    await root.locator('[data-part="All parts"]').click();
    await (w < 768 ? item("C-3.03") : item("C-3.03").getByRole("button")).click();
    await expect(card).toHaveAttribute("data-card", "C-3.03");
    await expect(card.locator('[data-step="Billed"]')).toContainText("5,413.150 m³");
    await expect(card.locator('[data-step="In the next bill"]')).toContainText("199.250 m³");
    await expect(card.locator('[data-in-bill="LVR-A/RA-18"]')).toContainText("398.500 m³");
    await noOverflow(page);
    await page.screenshot({ path: pictures + "card-" + w + ".png" });
    await page.getByRole("dialog").getByLabel("Close", { exact: true }).click();
    await expect(card).toHaveCount(0);
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(item("E-2.01")).toHaveAttribute("data-word", "BEYOND");
      await review(page, w, "items-" + l);
    }
    await language(page, "en");
  },
  400000,
);
test("who may not see it gets no page and no answer", async ({ page }) => {
  await projectSession(page, "kiran.j", () => code);
  expect((await page.request.get("/api/v1/bill/boq")).status()).toBe(403);
  const menu = (await (await page.request.get("/api/v1/ui/navigation")).json()).data;
  expect(JSON.stringify(menu.groups)).not.toContain("/bill/boq");
});
