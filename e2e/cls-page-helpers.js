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
  const small = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll(
        'a[href],button,input,textarea,select,summary,[role=button],[role=link],[tabindex="0"]',
      ),
    ).flatMap((el) => {
      if (!el.checkVisibility() || el.closest("[inert]")) return [];
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height || (width >= 44 && height >= 44)) return [];
      if (
        el.labels &&
        Array.from(el.labels).some(
          (l) => l.offsetHeight >= 44 && l.offsetWidth >= 44,
        )
      )
        return [];
      return [el.outerHTML.slice(0, 76) + " " + width + " × " + height];
    }),
  );
  expect(small).toEqual([]);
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
  for (const xl of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, value) => el.classList.toggle("xl", value), xl);
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/051" + n + "/" + name + "-" + w + ".png",
    });
}
