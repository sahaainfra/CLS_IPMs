import { expect } from "@playwright/test";
import { alwaysOn } from "../src/shared/bill.js";
import { billOptions } from "../src/shared/billOptions.js";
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
  undefined,
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize("Billing settings", async (page, w) => {
  const root = page.locator(".billPage"),
    dialog = page.getByRole("dialog"),
    card = (key) => root.locator('[data-option="bill.opt.' + key + '"]'),
    level = (key, project) => card(key).locator('[data-level="' + project + '"]'),
    tab = (name) => root.getByRole("button", { name, exact: true }).click(),
    phone = w < 700;
  await page.clock.setFixedTime(clock);
  async function review(name, full = true) {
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
    if (name)
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-130/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
  }
  async function open(project) {
    await page.goto("/#/bill/settings" + (project ? "?project=" + project : ""));
    await expect(page.locator("h1")).toHaveText("Billing settings");
    await expect(root.locator("[data-option]")).toHaveCount(billOptions.length);
  }
  // On a phone each option is one row that opens.
  async function unfold() {
    for (const bar of await root.locator('.deskToggle[aria-expanded="false"]').all().then((all) => all.reverse())) {
      await bar.focus();
      await page.keyboard.press("Enter");
    }
    await expect(
      root.locator('.deskToggle[aria-expanded="false"]'),
    ).toHaveCount(0);
  }
  const show = (group) => root.locator(".billFilter select").selectOption(group);
  // The Project Director sees the 43 options with both projects.
  expect(billOptions).toHaveLength(43);
  await projectSession(page, "mahesh.r", () => code);
  await open();
  for (const { key, label } of billOptions)
    await expect(root.locator('[data-option="' + key + '"] h2')).toContainText(label);
  await review(null, false);
  if (phone) {
    await expect(card("price_variation").locator("h2")).toContainText("On");
    await review("settings-list");
  }
  // One group at a time.
  await show("MONEY");
  await expect(root.locator("[data-group]")).toHaveCount(1);
  if (phone) await unfold();
  await expect(level("secured_advance", "company")).toContainText("Per contract");
  await expect(level("secured_advance", "LVR-A")).toContainText("From the terms of the contract");
  await expect(level("secured_advance", "LVR-A").locator(".billState")).toHaveText("On");
  await expect(level("secured_advance", "NH44-B").locator(".billState")).toHaveText("Off");
  await expect(level("invoice_on", "company")).toContainText("On certification");
  await review("settings-money");
  await level("invoice_on", "company").getByRole("button").click();
  await expect(
    dialog.locator("li").filter({ hasText: "NH-44 Bridge Package" }),
  ).toContainText("Changes");
  await review("change-company", false);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // What nobody can switch off is a plain list with a lock, without a button.
  await tab("Always on");
  await expect(root.locator(".billLocked li")).toHaveText(alwaysOn);
  await expect(root.locator(".billLocked button")).toHaveCount(0);
  await review("always-on");
  await tab("Changes");
  // 360 and 390 share one server: the second width finds the changes of the first.
  const before = w === 390 ? 2 : 0;
  if (before)
    await expect(root.locator(".billChanges > li")).toHaveCount(before);
  else await expect(root).toContainText("No option has been changed yet.");
  // The menu in its order, and only the pages that are built.
  const nav = (
      await (await page.request.get("/api/v1/ui/navigation")).json()
    ).data,
    paths = (title) =>
      nav.groups.find((g) => g.title === title)?.pages.map((p) => p.path);
  expect(paths("Client billing")).toEqual(["/bill/home", "/bill/qs", "/bill/terms", "/bill/types", "/bill/mb-entries", "/bill/boq", "/bill/stages/master", "/bill/client-bills", "/bill/deductions", "/bill/price-variation", "/bill/deviations", "/bill/instructions", "/bill/tracker", "/bill/receipts", "/bill/tax-invoices", "/bill/guarantees", "/bill/settings"]);
  expect(paths("More billing pages")).toEqual(["/bill/advances", "/bill/retention"]);
  // The Project Manager gives the client contract a value of its own.
  await projectSession(page, "ramesh.p", () => code);
  await open("LVR-A");
  await expect(root.locator('[data-level="NH44-B"]')).toHaveCount(0);
  await show("CLIENT");
  if (phone) await unfold();
  const days = "certification_days";
  await expect(level(days, "company").getByRole("button")).toHaveCount(0);
  await expect(level(days, "LVR-A")).toContainText("15 days");
  await level(days, "LVR-A").getByRole("button").click();
  await dialog.getByLabel("Counts for").selectOption("CONTRACT");
  await dialog.getByLabel("Days").fill("21");
  await dialog.getByLabel("Reason").fill("Clause 7 of the client contract");
  await review("change-contract", false);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(level(days, "LVR-A")).toContainText("21 days");
  await expect(level(days, "LVR-A")).toContainText(
    "Own value of the contract · Ramesh P · 18 Dec 2026 · Clause 7 of the client contract",
  );
  await level(days, "LVR-A").getByRole("button").click();
  await dialog.getByLabel("Counts for").selectOption("CONTRACT");
  await dialog.getByLabel("Reason").fill("The clause was taken back");
  await dialog.getByRole("button", { name: "Remove own value" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(level(days, "LVR-A")).toContainText("Same as company");
  await tab("Changes");
  await expect(root.locator(".billChanges > li")).toHaveCount(before + 2);
  await expect(root.locator(".billChanges > li").first()).toContainText("21 days → No own value");
  await expect(root.locator(".billChanges > li").last()).toContainText("Clause 7 of the client contract");
  await review("changes");
  // The same page in each language.
  for (const language of ["te", "hi", "en"]) {
    const res = await page.request.put("/api/v1/iam/me/language", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { language },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto("about:blank");
    await page.goto("/#/bill/settings?project=LVR-A");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("h1")).toHaveText(say(language, "Billing settings"));
    await expect(root.locator("[data-option]")).toHaveCount(billOptions.length);
    if (language === "en") continue;
    await show("GATE");
    if (phone) await unfold();
    await review("settings-" + language);
    await tab(say(language, "Always on"));
    await expect(root.locator(".billLocked li")).toHaveCount(alwaysOn.length);
    await review(null, false);
  }
  // The Quantity Surveyor has no right here: no entry, no page, no change.
  await projectSession(page, "pavan.r", () => code);
  const mine = (await (await page.request.get("/api/v1/ui/navigation")).json()).data;
  expect(JSON.stringify(mine.groups)).not.toContain("/bill/settings");
  const refused = await page.request.put("/api/v1/bill/settings", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { key: "bill.opt.ncr_gate", projectId: "LVR-A", value: false, reason: "Not allowed" },
  });
  expect(refused.status()).toBe(403);
}, 300000);
