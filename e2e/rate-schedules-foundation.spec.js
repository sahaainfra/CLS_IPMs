import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
const clock = Date.parse("2026-12-20T04:30:00Z"),
  path = "/#/bd/settings/rate-schedules",
  // Each width changes its own option: 360 and 390 share one server.
  own = {
    360: ["bd.excel.live_formulas", "Formulas stay in the Excel"],
    390: ["bd.excel.one_workbook", "One Excel for the costing"],
    768: ["bd.jv.partner_share", "Joint venture shares"],
    1280: ["bd.tender.l1_estimate", "Where our quote may stand"],
  };
let code,
  now = clock;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  () => {},
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Rate setup, a change of an option and its approval",
  async (page, w) => {
    const root = page.locator(".ratePage"),
      dialog = page.getByRole("dialog"),
      card = (name) => root.locator('[data-card="' + name + '"]'),
      [key, label] = own[w],
      option = root.locator('[data-option="' + key + '"]'),
      open = async (who) => {
        now += 300000;
        await projectSession(page, who, () => code);
        await page.goto(path);
        await page.reload();
        await expect(page.locator("h1")).toHaveText("Rate setup");
      };
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        // The two buttons stay on top of the sheet while its fields scroll.
        const still = await page.addStyleTag({
          content: ".rateActs{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-355/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    await open("anil.m");
    await expect(card("authorities").locator("li")).toHaveCount(9);
    await expect(card("disciplines").locator("li")).toHaveCount(4);
    await expect(card("RATES").locator("li")).toHaveCount(18);
    await expect(card("ENHANCED").locator("li")).toHaveCount(6);
    await expect(card("TENDER").locator("li")).toHaveCount(23);
    await expect(card("authorities")).toContainText("Lakeview Developers");
    await expect(card("authorities")).toContainText("CPWD-DSR-CIV 2023");
    // Every option of the step is on, but the fee of a tender, and at 390 the
    // one that the size of 360 switched off before.
    await expect(
      root.locator('.rateSwitch[role="switch"][aria-checked="false"]'),
    ).toHaveCount(w === 390 ? 2 : 1);
    await expect(
      root.locator('[data-option="bd.rates.own_rate_stale_days"] .rateSwitch'),
    ).toHaveText("90 days");
    const costing = root.locator('[data-chain="TENDER_COSTING"]');
    for (const name of [
      "Kavitha J",
      "Anil M",
      "Ravi S",
      "Nobody has this role",
    ])
      await expect(costing).toContainText(name);
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-355/top-" + w + ".png",
    });
    await review("setup");
    // View options brings the options to the top, with the focus on their bar.
    await root.getByRole("button", { name: "View options" }).click();
    await expect(card("RATES").locator(".deskToggle")).toBeFocused();
    await expect(card("RATES").locator(".deskToggle")).toBeInViewport();
    // A switch opens the reason sheet and changes nothing by itself.
    await option.getByRole("switch").click();
    await expect(dialog.getByRole("heading", { name: label })).toBeVisible();
    await expect(dialog).toContainText("Ravi S");
    await review("reason", false);
    await dialog.getByLabel("Reason").fill("Not used by our clients");
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(option.getByRole("button")).toHaveText("In approval");
    await expect(option).toContainText("Asked for: Off");
    await review("waiting");
    await root
      .getByRole("button", { name: "Changes", exact: true })
      .first()
      .click();
    const change = card("changes").locator("li").first();
    await expect(change).toContainText(label);
    await expect(change).toContainText("On → Off");
    await review("changes");
    await page.reload();
    await expect(change).toContainText("In approval");
    // The sheet of a new authority asks for the state only for a state.
    await root.getByRole("button", { name: "Settings", exact: true }).click();
    await root.getByRole("button", { name: "Add authority" }).click();
    await expect(dialog.locator("select[name=state]")).toBeVisible();
    await review("authority", false);
    await dialog.locator("select").first().selectOption("RAILWAY");
    await expect(dialog.locator("select[name=state]")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    await inTelugu(page);
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Rate setup"));
    await expect(option).toContainText(say("te", "In approval"));
    await review("setup-te");
    await page.unroute("**/api/v1/auth/me");
    // The Director approves, and the option is off for the whole company.
    await open("ravi.s");
    await option.getByRole("button", { name: "In approval" }).click();
    await page
      .getByRole("button", { name: "Approve", exact: true })
      .first()
      .click();
    await expect
      .poll(async () => {
        const { data } = await (
          await page.request.get("/api/v1/bd/settings/rate-schedules")
        ).json();
        return data.options.find((o) => o.key === key).value;
      })
      .toBe(false);
    await page.goto(path);
    await expect(option.getByRole("switch")).toHaveText("Off");
    await expect(option).toContainText("Ravi S · 20 Dec 2026");
    await noOverflow(page);
    // A person without the right gets nothing from the server.
    now += 300000;
    await projectSession(page, "lakshmi.k", () => code);
    const denied = await page.request.get("/api/v1/bd/settings/rate-schedules");
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("CPWD");
  },
  300000,
);
