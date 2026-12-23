import { test, expect } from "@playwright/test";
import { signIn } from "./frame-review";
import { checkTargets } from "./target-size";

const layouts = ["compact", "comfortable"];
const folder = "audit-reports/fresh-ui/LAY-A";
const rowsByKind = {
  shell: ".homeList .workRow",
  kit: ".worklist .workRow",
  list: ".directoryRows article",
  table: ".treeTable .treeRow",
  dashboard: ".worklist .workRow",
};

// All kit views use the same viewport, clipping and first-screen measurements.
// Count only entire rows above the fixed phone actions and bottom navigation.
export async function dense(page, kind, layout) {
  const larger = layout === "comfortable";
  await page
    .locator(".frame")
    .evaluate((el, on) => el.classList.toggle("comfortable", on), larger);
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(
    ({ selector }) => {
      window.scrollTo(0, 0);
      const shown = (e) => e.checkVisibility() && e.clientWidth > 0;
      const problems = [
        ...document.querySelectorAll(
          "button, .status, .chips > *, [role=tab], h1, h2,.pageTitle",
        ),
      ]
        .filter((e) => shown(e) && e.scrollWidth > e.clientWidth)
        .map((e) => [
          e.tagName,
          e.innerText.slice(0, 55),
          e.scrollWidth,
          e.clientWidth,
        ]);
      const rows = selector
        ? [...document.querySelectorAll(selector)].filter(shown)
        : [];
      const cutoff = Math.min(
        innerHeight,
        ...[...document.querySelectorAll(".bottom,.phoneAction,.treeTable")]
          .filter(shown)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return el.matches(".treeTable") ? r.bottom : r.top;
          }),
      );
      const first = rows[0]?.getBoundingClientRect().top;
      const count = rows.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= cutoff;
      }).length;
      return {
        width: document.documentElement.scrollWidth,
        problems,
        first,
        count,
        total: rows.length,
      };
    },
    { selector: rowsByKind[kind] },
  );
  const w = page.viewportSize().width;
  const note = [kind, w, layout, page.url()].join(" ");
  expect.soft(result.width, note).toBeLessThanOrEqual(w);
  expect.soft(result.problems, note).toEqual([]);
  if (rowsByKind[kind]) {
    if (w === 360) {
      const list = kind === "list";
      expect
        .soft(result.first, note)
        .toBeLessThanOrEqual(list ? (larger ? 240 : 200) : larger ? 380 : 320);
      if (list)
        expect.soft(result.count, note).toBeGreaterThanOrEqual(larger ? 4 : 5);
    }
    if (w === 1280) {
      expect.soft(result.first, note).toBeLessThanOrEqual(larger ? 280 : 240);
      const minimum = larger ? 10 : 12;
      if (result.total >= minimum)
        expect.soft(result.count, note).toBeGreaterThanOrEqual(minimum);
    }
  }
  if (process.env.LAYOUT_SHOTS) console.log(note, JSON.stringify(result));
}

async function shot(page, name, lang, layout) {
  if (process.env.LAYOUT_SHOTS)
    await page.screenshot({
      path:
        folder +
        "/" +
        name +
        "-" +
        page.viewportSize().width +
        "-" +
        lang +
        "-" +
        layout +
        ".png",
      animations: "disabled",
    });
}

