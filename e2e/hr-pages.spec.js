import { checkTargets } from "./target-size";
import { test, expect } from "@playwright/test";
import { hr } from "../src/client/modules/hr/index";
import { base, everySize } from "./admin-checks";
const routes = [
  ...hr,
  { path: "/admin/organisation?tab=Designations", label: "Organisation" },
];
test("HR routes everySize", async ({ page }) => {
  test.setTimeout(420000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const width = page.viewportSize().width;
  for (const w of width === 390 ? [360, 390] : [width]) {
    await page.setViewportSize({
      width: w,
      height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[w],
    });
    for (const { path, label } of routes) {
      await page.goto(base + path);
      await expect(page.locator("h1")).toHaveText(label);
      await page.evaluate(() => document.fonts.ready);
      for (const comfortable of [true, false]) {
        await page
          .locator(".frame")
          .evaluate(
            (el, on) => el.classList.toggle("comfortable", on),
            comfortable,
          );
        const controls = page.locator(
          ".adminView :is(button,input:not([hidden]),select,summary)",
        );
        await checkTargets(controls, path);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(w);
        expect
          .soft(
            await controls.evaluateAll((nodes) =>
              nodes
                .filter(
                  (el) => el.offsetWidth && el.scrollWidth > el.clientWidth,
                )
                .map((el) => el.outerHTML.slice(0, 100)),
            ),
            path,
          )
          .toEqual([]);
      }
      if (process.env.HR_SHOTS && w !== 768)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/21-hr/" +
            path.slice(1).replaceAll("/", "-").split("?")[0] +
            "-" +
            w +
            ".png",
          fullPage: true,
          style: ".frame{position:relative}.frame .bottom{position:absolute}",
        });
    }
  }
  expect(errors).toEqual([]);
});
import { projectSession, projectServer } from "./two-projects-fixture";
import { review } from "./hr-review";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";

