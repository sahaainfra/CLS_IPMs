import { test, expect } from "@playwright/test";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { projectSession } from "./two-projects-fixture.js";
import { usePersonalServer } from "./personal-fixture.js";
import { noOverflow, bigEnough, noCutText } from "./cls-page-helpers.js";
import { say } from "../src/shared/words/say.js";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
  },
  () => clock,
  (m) => {
    code = m.code;
  },
);
test.use({ timezoneId: "Asia/Kolkata", deviceScaleFactor: 2 });
test("Design D keeps the scoped advances, recovery and restricted states accessible", async ({
  page,
}, info) => {
  test.setTimeout(420000);
  await page.clock.setFixedTime(clock);
  const login = (user) => projectSession(page, user, () => code);
  await login("mounika.s");
  const response = await page.request.get(
    "/api/v1/ctr/advances?projectId=NH44-B",
  );
  expect(response.status()).toBe(200);
  const data = (await response.json()).data;
  const order = data.rows.find((row) => row.reference === "WOP-0002");
  expect([order.given, order.recovered, order.left]).toEqual([
    145540000, 121219000, 24321000,
  ]);
  const root = page.locator(".financePage");
  const viewport = page.viewportSize();
  const sizes =
    info.project.name === "mobile"
      ? [
          [360, 740],
          [390, 844],
        ]
      : [[viewport.width, viewport.height]];
  for (const language of ["en", "te", "hi"]) {
    const t = (key) => say(language, key);
    expect(
      (
        await page.request.put("/api/v1/iam/me/language", {
          data: { language },
        })
      ).ok(),
    ).toBeTruthy();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto(
        "/?desk=" + language + width + "#/ctr/advances?project=NH44-B",
      );
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      const card = root
        .locator(".advanceCard")
        .filter({ hasText: order.reference });
      await expect(card).toHaveCount(1);
      await expect(root.getByRole("heading", { level: 1 })).toHaveText(
        t("Advances"),
      );
      await expect(root.locator("h1 :is(button,select,a)")).toHaveCount(0);
      await expect(root.locator("button button")).toHaveCount(0);
      await expect(
        card.getByRole("img", { name: t("Recovered") + " 83.3%" }),
      ).toBeVisible();
      await expect(root.locator(".advanceFollow")).toContainText("8,28,000.00");
      await expect(root.locator(".advanceFollow")).toContainText("7720");
      await expect(card).not.toContainText("8,28,000.00");
      const toggle = card.locator(".deskToggle");
      await expect(toggle).toHaveAttribute(
        "aria-expanded",
        String(width >= 700),
      );
      for (const density of ["compact", "comfortable"]) {
        await page
          .locator(".frame")
          .evaluate(
            (el, larger) => el.classList.toggle("comfortable", larger),
            density === "comfortable",
          );
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate(() => document.fonts.ready);
        if (process.env.DESIGN_SHOTS)
          await page.screenshot({
            path:
              process.env.DESIGN_SHOTS +
              "/advances-" +
              [language, width, density].join("-") +
              ".png",
            animations: "disabled",
          });
        for (const check of [noOverflow, bigEnough, noCutText]) {
          try {
            await check(page);
          } catch (error) {
            expect
              .soft(
                error.message,
                [language, width, density, check.name].join(" "),
              )
              .toBe("");
          }
        }
      }
      await toggle.press("Enter");
      await expect(toggle).toHaveAttribute(
        "aria-expanded",
        String(width < 700),
      );
      if (width >= 700) await toggle.press("Space");
      await expect(card.locator(".recoverySteps")).toContainText("80%");
      await toggle.press("Escape");
      await expect(toggle).toBeFocused();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      for (const value of ["2,43,210.00", "14,55,400.00", "12,12,190.00"])
        await expect(card.getByText(value, { exact: false })).toBeVisible();
      const vendor = card.getByRole("button", { name: "Krishna Piling" });
      await vendor.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText(order.reference);
      await page.keyboard.press("Escape");
      await expect(vendor).toBeFocused();
      const draft = root.getByRole("button", { name: /SAD-0001/ });
      await draft.press("Space");
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        "SAD-0001",
      );
    }
  }
  await login("naresh.p");
  const denied = await page.request.get(
    "/api/v1/ctr/advances?projectId=NH44-B",
  );
  expect(denied.status()).toBe(403);
  expect(await denied.text()).not.toContain(order.party);
  await page.goto("/#/ctr/advances?project=NH44-B");
  await expect(page.locator(".frame .content")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".advanceCard,.advanceFollow")).toHaveCount(0);
  await expect(page.locator(".content")).not.toContainText(order.party);
});
