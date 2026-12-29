import { test, expect } from "@playwright/test";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Subcontractor labour and compliance",
  async (page, w) => {
    const root = page.locator(".labourPage"),
      dialog = page.getByRole("dialog"),
      button = (name, place = root) =>
        place.getByRole("button", { name, exact: true }),
      band = root.locator(".noteBand");
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        console.log("WIDE", w, name, large, await page.evaluate(() => [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).slice(0, 6).map((e) => e.className + "|" + e.tagName + "|" + e.textContent.slice(0, 40) + "|" + e.getBoundingClientRect().right)));
        await noOverflow(page);
        await bigEnough(page);
        const still = await page.addStyleTag({
          content: ".notePage>.phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-075/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    const firm = async (name) => {
      const own = root.locator(".labourFirms").getByRole("button", { name });
      if (await own.count()) await own.click();
    };
    await projectSession(page, "ramesh.p", () => code);
    await page.goto("/#/ctr/sub-labour?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Labour compliance");
    await firm("Bhavani Constructions");
    await expect(band).toContainText("80 workers");
    await expect(root).toContainText("58 workers");
    await expect(root).toContainText("27.50 %");
    await expect(root).toContainText("Average 71");
    const chart = root.getByRole("slider", { name: "Workers a day" });
    await expect(root.locator(".labourDays [data-short]")).toHaveCount(1);
    await expect(root.locator(".labourDays [data-short]")).toHaveAttribute(
      "title",
      /17 Dec 2026.*58 of 80.*Shortfall/,
    );
    await expect(chart).toHaveAttribute("aria-valuetext", /17 Dec 2026/);
    await review("labour");
    // Another day: its own numbers, from the same diary.
    await chart.click({ position: { x: 8, y: 60 } });
    await expect(root).toContainText("76 workers");
    await chart.press("ArrowRight");
    await expect(root).toContainText("75 workers");
    await button("Check licence").first().click();
    await expect(dialog).toContainText("100 workers");
    await expect(dialog).toContainText("No day above the licence");
    await review("licence", false);
    await dialog.getByRole("button", { name: "Close" }).first().click();
    await button("Compliance").click();
    await expect(root).toContainText("Verified");
    await expect(root).toContainText("Anil M · 8 Dec 2026");
    await expect(root.locator(".labourItem")).toHaveCount(7);
    await review("compliance");
    await button("Payment check").click();
    await expect(band).toContainText("Clear");
    await review("payment");
    if (w <= 390) {
      await diary(page, w, { root, dialog, button, review, firm });
    }
    // Krishna Piling is held for its bank change.
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/ctr/sub-compliance?project=NH44-B");
    await firm("Krishna Piling");
    await button("Payment check").click();
    await expect(band).toContainText("Hold");
    await expect(root).toContainText("Bank change not checked");
    await review("hold");
    const denied = await page.request.get(
      "/api/v1/ctr/sub-labour?projectId=LVR-A",
    );
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("Bhavani");
  },
  300000,
);
// The Site Engineer writes the day down on the phone.
async function diary(page, w, { root, dialog, button, review, firm }) {
  await projectSession(page, "kiran.j", () => code);
  await page.goto("/#/ctr/sub-labour?project=LVR-A");
  await firm("Bhavani Constructions");
  await button("Site diary").click();
  const on = dialog.getByLabel("On site");
  await on.first().fill("28");
  await on.nth(1).fill(w === 360 ? "45" : "47");
  await expect(dialog).toContainText(w === 360 ? "73 workers" : "75 workers");
  await review("diary", false);
  await button("Save", dialog).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await firm("Bhavani Constructions");
  await expect(root).toContainText("58 workers");
}
