import { test, expect } from "@playwright/test";
import { alwaysOn, hseOptions, optionGroups } from "../src/shared/hse.js";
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
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  () => {},
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-115/";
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
const put = (page, data) =>
  page.request.put("/api/v1/hse/settings", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data,
  });
everySize(
  "Safety options",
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
      await page.goto("/#/hse/settings" + (project ? "?project=" + project : ""));
      await expect(page.locator("h1")).toHaveText("Safety options");
      await expect(root.locator("[data-option]")).toHaveCount(30);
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
    // The Project Director sees the thirty options and the rules that are always on.
    await projectSession(page, "mahesh.r", () => code);
    await open();
    for (const { key, label } of hseOptions)
      await expect(row(key)).toContainText(label);
    for (const title of Object.values(optionGroups))
      await expect(root).toContainText(title);
    await expect(row("hse.opt.high_risk_types")).toContainText(
      "WAH, HOT, EXC, CSE, ELE, LFT",
    );
    await expect(row("hse.opt.weather_stop")).toContainText("40 km/h");
    await expect(root.locator("[data-always]")).toHaveCount(alwaysOn.length);
    await expect(root.locator('[data-always="permit"]')).toContainText(
      "before its permit is approved and active",
    );
    await expect(root.locator('[data-always="wage"]')).toContainText(
      "never taken from the wage",
    );
    await review(page, w, "options");
    await pick("hse.opt.penalties");
    await expect(level("company")).toContainText("Mahesh R");
    await expect(level("LVR-A")).toContainText("Same as company");
    await review(page, w, "option", { full: !phone });
    await leave();

    // The Project Manager: the menu, then the own values.
    await projectSession(page, "ramesh.p", () => code);
    const groups = await menu(page),
      titles = groups.map((g) => g.title);
    // The other pages of Safety come with their own prompts.
    expect(groups.find((g) => g.title === "Safety").pages).toContainEqual(
      expect.objectContaining({ path: "/hse/settings", name: "Safety options" }),
    );
    expect(titles.indexOf("More safety pages")).toBe(
      titles.indexOf("Safety") + 1,
    );
    expect(
      groups
        .find((g) => g.title === "More safety pages")
        .pages.map((p) => [p.path, p.name]),
    ).toEqual([["/safety", "Safety KPIs"]]);
    await open("LVR-A");
    await pick("hse.opt.permit_photos");
    await expect(level("company").getByRole("button")).toHaveCount(0);
    await level("LVR-A").getByRole("button").click();
    await expect(dialog).toContainText("The Project Manager decides this");
    await dialog.getByLabel("To close").fill("3");
    // Without a reason nothing is saved.
    await button(dialog, "Save").click();
    await expect(dialog.getByLabel("Reason")).toBeFocused();
    await review(page, w, "change", { full: false });
    await save("Three sides of the slab");
    await expect(level("LVR-A")).toContainText(
      "Own value · Ramesh P · 18 Dec 2026 · Three sides of the slab",
    );
    await leave();
    // The types of high risk are picked by their names.
    await pick("hse.opt.high_risk_types");
    await level("LVR-A").getByRole("button").click();
    await expect(dialog.getByLabel("ELE · Electrical isolation")).toBeChecked();
    await dialog.getByLabel("ELE · Electrical isolation").uncheck();
    await review(page, w, "types", { full: false });
    await save("Electrical work is by the client");
    await expect(level("LVR-A")).toContainText("WAH, HOT, EXC, CSE, LFT");
    await leave();
    await tab("Changes").click();
    await expect(root.locator(".siteChanges")).toContainText(
      "Three sides of the slab",
    );
    await review(page, w, "changes");
    await tab("Options").click();
    for (const key of ["hse.opt.permit_photos", "hse.opt.high_risk_types"]) {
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
      await page.goto("/#/hse/settings?project=LVR-A");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Safety options"));
      await expect(root.locator("[data-option]")).toHaveCount(30);
      if (language === "en") break;
      await review(page, w, "options-" + language);
      await pick("hse.opt.high_risk_types");
      await level("LVR-A").getByRole("button").click();
      await review(page, w, "types-" + language, { full: false });
      await page.keyboard.press("Escape");
      await leave();
    }
    // My day of the Construction Manager and of the Site Engineer of NH-44.
    const content = page.locator(".content");
    for (const [login, project, texts, name] of [
      ["ramya.d", "LVR-A", ["Permits today", "PTW-0311", "PTW-0312", "TBT-0418", "SCF-L-04"], "my-day-cm"],
      ["gopal.k", "NH44-B", ["Permits today", "PTW-0208", "PTW-0205", "TBT-0236"], "my-day-se"],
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
    // The work that waits for its permit, in the work of the Site Engineer.
    await page.goto("/#/agentic?project=NH44-B");
    await expect(content).toContainText("WI-0207");
    await expect(content).toContainText("PTW-0210");
    await noOverflow(page);
    // A Site Engineer has no such page, and the server refuses the change.
    const refused = await put(page, {
      key: "hse.opt.penalties",
      projectId: "NH44-B",
      value: false,
      reason: "Not allowed",
    });
    expect(refused.status()).toBe(403);
    expect(
      (await menu(page)).flatMap((g) => g.pages.map((p) => p.path)),
    ).not.toContain("/hse/settings");
  },
  300000,
);

test("no screen of Safety speaks of taking money from a worker", async ({
  page,
}) => {
  await projectSession(page, "ramesh.p", () => code);
  await page.goto("/#/hse/settings?project=LVR-A");
  await expect(page.locator("h1")).toHaveText("Safety options");
  await expect(page.locator("[data-option='hse.opt.penalties']")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/wage cut|deduct from the wage/i);
});
