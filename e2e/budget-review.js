import { projectSession } from "./two-projects-fixture";
import { updateView, everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { expect } from "@playwright/test";
export function review(title, path, user, fn) {
  usePersonalServer();
  everySize(
    "Budget " + title,
    async (page, w) => {
      await projectSession(page, user);
      page.setDefaultTimeout(12000);
      await page.goto("/#/bud/" + path);
      const desk = page.locator(".budDesk");
      await expect(desk).toBeVisible({ timeout: 20000 });
      async function capture(name = title) {
        await updateView(page, w, "-bud", name);
        if (w === 360 || w === 1280)
          await page.screenshot({
            path: "audit-reports/fresh-ui/136-140/" + name + "-" + w + ".png",
            fullPage: true,
          });
      }
      await fn(desk, capture, page, w);
    },
    360000,
  );
}
