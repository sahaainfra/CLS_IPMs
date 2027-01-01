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
  const screen = typeof kind === "object" ? kind : null;
  const { selector, figures } = screen
    ? layoutMetric(screen)
    : { selector: rowsByKind[kind], figures: kind !== "list" };
  if (screen?.module === "auth") {
    await page.evaluate(
      (value) => (document.documentElement.dataset.layout = value),
      layout,
    );
  } else {
    await page
      .locator(".frame")
      .evaluate((el, on) => el.classList.toggle("comfortable", on), larger);
  }
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(
    ({ selector }) => {
      window.scrollTo(0, 0);
      const shown = (e) => e.checkVisibility() && e.clientWidth > 0;
      const problems = [
        ...document.querySelectorAll(
          "button, .status, .chips > *, [role=tab], h1, h2, .pageTitle, .plantOps:has(.plantBoard) > .downloads, .payGrid .downloads, .mdmReports .registerRow .downloads, .rmcEntry .phoneAction, .rmcEntry .phoneAction .chips",
        ),
      ]
        .filter(
          (e) =>
            shown(e) &&
            e.scrollWidth > e.clientWidth &&
            // The one-line page title may end in an ellipsis, with its whole
            // words in the tooltip.
            !(
              e.matches(".deskHeader h1") &&
              e.closest("[title]")?.title === e.textContent
            ),
        )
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
    { selector },
  );
  const w = page.viewportSize().width;
  const note = [screen?.name ?? kind, w, layout, page.url()].join(" ");
  expect.soft(result.width, note).toBeLessThanOrEqual(w);
  expect.soft(result.problems, note).toEqual([]);
  if (selector) {
    if (w === 360) {
      const list = !figures;
      expect
        .soft(result.first, note)
        .toBeLessThanOrEqual(list ? (larger ? 240 : 200) : larger ? 380 : 320);
      if (list) {
        const minimum = larger ? 4 : 5;
        if (!screen || result.total >= minimum)
          expect.soft(result.count, note).toBeGreaterThanOrEqual(minimum);
      }
    }
    if (w === 1280) {
      expect.soft(result.first, note).toBeLessThanOrEqual(larger ? 280 : 240);
      const minimum = larger ? 10 : 12;
      if (result.total >= minimum)
        expect.soft(result.count, note).toBeGreaterThanOrEqual(minimum);
    }
  }
  if (process.env.LAYOUT_SHOTS) console.log(note, JSON.stringify(result));
  return result;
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
            await page.getByTitle(say(lang, "Account"), { exact: true }).click();
          else {
            await page.locator(".drawerToggle").click();
            await page
              .getByText(
                lang === "te" ? say("te", "Settings and layout") : "Settings and layout",
              )
              .click();
          }
          await page
            .getByRole("group", { name: lang === "te" ? say("te", "Layout") : "Layout" })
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

// These cases use the authenticated navigation and records. Language changes
// apply only to the browser response and never write the demo accounts.
import { layoutGroups, layoutMetric as metricB } from "./layout-pages";
import { say } from "../src/shared/words/say.js";
import { groupsC, addressC, metricC } from "./layout-c";
import { groupsD, addressD, metricD, openD } from "./layout-d";
const metricsBySuite = { "LAY-C": metricC, "LAY-D": metricD };
const layoutMetric = (screen) =>
  (metricsBySuite[screen.suite] ?? metricB)(screen);
async function visitLayout(page, screen, lang, width, pending) {
  const { path, module, name, state } = screen;
  if (state === "error")
    await page.route("**/api/v1/hr/employees**", (r) =>
      r.fulfill({ status: 503, json: { message: "Unavailable" } }),
    );
  if (state === "unavailable")
    await page.route("**/api/v1/plant/equipment?*", (r) =>
      r.fulfill({ status: 503, json: { message: "Unavailable" } }),
    );
  const base = "/?layout=" + lang + width + (state ? name : "");
  const query =
    module === "auth"
      ? ""
      : "?project=all" +
        (state === "designation" ? "&tab=Designations" : "") +
        // A payroll page opens at the month of the clock. The demo was paid up to December.
        (module === "pay" && !path.endsWith("/home") ? "&month=2026-12" : "");
  const destination =
    screen.suite === "LAY-C"
      ? await addressC(page, screen)
      : screen.suite === "LAY-D"
        ? addressD(screen)
        : path + query;
  await page.goto(base + "#" + destination);
  await page
    .locator(module === "auth" ? "main article" : ".frame .content")
    .waitFor();
  const root = page.locator(module === "auth" ? "main" : ".content");
  if (screen.suite === "LAY-D") await openD(page, screen);
  if (path === "/home") await root.locator(".monthClose").waitFor();
  const { selector } = layoutMetric(screen);
  if (selector)
    await root
      .locator(selector)
      .filter({ visible: true })
      .first()
      .waitFor({ timeout: 15000 });
  if (!selector || screen.suite) {
    // A hash change can leave the preceding view painted until its successor loads.
    await expect
      .poll(
        async () => {
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => resolve(null)),
                ),
              ),
          );
          return pending.size;
        },
        { timeout: 15000 },
      )
      .toBe(0);
  }
  await root
    .locator(
      ".skeleton:visible,.setupLoading:visible,.paySkeleton:visible,.setupSkeleton:visible,.iamLoading:visible",
    )
    .first()
    .waitFor({ state: "hidden" });
  if (state === "error")
    await page.locator(".staffPages [role=alert]").first().waitFor();
  if (state === "filter-sheet" || state === "no-results") {
    const list = root.locator(".masterList");
    await list.locator(".workRow").first().waitFor();
    if (state === "filter-sheet") {
      await list.locator(".kitToolbar .sheetToggle").click();
      await expect(list.locator("dialog[open] .typeStrip")).toBeVisible();
    } else {
      await list.getByRole("searchbox").fill("absent-machine-007");
      await expect(list.locator(".workRow")).toHaveCount(0);
      await expect(list.locator(".plantRows p")).toBeVisible();
    }
  }
  if (state === "empty") {
    await page.locator(".directoryRows article").first().waitFor();
    await page.locator(".kitToolbar input").fill("no-such-person-676767");
    await expect(page.locator(".directoryRows article")).toHaveCount(0);
  }
  if (state === "proofs") {
    await page.locator(".directoryRows .proofCount").first().click();
    await expect(page.locator("dialog[open] .checks button")).toHaveCount(4);
  }
  if (state === "filters") {
    await page.locator(".directoryRows article").first().waitFor();
    if (width < 768) await page.locator(".kitToolbar .sheetToggle").click();
    await expect(page.locator(".kitToolbar select").first()).toBeVisible();
  }
  if (["menu", "search", "capture", "notifications"].includes(state)) {
    await page.locator(".homeList .workRow").first().waitFor();
    if (state === "menu") {
      if (width < 1024) await page.locator(".drawerToggle").click();
      else await page.locator(".rail").waitFor();
    } else if (state === "search") await page.keyboard.press("Control+k");
    else if (state === "capture") await page.locator(".tools .capture").click();
    else
      await page
        .locator(
          state === "capture"
            ? ".tools .capture"
            : `.tools [aria-label="${say(lang, "Notifications")}"]`,
        )
        .click();
    if (state !== "menu" || width < 1024)
      await page.locator("dialog[open]").waitFor();
  }
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
      ),
  );
}
for (const [i, group] of [...layoutGroups, ...groupsC, ...groupsD].entries()) {
  const suite = group[0].suite || "LAY-B";
  const prefix = suite.replace("-", "_");
  const capture = process.env[prefix + "_SHOTS"];
  const metrics = process.env[prefix + "_METRICS"];
  const { module, user } = group[0];
  test(
    suite + " " + module + " " + (i + 1) + " · " + group[0].name,
    async ({ page }, info) => {
      test.setTimeout(300000);
      if (user) await signIn(page, user);
      // The first Month Close visit creates the demo period. Include its
      // tasks and banner on Home even on a fresh, isolated project database.
      if (group.some((screen) => screen.path === "/home")) {
        await page.goto("/#/mis-close?project=all");
        await page.locator(".tiles > *").first().waitFor();
      }
      let language = "en";
      await page.route("**/api/v1/auth/me", async (route) => {
        const response = await route.fetch();
        if (!user) return route.fulfill({ response });
        const json = await response.json();
        json.data.language = language;
        await route.fulfill({ response, json });
      });
      const errors = [];
      const pending = new Set();
      page.on("request", (request) => {
        if (["fetch", "xhr", "script"].includes(request.resourceType()))
          pending.add(request);
      });
      for (const event of ["requestfinished", "requestfailed"])
        page.on(event, (request) => pending.delete(request));
      page.on("pageerror", (e) => errors.push(e.message));
      for (const width of info.project.name === "mobile"
        ? [360, 390]
        : [page.viewportSize().width]) {
        await page.setViewportSize({
          width,
          height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[width],
        });
        for (const lang of ["en", "te", "hi"]) {
          language = lang;
          if (!user) {
            await page.goto("/?auth-layout=" + lang + width);
            await page.locator(`main nav button[lang="${lang}"]`).click();
            await expect(page.locator("html")).toHaveAttribute("lang", lang);
          }
          for (const screen of group) {
            await test.step(
              screen.name + " " + lang + " " + width,
              async () => {
                await visitLayout(page, screen, lang, width, pending);
                // Telugu must use the bundled font with its own bold weights,
                // never whatever font the device happens to have.
                const teluguFonts = () =>
                  page.evaluate(async () => {
                    await document.fonts.ready;
                    return [...document.fonts]
                      .filter((f) => f.status === "loaded")
                      .map((f) => f.family.replaceAll('"', "") + " " + f.weight)
                      .filter((f) => f.startsWith("Noto Sans Telugu"));
                  });
                if (lang === "te") {
                  // Weights load one by one as the page first uses them.
                  await expect
                    .poll(teluguFonts, { message: screen.name })
                    .toContain("Noto Sans Telugu 400");
                  // A page may have only 600 or only 700 Telugu headings.
                  await expect
                    .poll(async () => (await teluguFonts()).length, {
                      message: screen.name,
                    })
                    .toBeGreaterThan(1);
                }
                if (suite !== "LAY-B") {
                  await expect(
                    page.locator(".content .pageHeader:visible").first(),
                    screen.path,
                  ).toBeVisible();
                  if (screen.state !== "unavailable")
                    await expect(page.locator(".content")).not.toContainText(
                      /Record or page unavailable|Access denied|Try again/,
                    );
                }
                for (const layout of layouts) {
                  const result = await dense(page, screen, layout);
                  if (capture || metrics)
                    console.log(
                      suite,
                      JSON.stringify({
                        name: screen.name,
                        width,
                        lang,
                        layout,
                        ...result,
                      }),
                    );
                  if (capture)
                    await page.screenshot({
                      path: [
                        "audit-reports/fresh-ui/" + suite,
                        module,
                        [screen.name, width, lang, layout].join("-") + ".png",
                      ].join("/"),
                      animations: "disabled",
                    });
                }
                if (screen.state === "unavailable")
                  await page.unroute("**/api/v1/plant/equipment?*");
                if (screen.state === "filter-sheet") {
                  await page.keyboard.press("Escape");
                  await expect(
                    page.locator(".masterList dialog[open]"),
                  ).toHaveCount(0);
                }
                if (screen.state === "error")
                  await page.unroute("**/api/v1/hr/employees**");
                await page
                  .locator(".frame")
                  .evaluateAll((nodes) =>
                    nodes.forEach((el) => el.classList.remove("comfortable")),
                  );
              },
            );
          }
        }
      }
      expect(errors).toEqual([]);
    },
  );
}
