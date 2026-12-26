import { test, expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { say } from "../src/shared/words/say.js";
import { bigEnough, noOverflow, everySize } from "./cls-page-helpers";
const messages = [];
usePersonalServer(undefined, Date.now, (m) => messages.push(m));
async function login(page, user, language = "en") {
  await projectSession(page, user, () => messages.at(-1).code);
  const response = await page.request.put("/api/v1/iam/me/language", {
    data: { language },
  });
  expect(response.ok()).toBeTruthy();
}
test("suggest on a phone, correct, approve, and retain the new word offline", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  const wording = "నా పనులు";
  await login(page, "naresh.p", "te");
  await page.goto("/#/home");
  const bar = page.locator(".bottom button");
  await bar.last().click();
  await page
    .getByText(say("te", "This word is wrong"), { exact: true })
    .click();
  await expect(page.locator(".wordPicking")).toBeVisible();
  await bar.nth(1).click();
  const dialog = page.locator("dialog[open]").last();
  await dialog.getByLabel(say("te", "New wording")).fill(wording);
  const sent = page.waitForResponse((r) => r.url().endsWith("/words/suggest"));
  await dialog
    .getByRole("button", { name: say("te", "Save"), exact: true })
    .click();
  expect((await sent).status()).toBe(200);
  for (const user of ["admin.cls", "it.admin"]) {
    await login(page, user);
    await page.goto("/#/settings/words?word=my_work");
    await expect(dialog).toContainText(wording);
    if (user === "admin.cls") {
      await dialog.getByText("Use suggestion", { exact: true }).click();
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
    } else
      await dialog
        .getByRole("button", { name: "Approve", exact: true })
        .click();
    await expect(dialog).toHaveCount(0);
  }
  await login(page, "naresh.p", "te");
  await page.goto("/#/home");
  await expect(bar.nth(1)).toHaveText(wording);
  await page.context().setOffline(true);
  try {
    await bar.last().click();
    await page.keyboard.press("Escape");
    await expect(bar.nth(1)).toHaveText(wording);
  } finally {
    await page.context().setOffline(false);
  }
});
everySize("Word register", async (page, w) => {
  await login(page, "admin.cls");
  await page.goto("/#/settings/words");
  const first = page.locator(".wordRows button").first();
  await expect(first).toBeVisible({ timeout: 20000 });
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, v) => el.classList.toggle("comfortable", v), comfortable);
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.WORDS_SHOTS)
    await page.screenshot({
      path: process.env.WORDS_SHOTS + "/words-" + w + ".png",
    });
  await first.click();
  await expect(page.locator(".wordReview")).toBeVisible();
  await noOverflow(page);
  await bigEnough(page);
});
