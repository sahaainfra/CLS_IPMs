import { expect } from "@playwright/test";
import { noOverflow, bigEnough } from "./cls-page-helpers";
export async function review(page, w, name, selector = ".rmcOps") {
  const root = page.locator(selector).first();
  await expect(root).toBeVisible();
  await root.evaluate((n) => n.scrollIntoView({ block: "start" }));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((n, x) => n.classList.toggle("comfortable", x), large);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await root.evaluate((n) =>
      [...n.querySelectorAll("button,summary,h1,h2,h3,.status,label,.steps li")]
        .filter(
          (el) =>
            // The one-line page title: density.spec.js checks its tooltip.
            !el.matches(".pageTitle[title] > h1") &&
            el.checkVisibility() &&
            el.clientWidth &&
            ((getComputedStyle(el).overflowX !== "visible" &&
              el.scrollWidth > el.clientWidth + 2) ||
              (getComputedStyle(el).overflowY !== "visible" &&
                el.scrollHeight > el.clientHeight + 2)),
        )
        .map((el) => el.textContent.slice(0, 60)),
    );
    expect(clipped, name + " at " + w).toEqual([]);
  }
  if (
    (process.env.RMC94_SHOTS || process.env.RMC98_SHOTS) &&
    [360, 390, 768, 1280].includes(w)
  ) {
    await root.evaluate((n) => {
      n.scrollIntoView({ block: "start" });
      if (n.matches(".rmcOps")) window.scrollTo(0, 0);
      else window.scrollBy(0, -108);
    });
    await page.screenshot({
      path:
        "audit-reports/fresh-ui/" +
        (process.env.RMC98_SHOTS
          ? "18-rmc/098-" + name.split("/").pop()
          : name) +
        "-" +
        w +
        ".png",
    });
  }
}
export async function download(page, selector, label) {
  const [file] = await Promise.all([
    page.waitForEvent("download", { timeout: 12000 }),
    selector.getByRole("button", { name: label, exact: true }).click(),
  ]);
  expect(await file.failure()).toBeNull();
}
