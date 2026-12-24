import { test, expect } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { bigEnough, everySize, noOverflow } from "./cls-page-helpers";

const folder = "audit-reports/fresh-ui/CAL-A/";
async function check(page, w, name) {
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, on) => e.classList.toggle("comfortable", on), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    if (!comfortable)
      await page.screenshot({
        path: folder + name + "-" + w + ".png",
        animations: "disabled",
      });
  }
}
everySize("Calendar", async (page, w) => {
  await projectSession(page, "ramesh.p");
  await page.goto("/?w=" + w + "#/calendar?date=2027-04-07");
  await expect(page.locator("h1")).toHaveText("Calendar");
  const root = page.locator(".calendarPage");
  await expect(root.locator(".pageHeader")).toContainText("Telangana");
  await expect(root.locator(".calDay")).toHaveCount(30);
  const ugadi = root.getByRole("button", { name: /day, 7 April 2027/ });
  await expect(ugadi).toHaveAttribute("aria-pressed", "true");
  await expect(ugadi).toHaveAccessibleName(/Offices closed, sites work.*Ugadi/);
  await expect(root.locator(".calStatus")).toHaveText(
    "Offices closed, sites work",
  );
  await check(page, w, "calendar-month");
  // A government festival alone leaves the day working.
  await root.getByRole("button", { name: /day, 15 April 2027/ }).click();
  await expect(root.locator(".calStatus")).toContainText(
    "Counts as a working day",
  );
  const layer = root.getByRole("button", { name: "State festivals" });
  await layer.click();
  await expect(layer).toHaveAttribute("aria-pressed", "false");
  await expect(root.locator(".calEntry")).toHaveCount(0);
  await layer.click();
  await root.getByRole("button", { name: "Year", exact: true }).click();
  await expect(root.locator(".calRow").first()).toBeVisible();
  await check(page, w, "calendar-year");
  await root.locator(".calRow", { hasText: "Christmas" }).click();
  await expect(root.locator(".calBar")).toContainText("December 2027");
  // The targets of the month come from the approved schedule.
  await page.goto("/?t=" + w + "#/calendar?date=2026-12-24");
  await expect(root.locator(".calTarget").first()).toContainText(
    "Needed per working day",
  );
  await check(page, w, "calendar-targets");
});
everySize("State holiday lists", async (page, w) => {
  await projectSession(page, "sridhar.v");
  await page.goto("/?w=" + w + "#/admin/holidays?state=MP&year=2027");
  await expect(page.locator("h1")).toHaveText("State holiday lists");
  const root = page.locator(".calendarPage");
  const list = root.locator(".calBlock li");
  await expect(list.first()).toBeVisible();
  await expect(root).toContainText("A list gives no day off by itself");
  await expect(root).toContainText("no key for the holiday service");
  await list.first().locator(".calRow").click();
  await expect(list.first()).toContainText("High Court of Madhya Pradesh");
  await check(page, w, "states");
  const name = "Test festival " + w + test.info().project.name;
  await root.getByRole("button", { name: "Add a holiday" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Date").fill("2027-07-0" + (w % 9 || 9));
  await form.getByLabel("Name in English").fill(name);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  const row = list.filter({ hasText: name });
  await row.locator(".calRow").click();
  await row.getByRole("button", { name: "Verified" }).click();
  await expect(row.locator(".status")).toHaveText("Verified");
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row).toHaveCount(0);
});
everySize("Company holidays", async (page, w) => {
  await projectSession(page, "suresh.k");
  await page.goto("/?w=" + w + "#/admin/company-holidays?year=2027&state=MP");
  await expect(page.locator("h1")).toHaveText("Company holidays");
  const root = page.locator(".calendarPage");
  await expect(root).toContainText("days still not said in the next 60 days");
  const day = root.locator(".calFestival", { hasText: "Christmas" });
  await expect(day.getByRole("button", { name: "Not said" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await day.getByRole("button", { name: "Holiday" }).click();
  await expect(day).toContainText("Draft");
  await day.getByLabel("Sites still work").click();
  await expect(day.getByLabel("Sites still work")).toBeChecked();
  await expect(
    root.getByRole("button", { name: /^Submit for approval \(\d\)/ }).first(),
  ).toBeEnabled();
  await check(page, w, "company");
  // Work on a national holiday asks for the reason and shows the warning.
  const national = root.locator(".calFestival", { hasText: "Republic Day" });
  await national.getByRole("button", { name: "Working" }).click();
  await expect(national.getByRole("note")).toContainText("labour law");
  await national.getByRole("button", { name: "Close" }).click();
  await day.getByRole("button", { name: "Not said" }).click();
  await expect(day).not.toContainText("Draft");
  // An own holiday is added, then changed by giving the same date again.
  for (const title of ["Staff day " + w, "Company day " + w]) {
    await root.getByRole("button", { name: "Add a holiday" }).click();
    await root.getByLabel("Date", { exact: true }).fill("2027-07-05");
    await root.getByLabel("Name", { exact: true }).fill(title);
    await root.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(root.locator(".calPlain", { hasText: title })).toHaveCount(1);
  }
  await page.reload();
  await expect(
    root.locator(".calPlain", { hasText: "Company day " + w }),
  ).toContainText("Draft");
  await expect(root.locator(".calPlain", { hasText: "Staff day" })).toHaveCount(
    0,
  );
});
test("a project manager has the calendar but not the admin pages", async ({
  page,
}) => {
  await projectSession(page, "ramesh.p");
  for (const path of ["/admin/holidays", "/admin/company-holidays"]) {
    await page.goto("/?p=" + path.length + "#" + path);
    await expect(page.locator(".calendarPage")).toHaveCount(0);
    await expect(page.locator(".frame .content")).toContainText(
      /permission|unavailable/i,
    );
  }
});
