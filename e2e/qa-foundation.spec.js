import { test, expect } from "@playwright/test";
import { optionGroups, qaOptions } from "../src/shared/qa.js";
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
  () => {},
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-101/";
async function review(page, w, name, { full = true, own = ".sitePage" } = {}) {
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, own);
  }
  if (full) await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true });
const menu = async (page) =>
  (await (await page.request.get("/api/v1/ui/navigation")).json()).data.groups;
everySize(
  "Quality options",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      detail = page.locator("[data-detail]"),
      level = (id) => detail.locator('[data-level="' + id + '"]'),
      row = (key) => root.locator('[data-option="' + key + '"]'),
      tab = (name) => root.locator(".deskTabs").getByRole("button", { name });
    await page.clock.setFixedTime(clock);
    const open = async (project) => {
      await page.goto("/#/qa/settings" + (project ? "?project=" + project : ""));
      await expect(page.locator("h1")).toHaveText("Quality options");
      await expect(root.locator("[data-option]")).toHaveCount(26);
    };
    const pick = async (key) => {
      await row(key).click();
      await expect(detail).toHaveAttribute("data-detail", key);
    };
    const leave = async () => {
      if (!phone) return;
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    };
    const save = async (reason, name = "Save") => {
      await dialog.getByLabel("Reason").fill(reason);
      await button(dialog, name).click();
      await expect(dialog.getByLabel("Reason")).toHaveCount(0);
    };
    // The Project Director sees both projects with the values of the first day.
    await projectSession(page, "mahesh.r", () => code);
    await open();
    for (const { key, label } of qaOptions)
      await expect(row(key)).toContainText(label);
    for (const title of Object.values(optionGroups))
      await expect(root).toContainText(title);
    await expect(row("qa.opt.consultant_witness")).toContainText("Off / On");
    await expect(row("qa.opt.rfi_notice_hours")).toContainText("4 hours");
    await expect(row("qa.opt.geo_check_m")).toContainText("300 m");
    await expect(root.locator("[data-always]")).toHaveCount(5);
    await expect(root.locator('[data-always="protocol"]')).toContainText(
      "approval steps",
    );
    await expect(root.locator("[data-hold] li")).toHaveCount(2);
    await review(page, w, "options");
    await pick("qa.opt.consultant_witness");
    await expect(level("LVR-A")).toContainText("Same as company");
    await expect(level("NH44-B")).toContainText("Own value");
    await review(page, w, "option", { full: !phone });
    await leave();
    // The hold of received material is changed on its own page of Stores.
    await root
      .locator("[data-hold]")
      .getByRole("button", { name: /^Change: / })
      .first()
      .click();
    await expect(page).toHaveURL(/#\/inv\/settings\/quality-hold/);

    // The Project Manager: the menu, then his own values.
    await projectSession(page, "ramesh.p", () => code);
    const groups = await menu(page),
      titles = groups.map((g) => g.title);
    // The register came with ERP-103, the QC portal with ERP-106.
    expect(groups.find((g) => g.title === "Quality").pages).toMatchObject([
      { path: "/qa/portal", name: "QC portal" },
      {
        path: "/qa/inspection-requests",
        name: "Requests for inspection (RFI)",
      },
      // ERP-105
      { path: "/qa/pour-cards", name: "Hold points and pour cards" },
      // ERP-107
      { path: "/qa/ncrs", name: "NCR register" },
      // ERP-108
      { path: "/qa/test-tracker", name: "Tests and cubes" },
      // ERP-109
      { path: "/qa/external-samples", name: "External lab samples" },
      // ERP-112
      { path: "/qa/approvals", name: "Quality approvals" },
      // ERP-110
      { path: "/qa/checklists", name: "Checklists and tests" },
      // ERP-109
      { path: "/qa/method-statements", name: "Method statements" },
      { path: "/qa/settings", name: "Quality options" },
      // ERP-111: each behind its own option.
      { path: "/qa/curing", name: "Curing" },
      { path: "/qa/lookahead", name: "Inspections of the coming days" },
      { path: "/qa/element-files", name: "Element quality files" },
      { path: "/qa/audits", name: "Quality audits" },
    ]);
    expect(titles.indexOf("More quality pages")).toBe(
      titles.indexOf("Quality") + 1,
    );
    expect(
      groups
        .find((g) => g.title === "More quality pages")
        .pages.map((p) => p.path),
    ).toContain("/quality");
    await open("LVR-A");
    await pick("qa.opt.rfi_min_photos");
    await expect(level("company").getByRole("button")).toHaveCount(0);
    await level("LVR-A").getByRole("button").click();
    await dialog.getByLabel("When decided").fill("4");
    // Without a reason nothing is saved.
    await button(dialog, "Save").click();
    await expect(dialog.getByLabel("Reason")).toBeFocused();
    await review(page, w, "change", { full: false });
    await save("Columns have four faces");
    await expect(level("LVR-A")).toContainText(
      "Own value · Ramesh P · 18 Dec 2026 · Columns have four faces",
    );
    await leave();
    // A list of days, and a table of its own.
    await pick("qa.cube_ages");
    await level("LVR-A").getByRole("button").click();
    await dialog.getByLabel("14", { exact: true }).check();
    await save("The client asks for 14 days");
    await expect(level("LVR-A")).toContainText("7, 14, 28");
    await leave();
    await pick("qa.opt.cube_sampling");
    await level("LVR-A").getByRole("button").click();
    await expect(dialog.locator(".optRow")).toHaveCount(4);
    await review(page, w, "samples", { full: false });
    await dialog.getByLabel("Spare cubes").fill("1");
    await save("One spare cube for each set");
    // The page reads itself again; on a phone its sheet comes back with the saved value.
    await expect(level("LVR-A")).toContainText("One spare cube for each set");
    await leave();
    await tab("Where it counts").click();
    await expect(
      root.locator('[data-scope="qa.opt.rfi_min_photos"]'),
    ).toContainText("Own value");
    await review(page, w, "scope");
    await tab("Changes").click();
    await expect(root.locator(".siteChanges")).toContainText(
      "One spare cube for each set",
    );
    await review(page, w, "changes");
    await tab("Options").click();
    for (const key of [
      "qa.opt.rfi_min_photos",
      "qa.cube_ages",
      "qa.opt.cube_sampling",
    ]) {
      await pick(key);
      await level("LVR-A").getByRole("button").click();
      await save("The same as every project", "Same as company");
      await expect(level("LVR-A")).toContainText("Same as company");
      await leave();
    }
    // The page in Telugu and Hindi.
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await page.goto("about:blank");
      await page.goto("/#/qa/settings?project=LVR-A");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(
        say(language, "Quality options"),
      );
      await expect(root.locator("[data-option]")).toHaveCount(26);
      if (language === "en") break;
      await review(page, w, "options-" + language);
      await pick("qa.opt.cube_sampling");
      await review(page, w, "option-" + language, { full: !phone });
      await level("LVR-A").getByRole("button").click();
      await review(page, w, "change-" + language, { full: false });
      await page.keyboard.press("Escape");
      await leave();
    }
    // My day of the Site Engineer and of the Quality Engineer.
    const content = page.locator(".content");
    for (const [login, project, texts, name] of [
      ["raju.b", "LVR-A", ["Inspections today", "RFI-0144", "Sunitha K"], "my-day-se"],
      ["rajesh.v", "NH44-B", ["Pours today", "PC-0047"], "my-day-qce"],
    ]) {
      await projectSession(page, login, () => code);
      await page.goto("/#/my-day?project=" + project);
      for (const text of texts) await expect(content).toContainText(text);
      await noOverflow(page);
      await bigEnough(page);
      await noCutText(page);
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: pictures + name + "-" + w + ".png",
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      });
    }
    // The request waits in the work of the Quality Engineer.
    await projectSession(page, "sunitha.k", () => code);
    await page.goto("/#/agentic?project=LVR-A");
    await expect(content).toContainText("RFI-0144");
    await noOverflow(page);
    // A Site Engineer has no such page, and the server refuses the change.
    await projectSession(page, "kiran.j", () => code);
    const refused = await page.request.put("/api/v1/qa/settings", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: {
        key: "qa.opt.rfi_from_desk",
        projectId: "LVR-A",
        value: false,
        reason: "Not allowed",
      },
    });
    expect(refused.status()).toBe(403);
    expect(
      (await menu(page)).flatMap((g) => g.pages.map((p) => p.path)),
    ).not.toContain("/qa/settings");
  },
  300000,
);

test("Quality routes call an RFI a Request for Inspection", async ({ page }) => {
  await projectSession(page, "ramesh.p", () => code);
  await page.goto("/#/qa/settings?project=LVR-A");
  await expect(page.locator("h1")).toHaveText("Quality options");
  await expect(page.locator("body")).not.toContainText(
    /request for information/i,
  );
  for (const g of await menu(page))
    for (const p of g.pages)
      if (/^\/(qa\/|quality)/.test(p.path))
        expect(p.name).not.toMatch(/information/i);
});
