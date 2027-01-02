import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { seedPtcSandbox } from "../seeds/demo/ptc-sandbox.js";
// The stage master on every size, on 18 Dec 2026 at 10:40: the schedule of NH-44, the tables
// of the tender on the contract NIT-PTC-T, a change of a line, and the templates.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  pictures = "audit-reports/fresh-ui/ERP-148/";
let code;
usePersonalServer(
  ({ db, config }) => seedPtcSandbox({ db, config }),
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
    ),
  button = (at, name) => at.getByRole("button", { name, exact: true });
everySize(
  "NH-44: 01 to 05 add to 100.00 %, and the templates",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      line = (c) => root.locator(`[data-line="${c}"]`),
      total = (c) => root.locator(`[data-total="${c}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/stages/master?project=NH44-B");
    await expect(line("01")).toContainText("28.00 %");
    await expect(line("02")).toContainText("22.00 %");
    await expect(line("03")).toContainText("35.00 %");
    await expect(line("04")).toContainText("10.00 %");
    await expect(line("05")).toContainText("5.00 %");
    await expect(total("")).toContainText("100.00 %");
    if (w < 768) {
      await review(page, w, "nh44");
      await line("01").click();
      await expect(line("01-P-P1")).toContainText("1.80 %");
      await expect(total("01")).toContainText("28.00 %");
    } else {
      await expect(line("01-P-P1")).toContainText("₹1,54,80,000.00");
      await button(root, "Close all").click();
      await expect(line("01-P-P1")).toHaveCount(0);
      await review(page, w, "nh44");
    }
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(line("05")).toBeVisible();
      if (w >= 768) await root.locator(".siteButtons .siteView").nth(1).click();
      await review(page, w, "nh44-" + l);
    }
    await language(page, "en");
    await page.reload();
    await expect(line("05")).toBeVisible();
    await button(root, "Tender templates").click();
    const t = (k) => root.locator(`[data-template="${k}"]`);
    await expect(t("NIT-PTC-CIVIL")).toContainText("81.30 %");
    await expect(t("NIT-PTC-EM")).toBeVisible();
    await button(t("BRIDGE-NH44"), "Preview").click();
    await expect(t("BRIDGE-NH44").locator('[data-line="03"]')).toContainText("₹30,10,00,000.00");
    await expect(t("BRIDGE-NH44")).toContainText("This part keeps its schedule");
    if (w >= 768) await button(t("BRIDGE-NH44"), "Close all").click();
    await review(page, w, "templates");
  },
  400000,
);
everySize(
  "NIT-PTC-T: the Hostel has four floors of 12.00 %, and a line that is switched off leaves a gap",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      line = (c) => root.locator(`[data-line="${c}"]`),
      total = (c) => root.locator(`[data-total="${c}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/stages/master?project=SBX-PTC");
    await expect(line("BB")).toContainText("81.00 %");
    await expect(total("")).toContainText("100.00 %");
    if (w < 768) {
      await line("BB").click();
      await line("BB-c").click();
      await expect(line("BB-c-3")).toContainText("48.00 %");
      await expect(total("BB-c")).toContainText("100.00 %");
      await line("BB-c-3").click();
      await expect(root.locator("[data-line]")).toHaveCount(4);
      for (const f of ["a", "b", "c", "d"]) await expect(line("BB-c-3-" + f)).toContainText("12.00 %");
      await review(page, w, "hostel");
      await expect(root).toContainText("The schedule is changed on a computer or a tablet.");
      await expect(button(root, "Change the schedule")).toHaveCount(0);
      return;
    }
    const open = (c) => line(c).locator("button[aria-expanded]").click(),
      hostel = async () => {
        await button(root, "Close all").click();
        for (const c of ["BB", "BB-c", "BB-c-3", "BB-c-4"]) await open(c);
      };
    await hostel();
    await expect(line("BB-c-3")).toContainText("48.00 %");
    for (const f of ["a", "b", "c", "d"]) await expect(line("BB-c-3-" + f)).toContainText("12.00 %");
    await expect(line("BB-c")).toContainText("₹13,01,98,944.48");
    await expect(total("BB-c")).toContainText("100.00 %");
    await review(page, w, "hostel");
    await button(root, "Change the schedule").click();
    await hostel();
    const off = line("BB-c-4-e").getByRole("switch"),
      send = button(root.locator(".stageDraft"), "Send for approval");
    await off.uncheck();
    await expect(total("BB-c")).toContainText("99.00 %, 1.00 % missing");
    await expect(root.locator('[data-gap="BB-c-4"]')).toContainText("29.00 %, 1.00 % missing");
    await expect(send).toBeDisabled();
    await review(page, w, "gap");
    await line("BB-c-4-f").locator("input.stagePct").fill("5");
    await expect(total("BB-c")).toContainText("100.00 %");
    await send.click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Reason", { exact: true }).fill("The client leaves out the false ceiling");
    await button(form, "Send for approval").click();
    await expect(form.getByRole("alert")).toContainText("Attach the client's letter");
    await form.locator("input[type=file]:not([capture])").setInputFiles({
      name: "letter.png",
      mimeType: "image/png",
      buffer: readFileSync("seeds/demo/service-after.png"),
    });
    await expect(form.locator(".sitePhotoPick")).toContainText("letter");
    await page.screenshot({ path: pictures + "form-" + w + ".png" });
    await button(form, "Send for approval").click();
    const waiting = root.locator('[data-state="SUBMITTED"]');
    await expect(waiting).toContainText("BSC-");
    // The page stays with its project: two parts, and none of NH-44.
    await expect(root.locator("[data-part]")).toHaveCount(2);
    await expect(waiting).toContainText("Venkat S");
    await expect(waiting.locator('[data-diff="BB-c-4-e"]')).toContainText("Line switched off");
    await expect(button(root, "Change the schedule")).toHaveCount(0);
    await button(root, "Close all").click();
    await review(page, w, "waiting");
  },
  400000,
);
test("who may not see it gets no page and no answer", async ({ page }) => {
  await projectSession(page, "kiran.j", () => code);
  for (const path of ["master", "templates"]) expect((await page.request.get("/api/v1/bill/stages/" + path)).status()).toBe(403);
  const menu = (await (await page.request.get("/api/v1/ui/navigation")).json()).data;
  expect(JSON.stringify(menu.groups)).not.toContain("/bill/stages/master");
});
