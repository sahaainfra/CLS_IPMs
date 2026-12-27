import { checkTargets } from "./target-size";
import { test, expect } from "@playwright/test";
test("compact layout keeps text branding and stable phone actions", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  for (const width of info.project.name === "mobile"
    ? [360, 390]
    : [page.viewportSize().width]) {
    await page.setViewportSize({
      width,
      height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[width],
    });
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      if (process.env.COMPACT_SHOTS)
        await page.screenshot({
          path: process.env.COMPACT_SHOTS + "/" + name + "-" + width + ".png",
        });
    };
    await page.goto("/");
    const brand = page.locator(".productName:visible");
    await expect(brand).toHaveText("CLS Infra ERP");
    await expect(
      page.locator("header svg, aside .productName svg, .logo"),
    ).toHaveCount(0);
    await shot("login");
    await page.goto("/src/client/platform/shell/?attendanceDemo=on");
    await expect(page.locator(".homeList")).toBeVisible();
    await shot("home");
    const inset = await page
      .locator(".content")
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
    expect(inset).toBeLessThanOrEqual(
      width < 768 ? 12 : width < 1024 ? 14 : 20,
    );
    if (width >= 1024) {
      await expect(brand).toHaveText("CLS Infra ERP");
      await page.getByTitle("Collapse sidebar").click();
      await page.getByTitle("Expand sidebar").click();
      await expect(brand).toBeVisible();
    }
    if (width < 768) {
      const bar = page.locator(".bottom");
      await expect(bar.locator("button")).toHaveText([
        "Home",
        "My Work",
        /Chat$/,
        "My Day",
        "More",
      ]);
      const sizes = await bar
        .locator("button")
        .evaluateAll((items) =>
          items.map((el) => el.getBoundingClientRect().width),
        );
      expect(
        sizes.every((size) => Math.abs(size - width / 5) < 1),
      ).toBeTruthy();
      const center = bar.locator("button").nth(2);
      await expect(center.locator("svg")).toHaveAttribute("width", "26");
      await center.click();
      await expect(page.locator(".thread")).toBeVisible();
      await expect(center).toHaveAttribute("aria-current", "page");
      const composer = await page.locator(".composer").boundingBox();
      expect(composer.y + composer.height).toBeLessThanOrEqual(
        (await bar.boundingBox()).y + 1,
      );
      await shot("chat");
      await bar.getByText("My Day").click();
      await expect(page.locator("h1")).toHaveText("My Day");
      await expect(page.getByLabel("Punch site")).toBeVisible();
      await shot("my-day");
      await page.getByLabel("Punch site").selectOption("NH44-B");
      await page.getByRole("button", { name: "Punch In", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("Punched in");
      await bar.getByText("Home").click();
      await bar.getByText("My Day").click();
      await expect(page.getByRole("status")).toContainText("Punched in");
      await page
        .getByRole("button", { name: "Punch Out", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText("Punched out");
      await bar.getByText("More").click();
      await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
      await page.keyboard.press("Escape");
      await bar.getByText("My Work").click();
      await expect(page).toHaveURL(/#\/work/);
      await bar.getByText("Home").click();
      await expect(page.locator(".homeList")).toBeVisible();
    }
    if (width === 768) {
      const toolbar = page.locator(".top");
      const search = toolbar.getByRole("button", { name: "Search", exact: true });
      for (const comfortable of [false, true]) {
        await page.locator(".frame").evaluate((node, value) =>
          node.classList.toggle("comfortable", value), comfortable);
        await expect(search).toBeVisible();
        expect(await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await search.click();
        const field = page.getByRole("searchbox", { name: "Search pages and records" });
        await expect(field).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(field).toHaveCount(0);
      }
      await page.locator(".frame").evaluate((el) => el.classList.remove("comfortable"));
    }
    await checkTargets(page.locator(".top button,.rail button,.bottom button"));
    await page.locator(".frame").evaluate((el) => el.classList.add("comfortable"));
    await checkTargets(page.locator(".top button,.rail button,.bottom button"));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});
