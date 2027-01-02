import { expect, test } from "@playwright/test";
import { sampleModel } from "../seeds/demo/bim.js";
import "../src/shared/words/bim.js";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
usePersonalServer(
  undefined,
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const main = "Staff Block, structure and walls (sample model)";
// A model of three parts: the sample with a long remark, which the format allows.
function largeFile() {
  const bytes = sampleModel("rev-b"),
    end = bytes.lastIndexOf("ENDSEC;"),
    remark = Buffer.alloc(9 * 1024 * 1024, "sample remark ");
  return {
    name: "guest-house.ifc",
    mimeType: "application/octet-stream",
    buffer: Buffer.concat([
      bytes.subarray(0, end),
      Buffer.from("/* "),
      remark,
      Buffer.from(" */\n"),
      bytes.subarray(end),
    ]),
  };
}
const tools = (page, w) => ({
  async review(name, full = true) {
    for (const large of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      await noCutText(page);
      await designD(page);
    }
    if (full) await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-462/" + name + "-" + w + ".png",
      ...(full && {
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      }),
    });
  },
  async list(project = "LVR-A") {
    await page.goto("about:blank");
    await page.goto("/#/bim/models?project=" + project);
    await expect(page.locator("h1")).toHaveText("BIM models");
    await expect(page.locator(".bimList .workRow").first()).toBeVisible();
  },
  row: (name) => page.locator(".bimList .workRow").filter({ hasText: name }),
  version: (no) => page.locator(`[data-version="${no}"]`),
  tab: (name) =>
    page.locator(".deskTabs").getByRole("button", { name, exact: true }).click(),
});
everySize("BIM models list, record and settings", async (page, w) => {
  const { review, list, row, version, tab } = tools(page, w),
    dialog = page.getByRole("dialog"),
    phone = w < 700;
  await page.clock.setFixedTime(clock);
  // The planning engineer sees the versions that are not released too.
  await projectSession(page, "anitha.r", () => code);
  await list();
  await expect(page.locator(".bimList .workRow")).toHaveCount(3);
  await expect(row(main)).toContainText("Staff Block");
  await expect(row(main)).toContainText("All disciplines together");
  await expect(row(main)).toContainText("In check");
  await expect(row(main)).toContainText("0.35 MB");
  await expect(row(main)).toContainText("Anitha R");
  await expect(row("services")).toContainText("6 KB");
  await expect(page.locator(".bimPage")).not.toContainText(/\bIFC\b(?!\))/);
  await expect(page.getByRole("button", { name: "Add a model" })).toHaveCount(
    phone ? 0 : 1,
  );
  if (phone)
    await expect(page.locator(".enggNote")).toHaveText(
      "Add models and versions on an office computer.",
    );
  await review("list");
  await row(main).click();
  await expect(page.locator("h1")).toHaveText("BIM model");
  await expect(version(2)).toContainText("In check");
  await expect(version(2)).toContainText("IFC4");
  await expect(version(1)).toContainText("Released");
  await expect(version(1)).toContainText("Ramesh P");
  await expect(page.locator(".bimBand")).toContainText("Version 1 is released");
  await review("record");
  await tab("Requirements");
  await expect(page.locator("[data-line]")).toHaveCount(11);
  await review("requirements");
  if (!phone) {
    // A line that the file cannot answer: a person looks and says so.
    const line = page.locator('[data-line="LEVELS"]');
    await line.getByRole("button").click();
    await dialog.getByLabel("Clause of the contract").fill("6.14");
    await dialog.getByLabel("Page", { exact: true }).fill("88");
    await dialog.getByLabel("Status").selectOption({ label: "Done" });
    await review("requirement-form", false);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(line).toContainText("6.14 · Page 88 · Anitha R");
    await expect(line.locator(".enggState")).toHaveText("Done");
  } else
    await expect(page.locator("[data-line]").getByRole("button")).toHaveCount(0);
  await tab("Linked");
  await expect(page.locator(".bimOther")).toHaveCount(2);
  await review("linked");
  await tab("History");
  await expect(page.locator(".bimEvent").first()).toContainText("Version 2");
  await review("history");
  // A site engineer sees the released version, and no other one.
  await projectSession(page, "kiran.j", () => code);
  await list();
  await expect(row(main)).toContainText("Released");
  await expect(page.locator(".bimList .workRow")).toHaveCount(1);
  await row(main).click();
  await expect(version(1)).toBeVisible();
  await expect(version(2)).toHaveCount(0);
  await expect(page.locator(".bimRail .protocol")).toHaveCount(0);
  await review("record-site");
  for (const language of ["te", "hi", "en"]) {
    const res = await page.request.put("/api/v1/iam/me/language", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { language },
    });
    expect(res.ok()).toBeTruthy();
    if (language === "en") break;
    await page.goto("about:blank");
    await page.goto("/#/bim/models?project=LVR-A");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("h1")).toHaveText(say(language, "BIM models"));
    await expect(row(main)).toContainText(say(language, "Released"));
    await review("list-" + language);
    await row(main).click();
    await expect(version(1)).toContainText(say(language, "Released"));
    await review("record-" + language);
    await tab(say(language, "Requirements"));
    await expect(page.locator("[data-line]")).toHaveCount(11);
    await review("requirements-" + language);
  }
  // The IT Administrator chooses the projects that use BIM.
  await projectSession(page, "admin.cls", () => code);
  await page.goto("/#/bim/settings");
  // Three of the register and four of the reading of the files (ERP-463).
  await expect(page.locator("[data-option]")).toHaveCount(7);
  await expect(
    page.locator('[data-option="bim.enabled_projects"]'),
  ).toContainText("Lakeview Residency");
  await expect(page.locator('[data-option="bim.max_file_mb"]')).toContainText(
    "500 MB",
  );
  await review("settings");
  await page
    .locator('[data-option="bim.enabled_projects"]')
    .getByRole("button", { name: /^Change/ })
    .click();
  await dialog.getByLabel("NH-44 Bridge Package").setChecked(w !== 390);
  await dialog.getByLabel("Reason").fill("The bridge gets a model too");
  await review("settings-projects", false);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.locator('[data-option="bim.enabled_projects"]'),
  ).toContainText(
    w === 390 ? "Lakeview Residency" : "Lakeview Residency, NH-44 Bridge Package",
  );
}, 300000);
// The broken connection is on purpose, so the browser's own line about it is no
// fault here. Everything else that everySize looks for is asked again.
test("BIM model: add, break, go on, send and release", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/ERR_CONNECTION_RESET/.test(m.text()))
      errors.push(m.text());
  });
  const width = page.viewportSize().width;
  for (const w of width === 390 ? [360, 390] : [width]) {
    await page.setViewportSize({
      width: w,
      height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[w],
    });
    await addAndRelease(page, w);
  }
  expect(errors).toEqual([]);
});
async function addAndRelease(page, w) {
  const { review, list, row, version } = tools(page, w),
    phone = w < 700,
    approval = page.locator(".bimRail .protocol"),
    upload = page.locator(".bimUpload");
  await page.clock.setFixedTime(clock);
  await projectSession(page, "anitha.r", () => code);
  await list();
  if (phone) {
    // A phone adds nothing. The version in check is sent from the office.
    await page.goto("/#/bim/models/new?project=LVR-A");
    await expect(page.locator(".bimPage")).toContainText(
      "Add models and versions on an office computer.",
    );
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await list();
    await row(main).click();
    await expect(page.getByRole("button", { name: "Send for release" })).toHaveCount(0);
    const { rows } = (
        await (await page.request.get("/api/v1/bim/models?projectId=LVR-A")).json()
      ).data,
      { versions } = (
        await (
          await page.request.get(
            "/api/v1/bim/models/" + rows.find((r) => r.title === main).id,
          )
        ).json()
      ).data,
      second = versions.find((v) => v.no === 2);
    // Both phone sizes read the same database: the first one sends.
    if (w === 360) {
      const sent = await page.request.post(
        `/api/v1/bim/versions/${second.id}/submit`,
        { headers: { "Idempotency-Key": crypto.randomUUID() }, data: {} },
      );
      expect(sent.ok()).toBeTruthy();
    }
    await projectSession(page, "ramesh.p", () => code);
    await list();
    await expect(row(main)).toContainText("Waiting for release");
    await row(main).click();
    await expect(approval.first()).toBeVisible();
    await review("release");
    if (w === 360) return;
    await page.getByRole("button", { name: "Release", exact: true }).click();
    await expect(version(2)).toContainText("The site works with this version");
    await expect(version(1)).toContainText("Replaced");
    await review("released");
    return;
  }
  const file = largeFile(),
    parts = [];
  // The connection breaks at the second part.
  let broken = true;
  await page.route("**/bim/uploads/*/parts/*", (route) => {
    const no = Number(route.request().url().split("/").at(-1));
    if (broken && no === 2) return route.abort("connectionreset");
    parts.push(no);
    return route.continue();
  });
  await page.getByRole("button", { name: "Add a model" }).click();
  await expect(page.locator("h1")).toHaveText("Add a model");
  await page.getByLabel("Model name").fill("Guest House, structure (sample model)");
  await page.getByLabel("Building or area").fill("Guest House");
  await page.getByLabel("Discipline").selectOption({ label: "Structure" });
  await page.getByLabel("Model file (.ifc)").setInputFiles(file);
  await page.getByLabel("What is new in this version").fill("First issue");
  await review("add");
  await page.getByRole("button", { name: "Add and upload" }).click();
  await expect(page.locator("h1")).toHaveText("BIM model");
  await expect(upload).toHaveAttribute("data-step", "STOPPED", { timeout: 60000 });
  await expect(upload).toContainText("The connection broke");
  expect(parts).toEqual([1]);
  const percent = Number(await upload.locator("progress").getAttribute("value"));
  expect(percent).toBeGreaterThan(40);
  expect(percent).toBeLessThan(50);
  await review("upload-stopped");
  // The page is opened again later: the server knows the part that arrived.
  await page.reload();
  await expect(upload).toHaveAttribute("data-step", "BROKEN");
  await expect(upload.locator("progress")).toHaveAttribute("value", String(percent));
  await expect(upload).toContainText("The parts that arrived are not sent twice.");
  await review("upload-later");
  broken = false;
  // It goes on while the person reads the list.
  let release;
  const held = new Promise((r) => (release = r));
  await page.route("**/bim/uploads/*/parts/3", async (route) => {
    await held;
    await route.fallback();
  });
  await upload.locator("input[type=file]").setInputFiles(file);
  await expect(upload).toHaveAttribute("data-step", "SEND", { timeout: 60000 });
  await page.getByRole("button", { name: "BIM models", exact: true }).first().click();
  await expect(row("Guest House")).toContainText(/Uploading \d+ %/);
  await review("list-uploading");
  release();
  await expect(row("Guest House")).not.toContainText("Uploading", { timeout: 60000 });
  expect(parts).toEqual([1, 2, 3]);
  await row("Guest House").click();
  await expect(version(1)).toContainText("guest-house.ifc");
  await expect(version(1)).toContainText("In check");
  await expect(upload).toHaveCount(0);
  // The planning engineer sends it, the Project Manager releases it.
  await page.getByRole("button", { name: "Send for release" }).click();
  await expect(approval.first()).toBeVisible();
  await expect(version(1)).toContainText("Waiting for release");
  await projectSession(page, "ramesh.p", () => code);
  await list();
  await expect(row("Guest House")).toContainText("Waiting for release");
  await row("Guest House").click();
  await review("release");
  await page.getByRole("button", { name: "Release", exact: true }).click();
  await expect(version(1)).toContainText("The site works with this version");
  await expect(page.locator(".bimBand")).toContainText("Version 1 is released");
  await review("released");
}
