import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer();
everySize("Agentic work", async (page, w) => {
  await projectSession(page, "mahesh.r");
  await page.goto("/#/agentic?project=all");
  const board = page.locator(".personal").first();
  await expect(board.locator(".worklist")).toContainText(
    "Review site progress",
  );
  async function check(name) {
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
      await noOverflow(page);
      await bigEnough(page);
    }
    if (process.env.CATCH_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/051C/" + name + "-" + w + ".png",
      });
  }
  await expect(board.locator(".homeStats button:visible")).toHaveCount(4);
  await check("list");
  await board.locator(".homeStats button").first().click();
  await expect(board.locator(".worklist .workRow")).toHaveCount(1);
  await board.locator(".homeStats button").first().click();
  for (const view of ["By person", "Calendar"]) {
    await board
      .getByRole("button", { name: view, exact: true })
      .first()
      .click();
    if (view === "Calendar")
      await board
        .getByRole("button", { name: "This week", exact: true })
        .click();
    await check(view.toLowerCase().replace(" ", "-"));
  }
  await board.getByRole("button", { name: "Board", exact: true }).click();
  await expect(board.locator(".workColumns")).toBeVisible();
  await check("board");
  await board
    .locator(".workColumns .workRow")
    .filter({ hasText: "Review site progress" })
    .click();
  await expect(page.getByLabel("Remark")).toBeVisible();
  await check("detail");
});
test("offline day close sends once", async ({ page }) => {
  await projectSession(page, "mahesh.r");
  await page.goto("/#/agentic?project=LVR-A");
  await page.locator("summary").filter({ hasText: "Day close" }).click();
  await page
    .getByLabel("Proof note or file reference")
    .fill("Signed site diary");
  await page.context().setOffline(true);
  await page.getByText("Submit day close").click();
  await expect(page.getByText("Waiting to send")).toBeVisible();
  await page.context().setOffline(false);
  await expect
    .poll(
      async () =>
        (
          await (
            await page.request.get("/api/v1/ui/agentic?projectId=LVR-A")
          ).json()
        ).data.closes.length,
    )
    .toBe(1);
});
