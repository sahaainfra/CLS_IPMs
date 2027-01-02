import { expect } from "@playwright/test";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { seedSiteDay } from "../seeds/demo/siteDay.js";
import { seedSiteRequestRows } from "../seeds/demo/siteRequests.js";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
usePersonalServer(
  ({ db, config }) => {
    seedSiteDay(db, config);
    seedSiteRequestRows(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-091/";
async function review(page, w, name) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
const speak = async (page, language) => {
  await page.evaluate(
    (l) =>
      fetch("/api/v1/iam/me/language", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ language: l }),
      }),
    language,
  );
  await page.reload();
};
everySize(
  "Site work dashboard",
  async (page, w) => {
    const root = page.locator(".siteHome"),
      tile = (key) => root.locator('[data-tile="' + key + '"]'),
      card = (name) => root.locator('[data-card="' + name + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "ramesh.p", () => code);
    await page.goto("/#/site/work?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Site work dashboard");
    // The Project Manager decides: on a phone the four of a decider.
    await expect(tile("behind")).toContainText("2 lines");
    await expect(tile("short")).toContainText(w < 768 ? "27.50 %" : "1 gangs");
    if (w >= 768) {
      await expect(tile("items")).toContainText("5");
      await expect(tile("due")).toContainText("2");
      await expect(tile("hindrances")).toContainText("9 days");
    } else await expect(tile("approvals")).toBeVisible();
    const line = card("compare").locator('[data-wbs="LVR-A.04.002"]').first(),
      shown = line.filter({ visible: true });
    await expect(card("compare")).toContainText("Behind");
    await expect(shown.or(card("compare").locator('li[data-wbs="LVR-A.04.002"]')).first()).toContainText("Close to budget");
    await expect(card("decisions")).toContainText("Slab 14");
    await card("work").locator('[data-chip="Overdue"]').click();
    await expect(card("work").locator('[data-ref="WI-0099"]')).toBeVisible();
    await expect(card("work").locator('[data-ref="WI-0101"]')).toHaveCount(0);
    await card("work").locator('[data-chip="All"]').click();
    await card("compare").locator('[data-by="activity"]').click();
    await expect(card("compare")).toContainText("Certified before the ERP");
    await card("compare").locator('[data-by="line"]').click();
    await review(page, w, "dashboard");

    await projectSession(page, "venkat.s", () => code);
    await page.goto("/#/site/work?project=NH44-B");
    await expect(card("decisions")).toContainText("SRQ-0022");
    await expect(card("decisions")).toContainText("not in the month's plan");
    await review(page, w, "bridge");

    // A Site Engineer reads quantities and words, and no amount of the budget.
    await projectSession(page, "kiran.j", () => code);
    await page.goto("/#/site/work?project=LVR-A");
    await expect(card("compare")).toContainText("Close to budget");
    await expect(card("compare")).not.toContainText("₹");
    await expect(tile("gang")).toHaveCount(0);
    await review(page, w, "engineer");
    for (const language of ["te", "hi"]) {
      await speak(page, language);
      await expect(root.locator('[data-card="compare"]')).toBeVisible();
      await review(page, w, "dashboard-" + language);
    }
    await speak(page, "en");
  },
);
