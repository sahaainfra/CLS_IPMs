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
  path = "/#/bd/settings/overheads-profit",
  // Each width releases a version of its own: 360 and 390 share one server.
  own = {
    360: ["OHP-02", "Roads and bridges"],
    390: ["OHP-03", "Percentage tenders of central departments"],
    768: ["OHP-02", "Roads and bridges"],
    1280: ["OHP-03", "Percentage tenders of central departments"],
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
  "Overheads and profit: the profiles, a new version and its release",
  async (page, w) => {
    const root = page.locator(".ohpPage"),
      dialog = page.getByRole("dialog"),
      profile = (name) => root.locator('[data-profile="' + name + '"]'),
      line = (kind) => root.locator('[data-line="' + kind + '"]'),
      total = root.locator('[data-figure="total"]'),
      button = (name) => root.getByRole("button", { name, exact: true }),
      [mine, title] = own[w],
      sign = async (who, to = path) => {
        now += 300000;
        await projectSession(page, who, () => code);
        await page.goto(to);
        await page.reload();
      };
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        // The bar of a phone stays over the rows that scroll below it.
        const still = await page.addStyleTag({
          content: ".phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-365/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    await sign("anil.m");
    await expect(page.locator("h1")).toHaveText("Overheads and profit");
    await expect(root.locator("[data-profile]")).toHaveCount(3);
    const building = profile("OHP-01 v3");
    await expect(building).toContainText("Building works");
    await expect(building).toContainText("Civil and building works");
    await expect(building).toContainText("23.5 %");
    await expect(building).toContainText("Released");
    await expect(building).toContainText("1 Dec 2026");
    await expect(root.locator('[data-figure="books"]')).toHaveText("4.03 %");
    await expect(root.locator('[data-card="norms"]')).toContainText(
      "CPWD-DSR-CIV 2023",
    );
    await review("list");
    await building.click();
    await expect(total).toHaveText("₹123.49");
    for (const [kind, percent] of [
      ["HEAD_OFFICE", "4.00 %"],
      ["SITE_OVERHEAD", "6.50 %"],
      ["FINANCE", "1.20 %"],
      ["CONTINGENCY", "1.00 %"],
      ["PROFIT", "8.00 %"],
      ["WATER", "1.00 %"],
    ])
      await expect(line(kind)).toContainText(percent);
    for (const step of ["₹104.00", "₹110.76", "₹112.09", "₹113.21", "₹122.27"])
      await expect(root.locator(".ohpSteps")).toContainText(step);
    await expect(line("PROFIT")).toContainText("CPWD-DSR-CIV 2023: 14.00 %");
    await expect(root).toContainText("No completed project yet", {
      useInnerText: false,
    });
    await review("profile");
    // A new version starts with the lines of the one in force.
    await page.goto(path);
    await profile(mine + " v1").click();
    await expect(root).toContainText(title);
    await button("New version").click();
    await expect(line("PROFIT").getByLabel("Percentage (%)")).not.toHaveValue(
      "",
    );
    await line("PROFIT").getByLabel("Percentage (%)").fill("9.25");
    await line("PROFIT").getByLabel("Reason").fill("Target of the board");
    // Finance cost worked out from its terms, on the server.
    await line("FINANCE").getByLabel("How it is given").selectOption("WORKED");
    for (const [label, value] of [
      ["Interest rate for a year (%)", "10"],
      ["Margin money of EMD and guarantees (%)", "0"],
      ["Retention and security deposit (%)", "5"],
      ["From bill to payment (days)", "73"],
    ])
      await line("FINANCE").getByLabel(label).fill(value);
    await line("FINANCE").getByLabel("Held for (months)").first().fill("0");
    await line("FINANCE").getByLabel("Held for (months)").last().fill("12");
    await expect(line("FINANCE")).toContainText("Gives 2.50 %");
    await expect(root.locator(".ohpSteps")).toContainText(
      "+ Contractor's profit 9.25 %",
    );
    await root
      .getByLabel("Reason of this version")
      .fill("Profit after the quarter");
    await review("form");
    await button("Save draft").click();
    await expect(root).toContainText("Version 2");
    await expect(root.locator(".noteWho")).toContainText("Draft");
    await expect(line("PROFIT")).toContainText("9.25 %");
    await button("Send for approval").click();
    await expect(root.locator(".noteWho")).toContainText("In approval");
    await expect(button("New version")).toHaveCount(0);
    await review("waiting");
    const record = page.url().replace(/^[^#]*/, "/");
    await inTelugu(page);
    await page.reload();
    await expect(page.locator("h1")).toHaveText(
      say("te", "Overhead and profit profile"),
    );
    await review("profile-te");
    await page.goto(path);
    await expect(page.locator("h1")).toHaveText(
      say("te", "Overheads and profit"),
    );
    await expect(root.locator("[data-profile]")).not.toHaveCount(0);
    await review("list-te");
    await page.unroute("**/api/v1/auth/me");
    for (const who of ["suresh.b", "ravi.s"]) {
      await sign(who, record);
      await button("Open the approval " + mine + " v2").click();
      await page
        .getByRole("button", { name: "Approve", exact: true })
        .first()
        .click();
      await expect
        .poll(async () => {
          const { data } = await (
            await page.request.get(
              "/api/v1/workflow/protocol?docType=OH_PROFIT_PROFILE&docId=" +
                new URLSearchParams(record.split("?")[1]).get("id"),
            )
          ).json();
          return data.steps.find(
            (s) => s.role === (who === "ravi.s" ? "DIR" : "CFO"),
          ).state;
        })
        .toBe("APPROVED");
    }
    await page.goto(path);
    await expect(profile(mine + " v2")).toContainText("Released");
    await expect(profile(mine + " v1")).toHaveCount(0);
    await button("All versions").click();
    await expect(profile(mine + " v1")).toContainText("Superseded");
    // The Estimation Manager types a figure of a book, Accounts those of the year.
    await sign("prasad.v");
    await button("Add a figure").click();
    await dialog
      .getByLabel("Book of rates")
      .selectOption({ label: "MES-SSR 2025" });
    await dialog.getByLabel("Component").selectOption("PROFIT");
    await dialog.getByLabel("Percentage (%)").fill("11");
    await dialog.getByLabel("Page in the book").fill("7");
    await review("norm", false);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(root.locator('[data-card="norms"]')).toContainText(
      "MES-SSR 2025 · Page 7",
    );
    await sign("lakshmi.v");
    await button("Correct the figures").click();
    await expect(dialog.getByLabel("Turnover (₹)")).toHaveValue("1520000000");
    await review("year", false);
    await dialog.getByRole("button", { name: "Close" }).click();
    // A new analysis takes the lines of the profile. Another percentage asks why.
    await sign(
      "lakshmi.k",
      "/#/admin/rate-analyses/analysis?project=LVR-A&id=new",
    );
    const builder = page.locator(".raPages");
    await expect(builder).toContainText("OHP-01 v3");
    await builder.getByLabel("Contractor's profit %").fill("7");
    await expect(
      builder.getByLabel("Reason for another percentage"),
    ).toBeVisible();
    await noOverflow(page);
    await bigEnough(page);
    await builder.getByLabel("Contractor's profit %").scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-365/analysis-" + w + ".png",
    });
    // A person without the right gets nothing from the server.
    now += 300000;
    await projectSession(page, "ramesh.p", () => code);
    const denied = await page.request.get("/api/v1/bd/ohp/profiles");
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("OHP-01");
  },
  420000,
);
