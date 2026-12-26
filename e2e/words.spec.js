import { test, expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { languageNames, say } from "../src/shared/words/say.js";

const now = "2026-12-18T06:00Z";
usePersonalServer(undefined, () => Date.parse(now));
test("storekeeper changes language offline without losing a count note", async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await projectSession(page, "naresh.p");
  const response = await page.request.put("/api/v1/iam/me/language", {
    data: { language: "en" },
  });
  expect(response.ok()).toBeTruthy();
  await page.goto("/#/inv/counts?project=LVR-A");
  const sheet = page.locator("dialog[open]");
  await page
    .locator(".storesPage")
    .getByRole("button", { name: "Start a count" })
    .click();
  await sheet
    .getByLabel("Store")
    .selectOption({ label: "Lakeview main store" });
  await sheet.getByRole("button", { name: "Start a count" }).click();
  const card = page.locator(".storesLines > li").first();
  const note = card.locator('input[name="note"]');
  await note.fill("Counted twice");
  const phone = page.viewportSize().width < 768;
  if (phone) await page.locator(".bottom button").last().click();
  else if (page.viewportSize().width < 1024)
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  else await page.locator('button[title="Account"]:visible').first().click();
  const sent = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/iam/me/language")) sent.push(r.method());
  });
  await page.context().setOffline(true);
  try {
    await sheet
      .getByRole("button", { name: languageNames.hi, exact: true })
      .click();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await page.screenshot({ path: test.info().outputPath("language.png") });
    await page.keyboard.press("Escape");
    await expect(
      card.getByLabel(say("hi", "Note"), { exact: true }),
    ).toHaveValue("Counted twice");
    await expect(
      card.getByRole("button", { name: say("hi", "Save"), exact: true }),
    ).toBeVisible();
    if (phone)
      await expect(page.locator(".bottom button")).toHaveText(
        ["Home", "My Work", "Chat", "My Day", "More"].map((k) => say("hi", k)),
        { useInnerText: true },
      );
    expect(sent).toEqual([]);
  } finally {
    await page.context().setOffline(false);
  }
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/v1/iam/me")).json()).data.language,
    )
    .toBe("hi");
  expect(sent).toEqual(["PUT"]);
  await expect(note).toHaveValue("Counted twice");
});
