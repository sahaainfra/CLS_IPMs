import { expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { signIn, review } from "./frame-review";

everySize("Two project", async (page, w) => {
  for (const [user, code] of [
    ["sravani.t", "all"],
    ["kiran.j", "LVR-A"],
    ["prasad.n", "NH44-B"],
  ]) {
    await page.goto("about:blank");
    await page.context().clearCookies();
    await signIn(page, user);
    const response = page.waitForResponse((r) =>
      r.url().includes("/api/v1/proj/projects?"),
    );
    await page.goto("/?w=" + w + "#/projects");
    const cards = page.locator(".projectCards button");
    const records = (await (await response).json()).data;
    expect(records.map((p) => p.code)).toEqual(
      code === "all" ? ["LVR-A", "NH44-B"] : [code],
    );
    await expect(cards).toHaveCount(records.length);
    for (const [i, p] of records.entries()) {
      await expect(cards.nth(i)).toContainText(p.name);
      await expect(cards.nth(i)).toContainText(
        "₹" + p.valuePaise / 1e9 + " Cr · " + p.done + "%",
      );
    }
    await cards.first().focus();
    await page.keyboard.press("Tab");
    if (records.length === 2) {
      await expect(cards.last()).toBeFocused();
      expect(
        await cards.last().evaluate((el) => getComputedStyle(el).outlineStyle),
      ).not.toBe("none");
    }
    await review(page, w, "twoprojects-" + code, ".projectCards button");
  }
});

everySize("Demo roster", async (page, w) => {
  await page.goto("about:blank");
  await page.context().clearCookies();
  for (const path of [
    "admin/users",
    "admin/roles",
    "admin/effective-access",
    "admin/org-chart",
    "admin/security/login-history",
    "hr/home",
    "hr/employees",
    "my-team",
  ]) {
    await page.goto("/src/client/platform/shell/#/" + path);
    await expect(page.locator("h1").first()).toBeVisible();
    if (path === "my-team") {
      await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
      await expect(page.locator(".developmentDesk")).toHaveCount(0);
    }
    await review(
      page,
      w,
      "twoprojects-" + path.split("/").at(-1),
      ".adminView button",
    );
  }
});
