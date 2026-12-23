import { checkTargets } from "./target-size";
import { expect } from "@playwright/test";
export { everySize } from "./admin-checks";
export async function noOverflow(page) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}
export async function bigEnough(page) {
  await checkTargets(page.locator('a[href],button,input,textarea,select,summary,[role=button],[role=link],[tabindex="0"]'));
}

export async function tileMatchesList(
  page,
  tile,
  rows = page.locator(".peopleGrid article"),
) {
  const count = Number(
    (await tile.locator("strong").innerText()).replaceAll(",", ""),
  );
  expect(Number.isInteger(count)).toBe(true);
  await tile.click();
  await expect(rows).toHaveCount(count);
}
export async function updateView(page, w, n, name) {
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, value) => el.classList.toggle("comfortable", value), comfortable);
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/051" + n + "/" + name + "-" + w + ".png",
    });
}
