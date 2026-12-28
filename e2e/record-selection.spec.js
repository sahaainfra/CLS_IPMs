import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { say } from "../src/shared/words/say.js";

let otp;
usePersonalServer(
  () => {},
  () => Date.parse("2026-12-18T06:30:00Z"),
  (message) => (otp = message.code),
);

everySize("Record selection for direct links without IDs", async (page, width) => {
  await projectSession(page, "mahesh.r", () => otp);
  for (const language of ["en", "te", "hi"]) {
    const pattern = "**/api/v1/auth/me";
    await page.route(pattern, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data.language = language;
      await route.fulfill({ response, json });
    });
    for (const [path, label, parent] of [
      ["/ctr/sub-dashboard", "Choose a subcontractor", "/ctr/subcontractors"],
      ["/inv/adjustments", "Choose an adjustment", "/inv/counts"],
      ["/inv/items", "Choose an item", "/inv/stock"],
    ]) {
      await page.goto("/?scope=" + width + language + "#" + path + "?project=LVR-A");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      const main = page.locator(".content");
      const choose = main.getByRole("button", { name: say(language, label), exact: true });
      await expect(choose).toBeVisible();
      await expect(main.locator("h1")).toHaveCount(1);
      await expect(main.locator("[role=alert]")).toHaveCount(0);
      for (const large of [false, true]) {
        await page.locator(".frame").evaluate((el, value) => {
          el.classList.toggle("comfortable", value);
        }, large);
        await noOverflow(page);
        await bigEnough(page);
        await expect(choose).toBeInViewport();
      }
      await choose.focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => new URL(page.url()).hash.split("?")[0]).toBe("#" + parent);
      expect(new URLSearchParams(page.url().split("#")[1].split("?")[1]).get("project")).toBe("LVR-A");
    }
    await page.unroute(pattern);
  }
});