for (const [user, pages] of [
  [
    "admin.cls",
    [
      ["shell", "home"],
      ["kit", "ui/workdesk-kit"],
      ["profile", "me"],
    ],
  ],
  ["suresh.k", [["list", "hr/employees?project=LVR-A"]]],
  [
    "sravani.t",
    [
      ["table", "bud/budget?project=LVR-A"],
      ["dashboard", "bud/home?project=all"],
    ],
  ],
]) {
  test("density and language · " + user, async ({ page }, info) => {
    test.setTimeout(180000);
    await signIn(page, user);
    if (info.project.name === "mobile")
      await page.setViewportSize({ width: 360, height: 740 });
    let language = "en";
    // Exercise both translations on the same permitted records without changing
    // anyone's account language or writing to a shared preference row.
    await page.route("**/api/v1/auth/me", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.data.language = language;
      await route.fulfill({ response, json: body });
    });
    for (const lang of ["en", "te"]) {
      language = lang;
      for (const [kind, path] of pages) {
        await page.goto("/?density=" + lang + kind + "#/" + path);
        await page
          .locator(rowsByKind[kind] || ".layoutPicker")
          .first()
          .waitFor();
        await page
          .locator(".setupLoading")
          .first()
          .waitFor({ state: "hidden" });
        const wasComfortable = await page
          .locator(".frame")
          .evaluate((el) => el.classList.contains("comfortable"));
        for (const layout of layouts) {
          if (kind === "profile")
            await page
              .locator(".layoutPicker input")
              .nth(layouts.indexOf(layout))
              .check();
          await dense(page, kind, layout);
          await shot(page, kind, lang, layout);
          if (kind === "list")
            await checkTargets(
              page.locator(
                ".pageHeader :is(button,select),.kitToolbar :is(input,select,button)",
              ),
              kind,
            );
          if (kind === "kit") {
            const columns = await page
              .locator(".content .stats")
              .evaluate(
                (el) =>
                  getComputedStyle(el).gridTemplateColumns.split(" ").length,
              );
            expect(columns).toBe(
              page.viewportSize().width < 768
                ? layout === "compact"
                  ? 3
                  : 2
                : 4,
            );
          }
        }
        if (kind === "profile")
          await page.locator(".layoutPicker input").first().check();
        if (kind === "shell") {
          await page
            .locator(".frame")
            .evaluate(
              (el, on) => el.classList.toggle("comfortable", on),
              wasComfortable,
            );
          if (page.viewportSize().width >= 1024)
            await page.locator("[title=Account]").click();
          else {
            await page.locator(".drawerToggle").click();
            await page
              .getByText(
                lang === "te" ? "సెట్టింగులు, లేఅవుట్" : "Settings and layout",
              )
              .click();
          }
          await page
            .getByRole("group", { name: lang === "te" ? "లేఅవుట్" : "Layout" })
            .waitFor();
          const radios = page.locator("dialog .layoutPicker input");
          await expect(radios).toHaveCount(2);
          for (const [i, layout] of layouts.entries()) {
            await radios.nth(i).check();
            await expect(page.locator(".frame")).toHaveClass(
              i ? /comfortable/ : /^(?!.*comfortable)/,
            );
            await dense(page, "picker", layout);
            await shot(page, "picker", lang, layout);
          }
          await radios.first().check();
        }
        if (kind === "table") {
          const branch = page.locator(".treeBranch").first();
          await branch.press("Enter");
          await expect(branch).toHaveAttribute("aria-expanded", "false");
          await branch.press("Space");
          await expect(branch).toHaveAttribute("aria-expanded", "true");
        }
        if (kind === "dashboard") {
          const tile = page.locator(".stats button").first();
          await expect(tile).toHaveAccessibleName(/₹276,12,00,000.00/);
          if (page.viewportSize().width < 768) {
            await tile.click();
            await expect(page.locator(".fullFigure")).toContainText(
              "₹276,12,00,000.00",
            );
          }
        }
      }
    }
  });
}

// A long list exercises the row quota even on an account with few open tasks.
// Repeat only records the signed-in user can already see, in the browser fixture.
test("full work list keeps its first screen usable", async ({ page }) => {
  await signIn(page, "admin.cls");
  if (page.viewportSize().width === 390)
    await page.setViewportSize({ width: 360, height: 740 });
  await page.route("**/api/v1/ui/home?*", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.work = body.data.work.flatMap((item) =>
      [1, 2, 3].map((i) => ({ ...item, id: item.id + "-" + i })),
    );
    await route.fulfill({ response, json: body });
  });
  await page.goto("/#/ui/workdesk-kit");
  const rows = page.locator(".worklist .workRow");
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(12);
  for (const layout of layouts) await dense(page, "kit", layout);
  const search = page.getByRole("searchbox", { name: "Search tasks" });
  await search.fill("no-such-task-123");
  await expect(rows).toHaveCount(0);
  await search.clear();
  const phone = page.viewportSize().width < 768;
  if (phone)
    await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: "Sort by name" }).click();
  await page.getByRole("button", { name: "Group by project" }).click();
  await expect(page.locator(".worklist .groupTitle")).toHaveCount(0);
  if (phone) {
    await page.keyboard.press("Escape");
    await expect(page.locator(".kitToolbar .sheetToggle")).toHaveAttribute(
      "data-active",
      "true",
    );
  }
});
