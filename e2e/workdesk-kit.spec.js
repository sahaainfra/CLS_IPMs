import { checkTargets } from "./target-size";
import { test, expect } from "@playwright/test";
test("workdesk routes, arrow keys and status chips", async ({ page }) => {
  await page.goto("/src/client/platform/shell/#/ui/workdesk-kit");
  await page.locator(".workRow").first().press("ArrowDown");
  await expect(page.locator(".detail:visible h2")).toHaveText(
    "RA bill 14, Lakeview",
  );
  await page
    .getByRole("button", { name: "Late 2", exact: true })
    .last()
    .click();
  await expect(page.locator(".workRow")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".workRow")).toHaveCount(2);
});
import { everySize, base } from "./admin-checks";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
everySize("Workdesk kit", async (page, width) => {
  await page.goto(base + "/ui/workdesk-kit");
  const rows = page.locator(".workRow");
  await expect(rows.first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const comfortable of [false, true]) {
    const issues = await page.evaluate((x) => {
      document.querySelector(".frame").classList.toggle("comfortable", x);
      return [
        document.documentElement.scrollWidth > innerWidth,
        ...Array.from(document.querySelectorAll(".content button"))
          .filter((b) => b.offsetWidth && b.scrollWidth > b.clientWidth + 1)
          .map((b) => b.textContent),
      ];
    }, comfortable);
    await checkTargets(page.locator(".content button"));
    expect(issues).toEqual([false]);
    await rows.first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".detail:visible h2")).toHaveText(
      "RA bill 14, Lakeview",
    );
    if (width < 768) {
      const scan = page.locator(".deskHeader button.primary");
      await expect(scan).toHaveAccessibleName("Scan · Photo");
      await scan.scrollIntoViewIfNeeded();
      await expect(scan).toBeInViewport({ ratio: 1 });
      await rows
        .last()
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect
        .poll(
          async () =>
            await page.evaluate(() => {
              const last = Array.from(document.querySelectorAll(".workRow"))
                .at(-1)
                .getBoundingClientRect();
              const action = document
                .querySelector(".deskHeader button.primary")
                .getBoundingClientRect();
              return (
                action.bottom <= last.top &&
                last.bottom <=
                  document.querySelector(".bottom").getBoundingClientRect().top
              );
            }),
        )
        .toBeTruthy();
    }
  }
  await page.evaluate(() =>
    document.querySelector(".frame").classList.remove("comfortable"),
  );
});
async function authenticate(page, user) {
  const response = await page.request.post("/api/v1/auth/login", {
    data: { user, password },
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
  expect(response.status()).toBe(200);
}
test("kit reads signed-in data, stores choices and displays field errors", async ({
  page,
}) => {
  await authenticate(page, "admin.cls");
  await page.goto("/#/ui/workdesk-kit");
  await expect(page.locator("h1")).toHaveText("Workdesk kit");
  await expect(page.locator(".stats button")).toHaveCount(4);
  if (page.viewportSize().width >= 1024)
    await page.locator("[title=Account]").click();
  else {
    await page.locator(".drawerToggle").click();
    await page.getByText("Settings and layout").click();
  }
  const group = page.getByRole("group", { name: "Layout" });
  await expect(group.getByRole("radio")).toHaveCount(2);
  const choice = group.getByRole("radio", { name: "Comfortable" });
  await choice.evaluate((el) => (el.value = "bad"));
  const answer = page.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" && r.url().endsWith("/ui/preferences"),
  );
  await choice.click();
  expect((await answer).status()).toBe(422);
  await expect(choice).not.toBeChecked();
  await expect(group).toHaveAccessibleDescription(
    "Choose compact or comfortable spacing.",
  );
  const saved = page.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" && r.url().endsWith("/ui/preferences"),
  );
  await choice.evaluate((el) => (el.value = "comfortable"));
  await choice.check();
  await expect(page.locator(".frame")).toHaveClass(/comfortable/);
  const response = await saved;
  expect(response.ok()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({
    density: "comfortable",
    textSize: "normal",
  });
  await page.reload();
  await expect(page.locator(".frame")).toHaveClass(/comfortable/);
});
test("kit displays a scoped server denial", async ({ page }) => {
  await authenticate(page, "admin.cls");
  const result = page.waitForResponse((r) => r.url().includes("/ui/home?"));
  await page.goto("/#/ui/workdesk-kit?project=OUTSIDE");
  expect((await result).status()).toBe(403);
  await expect(page.getByRole("alert")).toHaveText("No permission");
});

test("legacy XL and device-only choices stay with their owner", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("cls:0:xl", "true"));
  await page.goto(base + "/ui/workdesk-kit");
  const frame = page.locator(".frame");
  await expect(frame).toHaveClass(/comfortable/);
  const open = async () => {
    if (page.viewportSize().width >= 1024)
      await page.locator("[title=Account]").click();
    else {
      await page.locator(".drawerToggle").click();
      await page.getByText("Settings and layout").click();
    }
  };
  await open();
  await page.getByRole("radio", { name: "Compact" }).check();
  await expect(frame).not.toHaveClass(/comfortable/);
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("cls:0:preferences")),
    ),
  ).toMatchObject({
    density: "compact",
    textSize: "normal",
  });
  await page.reload();
  await expect(frame).not.toHaveClass(/comfortable/);
  await open();
  await page.getByRole("radio", { name: "Comfortable" }).check();
  await page.getByLabel("Demo role").selectOption("1");
  await expect(frame).not.toHaveClass(/comfortable/);
});

test("title navigation, project choice and scrolling selections", async ({
  page,
}) => {
  await page.goto(base + "/hr/employees");
  await expect(page.locator(".pageTitle h1")).toBeVisible();
  const title = page.getByLabel("Staff and HR pages");
  await title.selectOption("/hr/home");
  await expect(page).toHaveURL(/#\/hr\/home/);
  await page.goto(base + "/ui/workdesk-kit");
  await expect(page.locator(".workRow").first()).toBeVisible();
  await expect(page.locator(".crumb,.setupSwitch")).toHaveCount(0);
  const phone = page.viewportSize().width < 768;
  if (phone) await page.locator(".kitToolbar .sheetToggle").click();
  const last = page.locator(".worklist .kitToolbar .chips button").last();
  await last.press("Enter");
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(last).toBeInViewport({ ratio: 1 });
  if (phone) await page.keyboard.press("Escape");
  await page.locator(".pageBack").click();
  await expect(page).toHaveURL(/#\/home/);
});
