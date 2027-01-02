import { expect } from "@playwright/test";
import "../src/shared/words/bim.js";
import { say } from "../src/shared/words/say.js";
import { modelReading } from "../src/server/modules/bim/reading.js";
import { bigEnough, everySize, noCutText, noOverflow } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The report of a version: what the ERP read in the file, what the designer should send
// better, the parts, the elements, and the page while a file is read.
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, server;
usePersonalServer(
  (x) => {
    server = x;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize("Report of a BIM model", async (page, w) => {
  const phone = w < 700,
    dialog = page.getByRole("dialog"),
    part = (name) => page.locator(`[data-part="${name}"]`),
    version = (no) => page.locator(`[data-version="${no}"]`),
    tab = (name) => page.locator(".deskTabs").getByRole("button", { name, exact: true }).click(),
    open = async (title) => {
      await page.goto("about:blank");
      await page.goto("/#/bim/models?project=LVR-A");
      await page.locator(".bimList .workRow").filter({ hasText: title }).click();
      await expect(page.locator("h1")).toHaveText(/./);
      await expect(version(1)).toBeVisible();
    };
  async function review(name, full = true) {
    for (const large of [true, false]) {
      await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      await noCutText(page);
      await designD(page);
    }
    if (full) await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-463/" + name + "-" + w + ".png",
      ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
    });
  }
  await page.clock.setFixedTime(clock);
  await projectSession(page, "anitha.r", () => code);
  // The version with stated quantities.
  await open("structure and walls");
  await version(1).getByRole("button", { name: "Open the report" }).click();
  await expect(page.locator(".bimTop")).toHaveText("Released. 417 elements, all with quantities, no steel in this model");
  await expect(part("parts")).toContainText("No steel in this model. The steel comes from the bar bending schedule.");
  const columns = part("parts").locator('[data-category="IFCCOLUMN"]');
  await expect(columns.locator("summary")).toContainText("32.940 m³");
  await columns.locator("summary").click();
  await expect(columns.locator(".workRow")).toHaveCount(4);
  await expect(columns.locator(".workRow").first()).toContainText("8.235 m³");
  await expect(part("designer")).toContainText("These floors have names that we do not use: Foundation, Ground floor, 1st floor");
  await expect(part("designer")).toContainText("417 elements do not say their material");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await part("designer").getByRole("button", { name: "Copy all lines" }).click();
  await expect(part("designer").getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/Version 1\n1\. These floors/);
  await part("reading").locator(".deskToggle").click();
  // The bars of the parts stand inside their card.
  expect(await page.locator(".bimPart > summary").evaluateAll((list) => list.filter((e) => e.getBoundingClientRect().right > e.closest(".enggCard").getBoundingClientRect().right).length)).toBe(0);
  await review("report");
  // From a line of a part into the list of its elements.
  await columns.locator(".workRow").nth(1).click();
  await expect(part("elements").locator("[data-guid]")).toHaveCount(20);
  await expect(part("elements").locator(".bimSum")).toContainText("8.235 m³");
  await part("elements").getByLabel("Mark or name").fill("COL-001");
  await part("elements").getByRole("button", { name: "Search" }).click();
  await expect(part("elements").locator("[data-guid]")).toHaveCount(1);
  await expect(part("elements").locator("[data-guid]")).toContainText("300 × 450 mm");
  await review("elements");
  for (const format of ["Excel", "PDF"]) {
    const wait = page.waitForEvent("download");
    await part("elements").getByRole("button", { name: new RegExp(format) }).click();
    expect((await wait).suggestedFilename()).toMatch(format === "PDF" ? /\.pdf$/ : /\.xlsx$/);
  }
  // Without stated quantities the words say where a figure comes from.
  await open("no quantities");
  await tab("Report");
  await expect(page.locator(".bimTop")).toContainText("In check. 417 elements, 417 with a volume from the shape");
  await part("elements").getByLabel("Mark or name").fill("STB-3-PAR-005");
  await part("elements").getByRole("button", { name: "Search" }).click();
  await expect(part("elements").locator("[data-guid]")).toContainText("59.400 m³");
  await expect(part("elements").locator("[data-guid]")).toContainText("Worked out from the shape, check");
  await review("shape");
  // While a file is read the page says so and goes on.
  if (phone) await expect(page.getByRole("button", { name: /^Read the file/ })).toHaveCount(0);
  else {
    await tab("Versions");
    await version(1).getByRole("button", { name: "Read the file again" }).click();
    await expect(version(1)).toContainText("The model is being prepared. You can go on with other work.");
    await expect(version(1)).toContainText("Reading the file");
    await review("being-read");
    await modelReading(server).idle();
    await expect(version(1)).toContainText("In check", { timeout: 15000 });
    await expect(version(1)).not.toContainText("being prepared");
  }
  // The site reads the report of the released version only.
  await projectSession(page, "kiran.j", () => code);
  await open("structure and walls");
  await tab("Report");
  await expect(page.locator(".bimTop")).toContainText("417 elements");
  await expect(page.locator(".bimChoose")).toHaveCount(0);
  for (const language of ["te", "hi", "en"]) {
    const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language } });
    expect(res.ok()).toBeTruthy();
    if (language === "en") break;
    await open("structure and walls");
    await tab(say(language, "Report"));
    await expect(page.locator(".bimTop")).toContainText(say(language, "no steel in this model"));
    await review("report-" + language);
  }
  await projectSession(page, "admin.cls", () => code);
  await page.goto("/#/bim/settings");
  const sets = page.locator('[data-option="bim.keep_property_sets"]');
  await expect(page.locator('[data-option="bim.convert.memory_mb"]')).toContainText("2048 MB");
  await sets.getByRole("button", { name: /^Change/ }).click();
  await dialog.getByLabel("Names of the sets").fill("Sai data " + w + "\n\nSite marks");
  await dialog.getByLabel("Reason").fill("The designer's own sets");
  await review("settings-sets", false);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(sets).toContainText("Sai data " + w + ", Site marks");
}, 300000);
