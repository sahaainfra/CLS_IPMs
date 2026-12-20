import { expect } from "@playwright/test";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { everySize } from "./admin-checks";
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
everySize("number series", async (page, width) => {
  async function open(user) {
    // Stop requests from the previous session before changing its cookies.
    await page.goto("about:blank");
    const response = await page.request.post("/api/v1/iam/auth/login", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { user, password },
    });
    expect(response.ok()).toBeTruthy();
    await page.goto("/#/work?project=LVR-A");
  }
  await open("gopal.r");
  const card = page.locator(".codeCard");
  await expect(card).toContainText(
    "Next code: CEM-00020 (given when you send)",
  );
  await card.getByRole("button").click();
  await expect(card).toContainText("CEM-00020");
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready);
    for (const xl of [true, false]) {
      expect(
        await card.evaluate((node, x) => {
          document.querySelector(".frame").classList.toggle("xl", x);
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            node.scrollWidth <= node.clientWidth &&
            [...node.querySelectorAll("select,button")].every(
              (el) => el.offsetHeight >= 44 && el.offsetWidth >= 44,
            )
          );
        }, xl),
      ).toBe(true);
    }
    if (process.env.NUMBER_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/007/" + name + "-" + width + ".png",
      });
  }
  await capture("item");
  await card.locator("select").selectOption("item:BLK");
  await expect(card).toContainText("BLK-00133");
  await card.locator("select").selectOption("item:BRG");
  await expect(card).toContainText("BRG-00015");
  await card.locator("select").selectOption("item:STL");
  await expect(card).toContainText("STL-00001");
  await open("ganesh.p");
  await expect(card).toContainText("EXC-00004");
  await capture("machine");
  await open("ramesh.p");
  await expect(
    page.getByRole("button", { name: "Files and photos", exact: true }),
  ).toBeVisible();
  await expect(card).toHaveCount(0);
});