test.describe("Live HR", () => {
  test.use({
    // Build and seed the isolated server outside the browser action timeout.
    baseURL: [
      async ({}, use) => {
        const fixture = await projectServer(
          parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD,
        );
        try {
          await use(fixture.base);
        } finally {
          fixture.close();
        }
      },
      { timeout: 120000 },
    ],
  });
  for (const start of [67, 73])
    everySize("HR pages " + start + " to " + (start + 5), async (page, w) => {
      for (const { id, path, label } of hr.slice(start, start + 6)) {
        if (id === 67 || id === 68 || id === 73)
          await projectSession(page, id === 67 ? "mahesh.r" : "suresh.k");
        await page.goto("/?width=" + w + "#" + path + "?project=all");
        const root = page.locator(".staffPages"),
          desk = root.locator(".entryDesk");
        await expect(root.locator("h1")).toHaveText(label);
        const recordPage = [72, 76].includes(id);
        await expect(
          desk.locator(recordPage ? ".casePicker option" : "article"),
        ).toHaveCount([74, 76].includes(id) ? 4 : 2);
        for (const code of ["LVR-A", "NH44-B"])
          await expect(desk).toContainText(code);
        await expect(desk).toContainText(
          [
            "₹1,200.00",
            "₹1,200.00",
            "Local travel",
            "Suresh K",
            "Suresh K",
            "Suresh K",
            "Suresh K",
            "Roster query",
            "Gate access",
            "Roster query",
            "Attendance review",
            "Safety review",
          ][id - 67],
        );
        const check = () =>
          review(
            page,
            w,
            path,
            ".staffPages button,.staffPages input,.staffPages select,.staffPages textarea,.staffPages summary",
          );
        if (id === 72) await expect(desk.locator(".protocol")).toBeVisible();
        await check();
        if (process.env.CASE_SHOTS)
          await page.screenshot({
            path:
              "audit-reports/fresh-ui/" +
              (start === 67 ? "046" : "047") +
              "/" +
              id +
              "-" +
              w +
              ".png",
            fullPage: true,
            style: ".frame{position:relative}.frame .bottom{position:absolute}",
          });
        if (id === 68) continue;
        if (recordPage)
          await desk.locator(".casePicker select").selectOption({ index: 1 });
        else await desk.locator(".workRow").first().click();
        await expect(desk.locator(".entryRecord")).toBeVisible();
        if ([67, 70, 71, 72, 73].includes(id))
          await expect(desk.locator(".protocol")).toBeVisible();
        await check();
        if (id === 69) {
          await desk.getByRole("button", { name: "Edit", exact: true }).click();
          await expect(desk.locator("form")).toBeVisible();
          await check();
        }
      }
    });
  test("staff submit a grievance and HR resolves it", async ({ page }) => {
    await projectSession(page, "swathi.g");
    await page.goto("/#/grievances/new?project=LVR-A");
    const desk = page.locator(".entryDesk");
    await desk.locator("[name=title]").fill("Roster change");
    await desk.locator("[name=day]").fill("2026-12-19");
    await desk.locator("[name=details]").fill("Check my shift");
    await desk.getByRole("button", { name: "Save draft" }).click();
    await desk.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(desk.locator(".status")).toHaveText("Open");
    await projectSession(page, "suresh.k");
    await page.goto("/#/grievances?project=LVR-A");
    await desk.locator(".workRow").filter({ hasText: "Roster change" }).click();
    await desk.locator("textarea").fill("Updated roster");
    await desk.getByRole("button", { name: "Resolve grievance" }).click();
    await expect(desk.locator(".status")).toHaveText("Resolved");
    await page.reload();
    await expect(desk).toContainText("Updated roster");
  });
  everySize("HR pages 61 to 66", async (page, w) => {
    await projectSession(page, "suresh.k");
    const root = page.locator(".staffPages"),
      desk = root.locator(".entryDesk");
    for (const { id, path, label } of hr.slice(61, 67)) {
      await page.goto("/?width=" + w + "#" + path + "?project=all");
      await expect(root.locator("h1")).toHaveText(label);
      await expect(desk.locator("article")).toHaveCount(id === 63 ? 6 : 2);
      for (const code of ["LVR-A", "NH44-B"])
        await expect(desk).toContainText(code);
      await expect(desk).toContainText(
        [
          "Tower C",
          "Site quality",
          "₹1,200.00",
          "Site travel",
          "Kurnool",
          "₹5,000.00",
        ][id - 61],
      );
      const check = () =>
        review(
          page,
          w,
          path,
          ".staffPages button,.staffPages input,.staffPages select,.staffPages textarea,.staffPages summary",
        );
      await check();
      if (process.env.ENTRY_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/045/" + id + "-" + w + ".png",
          fullPage: true,
          style: ".frame{position:relative}.frame .bottom{position:absolute}",
        });
      await desk.locator(".workRow").first().click();
      await expect(desk.locator(".entryRecord")).toBeVisible();
      await check();
      await desk.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(desk.locator("form")).toBeVisible();
      await check();
      await desk.getByRole("button", { name: "Cancel" }).click();
      await expect(desk.locator(".entryRecord")).toBeVisible();
    }
  });
  test("personal expense persists, opens from My Claims and goes to approval", async ({
    page,
  }) => {
    await projectSession(page, "swathi.g");
    await page.goto("/#/expenses/claim?project=LVR-A");
    const form = page.locator(".entryForm");
    await form.locator("[name=title]").fill("Train to site");
    await form.locator("[name=amount]").fill("123456.78");
    await form.locator("[name=day]").fill("2026-12-17");
    await form.locator("[name=details]").fill("Return journey");
    await form.getByRole("button", { name: "Save draft" }).click();
    await expect(page.locator(".entryRecord")).toContainText("₹1,23,456.78");
    await page.reload();
    await expect(page.locator(".entryRecord")).toContainText("Train to site");
    await page.goto("/#/expenses?project=LVR-A");
    await page
      .locator(".entryDesk .workRow")
      .filter({ hasText: "Train to site" })
      .click();
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await page.getByRole("button", { name: "Approval history" }).click();
    await expect(page.locator(".wfWaiting")).toContainText("Ramesh P");
    await expect(page.locator(".protocol")).toContainText("₹1,23,456.78");
  });
  for (const [start, title] of [
    [43, "Self service"],
    [49, "Training"],
    [55, "Performance"],
  ]) {
    everySize(
      title + " HR pages " + start + " to " + (start + 5),
      async (page, w) => {
        await projectSession(page, "suresh.k");
        const root = page.locator(".staffPages");
        for (const { id, path, label } of hr.slice(start, start + 6)) {
          await page.goto("/?width=" + w + "#" + path + "?project=all");
          await expect(root.locator("h1")).toHaveText(label);
          const desk = root.locator(".developmentDesk");
          await expect(desk.locator("article").first()).toBeVisible();
          await expect(desk).toContainText(
            [
              "W1035",
              "Employment letter",
              "08:00",
              "Emergency contact",
              "Employment letter",
              "Harish M",
              "Bridge safety",
              "Participants",
              "Rigging",
              "Advanced",
              "Completed",
              "Booked",
              "Mandatory",
              "94%",
              "88%",
              "Update progress",
              "Q4 2026",
              "Q4 2026",
            ][id - 43],
          );
          if (id === 48) {
            await expect(desk).toContainText("E1001");
            await expect(desk).not.toContainText("undefined");
          }
          if (id !== 43 && id !== 48)
            await expect(desk).toContainText("NH44-B");
          await review(
            page,
            w,
            path,
            ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
          );
          if (process.env.DEVELOPMENT_SHOTS)
            await page.screenshot({
              path:
                "audit-reports/fresh-ui/0" +
                (42 + Math.floor((id - 43) / 6)) +
                "/" +
                id +
                "-" +
                w +
                ".png",
            });
        }
      },
    );
  }
  test("employee services print, save personal requests and maintain training and performance", async ({
    page,
  }) => {
    test.setTimeout(100000);
    page.setDefaultTimeout(15000);
    await projectSession(page, "swathi.g");
    const open = (id) => page.goto("/#" + hr[id].path + "?project=LVR-A");
    const root = page.locator(".staffPages");
    const click = (name) =>
      root.getByRole("button", { name, exact: true }).first().click();
    const field = (name) =>
      root.locator(".developmentForm [name=" + name + "]");
    const fill = async (values) => {
      for (const [key, value] of Object.entries(values))
        await field(key).fill(value);
    };
    await open(43);
    await expect(root.locator(".identityCards article")).toHaveCount(8);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".cardPrint article").first()).toBeVisible();
    await expect(page.locator(".frame")).toBeHidden();
    await page.emulateMedia({ media: "screen" });
    await open(46);
    await click("New request");
    await fill({ title: "Address", value: "Site 2", details: "Relocation" });
    await click("Save draft");
    await expect(root).toContainText("Site 2");
    await click("Edit");
    await fill({ value: "Site 3" });
    await click("Save draft");
    await expect(root).toContainText("Site 3");
    await click("Submit for approval");
    await expect(root.locator(".protocol")).toContainText("Address");
    await page.reload();
    await expect(root).toContainText("Submitted");
    await open(47);
    await click("New request");
    await fill({
      title: "Service letter",
      details: "Travel",
      day: "2027-01-20",
    });
    await click("Save draft");
    await expect(root).toContainText("Service letter");
    await open(50);
    await click("Schedule session");
    await field("course").selectOption({ index: 1 });
    await fill({ details: "Hall B", day: "2026-12-15" });
    await click("Save changes");
    await expect(root).toContainText("Hall B");
    await click("Record attendance");
    await field("person").selectOption("E1001");
    await field("outcome").selectOption("Completed");
    await field("skill").selectOption("Advanced");
    await click("Save changes");
    await expect(root.locator("details")).toContainText("Harish M");
    await open(53);
    await expect(root.locator("dd").nth(1)).toHaveText("3");
    await open(58);
    await root
      .locator(".developmentDesk article")
      .filter({ hasText: "Update progress" })
      .locator(".workRow")
      .first()
      .click();
    await click("Update progress");
    await fill({ achieved: "96.5" });
    await click("Save changes");
    await expect(root).toContainText("97%");
    await open(59);
    await click("New appraisal");
    await field("person").selectOption("E1001");
    await fill({ title: "Q1 2027", details: "Quality review" });
    await click("Save draft");
    await expect(root).toContainText("Quality review");
    await click("Submit for approval");
    await expect(root.locator(".protocol")).toContainText("Q1 2027");
    await open(60);
    await expect(root).toContainText("Q1 2027");
  });
  everySize("Labour pages 37 to 42", async (page, w) => {
    await projectSession(page, "suresh.k");
    const root = page.locator(".staffPages");
    for (const { id, path, label } of hr.slice(37, 43)) {
      await page.goto("/?width=" + w + "#" + path + "?project=all");
      await expect(root.locator("h1")).toHaveText(label);
      await expect(root).toContainText(
        [
          "W1035",
          "Save worker",
          "Document checklist",
          "Krishna Labour",
          "Update licence",
          "Daily minimum",
        ][id - 37],
      );
      if ([38, 40, 42].includes(id))
        await expect(root).toContainText(
          id === 38 ? "NH-44 Bridge Package" : "NH44-B",
        );
      await review(
        page,
        w,
        path,
        ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
      );
      if (process.env.LABOUR_SHOTS)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/041/" +
            [
              "workers",
              "register",
              "worker",
              "contractors",
              "compliance",
              "wages",
            ][id - 37] +
            "-" +
            w +
            ".png",
        });
    }
  });
  test("worker registration, proof filter, contractor renewal and wage submission", async ({
    page,
  }) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(12000);
    await projectSession(page, "suresh.k");
    const root = page.locator(".staffPages");
    const click = (name) =>
      root.getByRole("button", { name, exact: true }).click();
    const fill = (name, v) => root.locator("[name=" + name + "]").fill(v);
    await page.goto("/#/labour/workers?project=NH44-B");
    const phone = page.viewportSize().width < 768;
    if (phone) await click("Filters");
    await click("Missing ID");
    if (phone) await page.keyboard.press("Escape");
    await expect(root).toContainText("4 people");
    await click("Register Worker");
    await fill("name", "New worker");
    await fill("trade", "Fitter");
    await root.locator("[name=projectId]").selectOption("NH44-B");
    await root.locator("[name=kind]").selectOption("Subcontract");
    await root.locator("[name=gang]").selectOption("Krishna Labour");
    await fill("joined", "2026-12-19");
    await click("Save worker");
    await expect(root).toContainText("Document checklist");
    await click("Edit");
    await fill("trade", "Welder");
    await click("Save changes");
    await expect(root).toContainText("Welder");
    await page.reload();
    await expect(root).toContainText("Welder");
    await page.goto("/#/hr/home?project=NH44-B");
    await page
      .locator(".expiry .workRow")
      .filter({ hasText: "Krishna Labour" })
      .click();
    await expect(root).toContainText("Krishna Labour");
    await page.goto("/#/labour/contractors?project=NH44-B");
    await root
      .locator(".workRow")
      .filter({ hasText: "Krishna Labour" })
      .click();
    await click("Update licence");
    await fill("expires", "2027-12-01");
    await click("Save licence");
    await expect(root).toContainText("2027-12-01");
    await click("View workers");
    await expect(root).toContainText("99 people");
    await projectSession(page, "swathi.g");
    await page.goto("/#/labour/wages?project=NH44-B");
    await click("New rate");
    await fill("name", "Welder");
    await fill("skill", "Skilled");
    await fill("effective", "2027-01-01");
    await fill("daily", "860.50");
    await fill("minimum", "790");
    await click("Save draft");
    await click("Edit");
    await fill("daily", "875.25");
    await click("Save draft");
    await expect(root).toContainText("875.25");
    await click("Submit for approval");
    await expect(root.locator(".protocol")).toContainText("Welder");
    await page.reload();
    await expect(root).toContainText("Submitted");
  });
  test("leave dates and saved draft", async ({ page }) => {
    await projectSession(page, "suresh.k");
    await page.goto("/#/leave/apply?project=LVR-A");
    await page.locator(".requestForm [name=person]").selectOption("E1001");
    await page.getByLabel("Leave type", { exact: true }).fill("Annual");
    await page.getByLabel("From", { exact: true }).fill("2026-12-22");
    await page.getByLabel("Until", { exact: true }).fill("2026-12-21");
    await page.getByLabel("Reason", { exact: true }).fill("Travel");
    await page.getByText("Save draft").click();
    await expect(page.getByRole("alert")).toContainText("End date");
    await page.getByLabel("Until", { exact: true }).fill("2026-12-23");
    await page.getByText("Save draft").click();
    await expect(page.locator(".requestRecord")).toContainText("Travel");
    await page.reload();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.locator("[name=reason]").fill("Annual travel");
    await page.getByText("Save draft").click();
    await expect(page.locator(".requestRecord")).toContainText("Annual travel");
    await page.getByText("Submit for approval").click();
    await expect(page.locator(".protocol")).toContainText("LEV-");
  });

  everySize("Leave pages 31 to 36", async (page, w) => {
    await projectSession(page, "suresh.k");
    const root = page.locator(".staffPages");
    for (const { id, path, label } of hr.slice(31, 37)) {
      await page.goto("/?width=" + w + "#" + path + "?project=all");
      await expect(root.locator("h1")).toHaveText(label);
      const desk = root.locator(".leaveDesk");
      await expect(desk).toContainText(
        [
          "Annual leave",
          "Kiran J",
          "Swathi G",
          "Days left",
          "Casual leave",
          "Review balances",
        ][id - 31],
      );
      if (id !== 34) await expect(desk).toContainText("NH44-B");
      await review(
        page,
        w,
        path,
        ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
      );
      if (process.env.LEAVE_SHOTS)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/040/" +
            ["my", "approvals", "calendar", "balances", "types", "year-end"][
              id - 31
            ] +
            "-" +
            w +
            ".png",
        });
    }
  });
  test("leave drilldown, calendar, rule draft and year-end submission", async ({
    page,
  }) => {
    await projectSession(page, "suresh.k");
    const desk = page.locator(".leaveDesk");
    await page.goto("/#/leave/approvals?project=LVR-A&id=HR-2");
    await expect(desk.locator(".protocol")).toContainText("LEV-");
    await page.goto("/#/leave/my?project=NH44-B");
    await desk.locator(".workRow").first().click();
    await desk.getByText("Open draft").click();
    await expect(page.locator(".requestRecord")).toContainText("E2003");
    await page.goto("/#/leave/calendar?project=all");
    await page
      .locator(".staffPages input[type=month]")
      .waitFor({ state: "attached" });
    const filters = page.locator(".staffPages .kitToolbar .sheetToggle");
    if (await filters.isVisible()) await filters.click();
    await page.locator(".staffPages input[type=month]").fill("2025-01");
    if (await filters.isVisible()) await page.keyboard.press("Escape");
    await expect(desk).toContainText("No matching records");
    await page.goto("/#/leave/types?project=LVR-A");
    await desk.getByText("New leave type").click();
    const form = page.locator(".leaveRule");
    await form.locator("[name=name]").fill("Study leave");
    await form.locator("[name=days]").fill("4.5");
    await form.getByText("Save draft").click();
    await expect(desk).toContainText("Study leave");
    await page.reload();
    await desk.locator(".workRow").filter({ hasText: "Study leave" }).click();
    await desk.getByText("Edit", { exact: true }).click();
    await form.locator("[name=cap]").fill("1.5");
    await form.getByText("Save draft").click();
    await expect(desk).toContainText("Carry-forward cap 1.5");
    await projectSession(page, "swathi.g");
    await page.goto("/#/leave/year-end?project=NH44-B&year=2026");
    await desk.getByText("Submit for approval").click();
    await desk.getByText("Confirm", { exact: true }).click();
    await expect(desk.locator(".protocol")).toContainText("NH44-B");
    await page.reload();
    await expect(desk.locator(".protocol")).toContainText("2026");
  });
  everySize("Attendance and leave pages 25 to 30", async (page, w) => {
    await projectSession(page, "suresh.k");
    const root = page.locator(".staffPages");
    for (const { id, path, label } of hr.slice(25, 31)) {
      await page.goto("/?width=" + w + "#" + path + "?project=all");
      await expect(root.locator("h1")).toHaveText(label);
      await expect(root).toContainText(
        [
          "498 records",
          "Kiran J",
          "Padma L",
          "Regularisation Request",
          "Pending requests",
          "Annual leave",
        ][id - 25],
      );
      if ([26, 27, 28, 30].includes(id))
        await expect(root.locator(".requestRows")).toContainText("NH44-B");
      if (id === 29)
        await expect(root.locator(".periodDesk article")).toHaveCount(2);
      await review(
        page,
        w,
        path,
        ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
      );
      if (process.env.REQUEST_SHOTS)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/039/" +
            [
              "daily",
              "regularisation",
              "overtime",
              "approvals",
              "period",
              "leave",
            ][id - 25] +
            "-" +
            w +
            ".png",
        });
    }
  });
  test("attendance requests persist and open approval history", async ({
    page,
  }) => {
    await projectSession(page, "suresh.k");
    for (const id of [26, 27]) {
      await page.goto("/#" + hr[id].path + "?project=NH44-B");
      const form = page.locator(".requestForm");
      await form.locator("[name=person]").selectOption("E2002");
      await form.locator("[name=start]").fill("2026-12-16");
      if (id === 26) {
        await form.locator("[name=arrival]").fill("20:05");
        await form.locator("[name=departure]").fill("05:15");
      } else await form.locator("[name=hours]").fill("1.25");
      await form.locator("[name=reason]").fill("Night inspection");
      await form.getByText("Save draft").click();
      await expect(page.locator(".requestRecord")).toContainText(
        "Night inspection",
      );
      await page.reload();
      await expect(page.locator(".requestRecord")).toContainText(
        id === 26 ? "20:05" : "1.25",
      );
    }
    await page.goto("/#/att/approvals?project=LVR-A");
    await page
      .locator(".requestRows .workRow")
      .filter({ hasText: "Kiran J" })
      .click();
    await expect(page.locator(".protocol")).toContainText("ATT-");
    await page.goto("/#/att/daily?project=LVR-A&q=E1003");
    await expect(page.locator(".punchResults")).toBeVisible();
    const filters = page.locator(".staffPages .kitToolbar .sheetToggle");
    if (await filters.isVisible()) await filters.click();
    await page.locator(".staffPages input[type=date]").fill("2026-12-17");
    if (await filters.isVisible()) await page.keyboard.press("Escape");
    await expect(page.locator(".punchResults")).toContainText("08:04");
  });
  test("period lock and reopen persist after confirmation", async ({
    page,
  }) => {
    await projectSession(page, "suresh.k");
    for (const direction of ["in", "out"]) {
      const result = await page.request.post("/api/v1/hr/kiosk", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: {
          projectId: "LVR-A",
          person: "E1004",
          day: "2026-11-06",
          direction,
          time: direction === "in" ? "08:00" : "17:00",
        },
      });
      expect(result.status()).toBe(200);
    }
    await page.goto("/#/att/lock?project=LVR-A&month=2026-11");
    const desk = page.locator(".periodDesk");
    for (const [action, state] of [
      ["Lock period", "Locked"],
      ["Reopen period", "Open"],
    ]) {
      await desk.getByRole("button", { name: action, exact: true }).click();
      await desk.getByRole("button", { name: "Confirm" }).click();
      await expect(desk.locator(".status")).toHaveText(state);
      await page.reload();
      await expect(desk.locator(".status")).toHaveText(state);
    }
  });
  async function gps(page) {
    await page.context().grantPermissions(["geolocation"]);
    await page
      .context()
      .setGeolocation({ latitude: 17.4, longitude: 78.48, accuracy: 10 });
  }
  everySize("HR designations and proof", async (page, w) => {
    await gps(page);
    await projectSession(page, "suresh.k");
    for (const [name, path, target] of [
      ["048-directory", "/hr/employees?project=LVR-A", ".peopleGrid article"],
      ["048-new", "/hr/employees/new?project=LVR-A", "input[list]"],
      [
        "048-employee",
        "/hr/employees/employee?project=LVR-A&id=E1001",
        ".facts",
      ],
      ["049-workers", "/labour/workers?project=LVR-A", ".checks button"],
      ["049-expiry", "/hr/home?project=all", "text=Driving licence"],
      ["049-punch", "/att/punch?project=LVR-A", "text=Inside site"],
      [
        "048-organisation",
        "/admin/organisation?project=all&tab=Designations",
        ".iamGrid section",
      ],
    ]) {
      if (name === "048-organisation") await projectSession(page, "admin.cls");
      await page.goto("/?width=" + w + "#" + path);
      if (name === "049-workers")
        await page.locator(".directoryRows .proofCount").first().click();
      await expect(page.locator(target).first()).toBeVisible();
      if (name === "048-employee")
        await expect(page.locator(".checks button")).toHaveCount(4);
      if (name === "048-organisation")
        await expect(page.locator(target).first()).toContainText(
          /Staff · [0-9]/,
        );
      if (name === "049-punch")
        await expect(page.locator(".punchAction:visible")).toHaveText(
          "Punch In",
        );
      await review(
        page,
        w,
        path,
        ".adminView button,.adminView input:not([hidden]),.adminView select,.adminView summary",
      );
      if (process.env.DETAIL_SHOTS) {
        const capture = (label) =>
          page.screenshot({
            path: "audit-reports/fresh-ui/21-hr/" + label + "-" + w + ".png",
          });
        if (name === "049-expiry") {
          await capture("049-home");
          if (w < 768) await page.setViewportSize({ width: w, height: 1000 });
          await page
            .locator(".expiry")
            .evaluate((el) => el.scrollIntoView({ block: "center" }));
          await capture(name);
          if (w < 768)
            await page.setViewportSize({
              width: w,
              height: w === 360 ? 740 : 844,
            });
          continue;
        }
        if (name === "048-employee") {
          await page.locator(".checks").scrollIntoViewIfNeeded();
          await capture("049-checklist");
        }
        await capture(name);
      }
    }
  });
  test("punch consent and site boundary", async ({ page }) => {
    await projectSession(page, "suresh.k");
    await gps(page);
    await page.goto("/#/att/punch?project=LVR-A");
    await expect(page.locator(".punch")).toContainText("Inside site");
    const punch = page.getByRole("button", { name: "Punch In", exact: true });
    await expect(punch).toBeVisible();
    await expect(punch).toBeDisabled();
    await page.getByRole("checkbox").check();
    await page
      .locator(".punch input[type=file]")
      .setInputFiles(
        "audit-reports/fresh-ui/step-01-login/credentials-360.png",
      );
    await expect(page.getByAltText("Selfie preview")).toBeVisible({
      timeout: 15000,
    });
    await punch.click();
    await expect(page.getByAltText("Selfie preview")).toHaveCount(0);
    await page.getByLabel("Punch site").selectOption("NH44-B");
    await expect(page.locator(".punch")).toContainText("NH-44 Bridge Package");
    await expect(page.locator(".punch")).toContainText("Outside site");
    await page.context().setOffline(true);
    await punch.click();
    await expect(page.locator(".punch")).toContainText("Waiting to sync");
    await page.context().setOffline(false);
    await expect(
      page.getByRole("button", { name: "Punch Out", exact: true }),
    ).toBeVisible();
  });

  everySize("Attendance pages 19 to 24", async (page, w) => {
    await gps(page);
    await projectSession(page, "suresh.k");
    for (const { id, path, label } of hr.slice(19, 25)) {
      await page.goto("/?width=" + w + "#" + path + "?project=all");
      const root = page.locator(".staffPages");
      await expect(root.locator("h1")).toHaveText(label);
      const list = root.locator(".punchResults");
      await expect(list).toContainText(
        [
          "Suresh K",
          "Own workers",
          "Kiran J",
          "Late arrival",
          "Present",
          "recorded days",
        ][id - 19],
      );
      if (id === 22) await expect(list).toContainText("Missing out punch");
      if (id >= 23) await expect(root).toContainText("498 records");
      await review(
        page,
        w,
        path,
        ".staffPages button,.staffPages input:not([hidden]),.staffPages select,.staffPages summary",
      );
      if (process.env.PUNCH_SHOTS)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/038/" +
            ["punch", "crew", "kiosk", "anomalies", "today", "monthly"][
              id - 19
            ] +
            "-" +
            w +
            ".png",
        });
    }
  });
  test("crew and kiosk events persist and feed the monthly register", async ({
    page,
  }) => {
    await projectSession(page, "suresh.k");
    for (const group of [true, false]) {
      await page.goto("/#" + hr[group ? 20 : 21].path + "?project=LVR-A");
      const form = page.locator(".punchEntry");
      await form
        .locator(group ? "[name=headcount]" : "[name=person]")
        .fill(group ? "16" : "E1001");
      await form.locator("[name=day]").fill("2026-12-15");
      await form.locator("[name=time]").fill("08:12");
      await form.getByText("Save punch").click();
      await expect(page.locator(".punchResults")).toContainText("2026-12-15");
      await page.reload();
      await expect(page.locator(".punchResults")).toContainText(
        group ? "16 workers" : "Harish M",
      );
    }
    await page.goto("/#/att/register?project=LVR-A&q=E1001&month=2026-12");
    await expect(page.locator(".punchResults")).toContainText(
      "2 / 2 recorded days",
    );
  });
  everySize("Onboarding and attendance pages 13 to 18", async (page, w) => {
    await projectSession(page, "suresh.k");
    const names = [
      "onboarding",
      "shifts",
      "shift-editor",
      "policies",
      "policy-editor",
      "assignment",
    ];
    for (const entry of hr.slice(13, 19)) {
      const i = entry.id - 13;
      await page.goto("/?width=" + w + "#" + entry.path + "?project=all");
      const root = page.locator(".staffPages");
      await expect(root.locator(":scope > .heading h1")).toHaveText(
        entry.label,
      );
      if (i === 0) {
        await expect(root.locator(".induction")).toContainText("ID proof");
        await expect(root.locator("[name=induction]")).toBeChecked();
        await expect(root.locator(".protocol")).toContainText("EMP-0001");
      }
      if (i === 1 || i === 3 || i === 5) {
        await expect(root.locator(".ruleList .workRow")).toHaveCount(2);
        await expect(root.locator(".ruleList")).toContainText(
          i === 1 ? "Night shift" : "Bridge roster",
        );
      }
      if (i === 2 || i === 4)
        await expect(
          root.locator(".ruleEditor input[name=name]"),
        ).toBeVisible();
      if (i === 5)
        await expect(root.locator("select[name=policyId]")).toContainText(
          "Office hours",
        );
      await review(
        page,
        w,
        entry.path,
        ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
      );
      if (process.env.ATTENDANCE_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/037/" + names[i] + "-" + w + ".png",
        });
    }
    const root = page.locator(".staffPages");
    await root.locator(".ruleEditor select").first().selectOption("NH44-B");
    await expect(root.locator("[name=policyId]")).toContainText(
      "Bridge roster",
    );
    await expect(root.locator("[name=policyId]")).not.toContainText(
      "Office hours",
    );
    await expect(root.locator("[name=employee] option")).toHaveCount(19);
  });
  test("persist onboarding, overnight shift, policy and assignment", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const root = page.locator(".staffPages");
    const click = (name) =>
      root.getByRole("button", { name, exact: true }).click();
    const field = (name) => root.locator("[name=" + name + "]");
    await projectSession(page, "suresh.k");
    await page.goto("/#/hr/onboarding?project=LVR-A");
    await field("safetyKit").check();
    const saved = page.waitForResponse(
      (r) =>
        r.url().includes("/onboarding/E1001") &&
        r.request().method() === "PUT" &&
        r.ok(),
    );
    await click("Save checklist");
    await saved;
    await page.reload();
    await expect(field("safetyKit")).toBeChecked();
    await projectSession(page, "swathi.g");
    await page.goto("/#/hr/attendance/shifts?project=LVR-A");
    await click("New shift");
    await field("name").fill("Evening crew");
    await field("start").fill("20:00");
    await field("end").fill("04:00");
    await field("breakMinutes").fill("30");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("Next day");
    await click("Edit");
    await field("breakMinutes").fill("45");
    await click("Save changes");
    await expect(root.locator(".detail")).toContainText("45 minutes break");
    await click("Submit for approval");
    await expect(root.locator(".protocol")).toContainText("Ramesh P");
    await page.goto("/#/hr/attendance/policies/policy?project=LVR-A");
    await field("name").fill("Flexible hours");
    await field("graceMinutes").fill("12");
    await field("hours").fill("7.5");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("7.5 hours minimum");
    await page.goto("/#/hr/attendance/assignment?project=LVR-A");
    await field("employee").selectOption("E1002");
    await field("policyId").selectOption({ label: "Office hours" });
    await field("effectiveFrom").fill("2027-01-10");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("Swathi G");
    await page.reload();
    await expect(root.locator(".detail")).toContainText("2027-01-10");
  });
  everySize("Recruitment pages 7 to 12", async (page, w) => {
    await projectSession(page, "suresh.k");
    const names = [
      "requisition",
      "new-requisition",
      "pipeline",
      "candidate",
      "offers",
      "offer-builder",
    ];
    for (const entry of hr.slice(7, 13)) {
      const i = entry.id - 7;
      await page.goto("/?width=" + w + "#" + entry.path + "?project=all");
      const root = page.locator(".staffPages");
      await expect(root.locator(":scope > .heading h1")).toHaveText(
        entry.label,
      );
      if (i === 0)
        await expect(root.locator(".detail")).toContainText("Site engineer");
      if (i === 1)
        await expect(root.locator("select[name=owner] option")).toHaveCount(35);
      if (i === 2 || i === 4) {
        await expect(root.locator(".workRow")).toHaveCount(i === 2 ? 4 : 2);
        await expect(root).toContainText("Uma A");
        await expect(root).toContainText("Rohit N");
      }
      if (i === 3)
        await expect(root.locator(".detail")).toContainText("Site engineer");
      if (i === 5)
        await expect(root.locator("select[name=candidate]")).toContainText(
          "Aruna S",
        );
      await review(
        page,
        w,
        entry.path,
        ".staffPages button,.staffPages input,.staffPages select,.staffPages summary",
      );
      if (process.env.HIRING_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/036/" + names[i] + "-" + w + ".png",
        });
    }
    await page.goto("/#/hr/recruitment?project=NH44-B");
    await expect(page.locator(".recruitList .workRow")).toHaveCount(2);
    await page
      .locator(".staffPages input[type=search]")
      .fill("absent candidate");
    await expect(page.locator(".staffPages")).toContainText(
      "No matching records",
    );
  });
  test("save candidate, edit offer and submit for independent approval", async ({
    page,
  }) => {
    await projectSession(page, "swathi.g");
    const root = page.locator(".staffPages");
    const click = (name) =>
      root.getByRole("button", { name, exact: true }).click();
    await page.goto("/#/hr/recruitment?project=LVR-A");
    await click("Add candidate");
    await root.locator("[name=name]").fill("Test Applicant");
    await root.locator("[name=designation]").fill("Engineer");
    await root.locator("[name=experience]").fill("3.5");
    await click("Save candidate");
    await expect(root.locator(".detail")).toContainText("Test Applicant");
    await click("Edit");
    await root.locator("[name=stage]").selectOption("Selected");
    await click("Save changes");
    await expect(root.locator(".detail")).toContainText("Selected");
    await click("New offer");
    await root.locator("[name=pay]").fill("625200.75");
    await root.locator("[name=joining]").fill("2027-05-20");
    await click("Save draft");
    await expect(root.locator(".detail")).toContainText("6,25,200.75");
    await click("Edit");
    await root.locator("[name=pay]").fill("650000");
    await click("Save changes");
    await expect(root.locator(".detail")).toContainText("6,50,000");
    await click("Submit for approval");
    await expect(root.locator(".detail")).toContainText("Ramesh P");
    await page.reload();
    await expect(root.locator(".detail")).toContainText("Submitted");
    await expect(
      root.getByRole("button", { name: "Edit", exact: true }),
    ).toHaveCount(0);
  });
  everySize("Staff pages 1 to 6", async (page, w) => {
    await projectSession(page, "suresh.k");
    const names = [
      "overview",
      "workforce",
      "directory",
      "employee",
      "new",
      "requisitions",
    ];
    const checks = [
      ".stats strong",
      ".peopleGrid article",
      ".peopleGrid article",
      ".facts",
      "input[name=name]",
      ".worklist .workRow",
    ];
    for (const entry of hr.slice(1, 7)) {
      const i = entry.id - 1;
      await page.goto(
        "/?width=" +
          w +
          "#" +
          entry.path +
          "?project=all" +
          (entry.id === 4 ? "&id=E1001" : ""),
      );
      const root = page.locator(".staffPages");
      await expect(root.locator(":scope > .heading h1")).toHaveText(
        entry.label,
      );
      await expect(root.locator(checks[i]).first()).toBeVisible();
      if (i === 0)
        await expect(root.locator(".stats strong")).toHaveText([
          "322",
          "305",
          "2",
          "0",
          "176",
          "169",
          "4",
          "0",
        ]);
      if (i === 1) await expect(root).toContainText("498 people");
      if (i === 2) await expect(root).toContainText("52 people");
      if (i === 3) await expect(root).toContainText("Harish M");
      if (i === 5)
        await expect(root.locator(".worklist .workRow")).toHaveCount(2);
      await review(
        page,
        w,
        entry.path,
        ".adminView button,.adminView input:not([hidden]),.adminView select,.adminView summary",
      );
      if (process.env.STAFF_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/035/" + names[i] + "-" + w + ".png",
        });
    }
    await page.locator(".worklist .workRow").last().click();
    await expect(page.locator(".detail:visible")).toContainText("Surveyor");
    await page
      .locator(".detail:visible")
      .getByRole("button", { name: "Open", exact: true })
      .click();
    await expect(page.locator(".detail:visible")).toContainText("Road works");
    await page.goto("/#/hr/employees?project=NH44-B");
    await expect(page.locator(".staffPages")).toContainText("18 people");
    await page.getByLabel("Search people").fill("nobody in the list");
    await expect(page.locator(".staffPages")).toContainText(
      "No matching people",
    );
  });
  test("designation picker, directory, proof sheet and saved staff", async ({
    page,
  }) => {
    await projectSession(page, "suresh.k");
    await page.goto("/#/hr/employees?project=LVR-A");
    const phone = page.viewportSize().width < 768;
    if (phone) await page.getByRole("button", { name: "Filters" }).click();
    await page.getByLabel("Designation", { exact: true }).selectOption("SE");
    await expect(page.locator(".peopleGrid article").first()).toContainText(
      "Site engineer",
    );
    await page.getByText("Group by designation").click();
    if (phone) await page.keyboard.press("Escape");
    await expect(page.locator("section h2").first()).toHaveText(
      "Site engineer",
    );
    await page.getByRole("button", { name: "Add staff", exact: true }).click();
    await expect(page.getByText(/No designation:/)).toBeVisible();
    await page.getByLabel("Full name").fill("Sample person");
    await page.locator("input[list]").fill("SE");
    await expect(page.getByLabel("Grade")).toHaveValue("G4");
    await page.getByText("Save employee").click();
    await expect(page.locator(".checks button")).toHaveCount(4);
    await page.locator(".checks button").first().click();
    await expect(page.locator("dialog")).toContainText(
      "Sample person · ID proof",
    );
    await page
      .locator("dialog input[type=file]")
      .first()
      .setInputFiles(
        "audit-reports/fresh-ui/step-01-login/credentials-360.png",
      );
    await page.getByText("Add document").click();
    await expect(page.locator(".checks button").first()).toContainText(
      "Pending",
    );
    await page.reload();
    await expect(page.locator(".checks button").first()).toContainText(
      "Pending",
    );
    const url = page.url();
    await projectSession(page, "swathi.g");
    await page.goto(url);
    await page
      .locator("summary")
      .filter({ hasText: "Pending verification" })
      .click();
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.locator(".checks button").first()).toContainText(
      "Verified",
    );
  });
});
