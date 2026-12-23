import {cash} from "../src/shared/rupees";
import {chooseProject} from "./admin-checks";
import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
everySize("Payroll home", async (page, w) => {
  await projectSession(page, "swathi.g");
  await page.goto("/#/payroll?project=all");
  const h = page.locator(".payHome"),
    tiles = h.locator(".stats strong"),
    chips = h.locator(".worklist>.chips button"),
    rows = h.locator(".workRow");
  await expect(tiles).toHaveText([(w < 768 ? "₹1.62 Cr" : cash(1620000000)), "17", "9", (w < 768 ? "₹18.20 L" : cash(182000000))]);
  await expect(chips).toHaveText(["All 6", "Late 1", "Waiting 1", "Done 1"]);
  await expect(h.locator(".metric>div>div")).toHaveText([
    "77",
    "40",
    "24",
    "15",
    "4",
    "2",
  ]);
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, b) => el.classList.toggle("comfortable", b), comfortable);
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/052/payroll-" + w + ".png",
    });
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/056/dashboard-" + w + ".png",
    });
  await tiles.nth(2).click();
  const cards = page.locator(".bankList article");
  await expect(cards).toHaveCount(9);
  await expect(cards.first()).toContainText("No account");
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, b) => el.classList.toggle("comfortable", b), comfortable);
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/056/bank-list-" + w + ".png",
    });
  await cards.first().getByRole("button", { name: "Pay in cash" }).click();
  await expect(page.locator(".payBook [name=mode]")).toHaveValue(
    "Cash against receipt",
  );
  await page.goto("/#/pay/home?project=all&q=missingAccounts");
  await cards
    .first()
    .getByRole("button", { name: "Photo of passbook" })
    .click();
  await expect(page.getByLabel("Last four digits")).toBeVisible();
  await page.keyboard.press("Escape");
  await cards.first().getByRole("button", { name: "Add bank details" }).click();
  await expect(page.locator(".bankSection")).toContainText("Bank account");
  await page.goto("/#/pay/home?project=all");
  await h.getByRole("button", { name: "Run payroll", exact: true }).click();
  await expect(page.locator(".payBook form")).toContainText("Save draft");
  await page.goto("/#/pay/home?project=all");
  await chips.nth(2).click();
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await expect(h.locator(".detail:visible")).toContainText("Ramesh P");
  await h
    .locator(".detail:visible")
    .getByRole("button", { name: "Open", exact: true })
    .click();
  await expect(page.locator("h1")).toContainText("Overtime");
  await page.goto("/#/pay/home?project=all");
  for (const [n, values] of [
    [1, [(w < 768 ? "₹1.05 Cr" : cash(1050000000)), "9", "3", (w < 768 ? "₹11.80 L" : cash(118000000))]],
    [2, [(w < 768 ? "₹57.00 L" : cash(570000000)), "8", "6", (w < 768 ? "₹6.40 L" : cash(64000000))]],
  ]) {
    await chooseProject(page, n);
    await expect(tiles).toHaveText(values);
  }
  await tiles.nth(1).click();
  await expect(page.locator("h1")).toHaveText("Attendance gaps");
  await expect(page.locator(".updates article strong")).toHaveText("8");
  await projectSession(page, "kiran.j");
  await page.goto("/#/pay/home?project=LVR-A");
  await expect(page.locator(".payHome")).toHaveCount(0);
  expect(
    (await (await page.request.get("/api/v1/ui/navigation")).json()).data.paths,
  ).not.toContain("/pay/home");
  await expect(page.locator("[role=alert]").first()).toBeVisible();
});
