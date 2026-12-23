import { checkTargets } from "./target-size";
import { expect } from "@playwright/test";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { everySize } from "./admin-checks";
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
everySize("record files", async (page, width) => {
  const auth = await page.request.post("/api/v1/iam/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user: "ramesh.p", password },
  });
  expect(auth.ok()).toBeTruthy();
  await page.context().grantPermissions(["geolocation"]);
  await page
    .context()
    .setGeolocation({ latitude: 17.4, longitude: 78.45, accuracy: 8 });
  await page.goto("/#/work?project=LVR-A");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 8000 });
  await click("Files and photos");
  const view = page.locator(".proofPage");
  const sheet = page.getByRole("dialog");
  async function check(name) {
    await page.evaluate(() => document.fonts.ready);
    for (const comfortable of [true, false]) {
      const errors = await view.evaluate((el, x) => {
        document.querySelector(".frame").classList.toggle("comfortable", x);
        const issues =
          document.documentElement.scrollWidth > innerWidth ? ["overflow"] : [];
        for (const target of el.querySelectorAll(
          "button,input,select,summary,a",
        )) {
          const { width, height } = target.getBoundingClientRect();
          if (
            width &&
            (target.scrollWidth > target.clientWidth + 2)
          )
            issues.push([target.outerHTML.slice(0, 100), width, height]);
        }
        return issues;
      }, comfortable);
      await checkTargets(view.locator("button,input,select,summary,a"),name);
      expect.soft(errors, name).toEqual([]);
    }
    if (process.env.FOUNDATION_SHOTS && ["files", "preview"].includes(name))
      await page.screenshot({
        path: "audit-reports/fresh-ui/009/" + name + "-" + width + ".png",
      });
    if (process.env.FILE_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/006/" + name + "-" + width + ".png",
      });
  }
  await expect(view.locator("h1")).toHaveText("Files and photos");
  const name = "receipt-" + width + ".jpg";
  const buffer = await sitePhoto();
  await click("Add photo or file");
  await sheet.locator("select").selectOption("GRN");
  await sheet
    .locator("input[type=file]")
    .last()
    .setInputFiles({ name, mimeType: "image/jpeg", buffer });
  await sheet.getByLabel("Site", { exact: true }).fill("Gate 2");
  await sheet.getByLabel("Caption").fill("Aggregate delivery");
  await expect(sheet.locator("img")).toBeVisible();
  await check("capture");
  // Let the initial record and thumbnail requests finish before simulating a lost connection.
  await page.waitForLoadState("networkidle");
  await page.context().setOffline(true);
  await click("Save proof");
  await expect(view.locator(".proofQueue")).toContainText("Waiting to send");
  await page.context().setOffline(false);
  const card = view.locator("article").filter({ hasText: name });
  await expect(card).toContainText("17.40000", { timeout: 10000 });
  await expect(card).toContainText("Material receipt");
  await expect(card.locator("img")).toHaveJSProperty("complete", true);
  await page.evaluate(() => scrollTo(0, 0));
  await check("files");
  await card.locator(".proofThumb").click();
  await expect(sheet.locator("img")).toBeVisible();
  await check("preview");
  await click("Close");
  await view.getByRole("button", { name: "Site photos", exact: true }).click();
  await view.locator("select").selectOption("GRN");
  await expect(card).toHaveCount(1);
  await check("gallery");
  await click("Files and photos");
  await card.getByText("Remove").click();
  await sheet.locator("input").fill("Duplicate receipt " + width);
  await sheet.getByText("Remove", { exact: true }).click();
  await expect(card).toHaveCount(0);
  await click("Record history");
  await expect(view).toContainText("Duplicate receipt " + width);
  await expect(view).toContainText("Attached a file");
  await check("history");
});
