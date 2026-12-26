import { zip } from "../src/client/platform/print/toXlsx";
import { test, expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { reviewProjects } from "./proj-review";
import { projectPages } from "../src/shared/projectPages";
usePersonalServer();
everySize("Projects pages 1 to 12", async (page, w) => {
  test.setTimeout(400000);
  page.setDefaultTimeout(10000);
  await projectSession(page, "sravani.t");
  const container = page.locator(".projPage");
  for (const { path, key, label } of projectPages.slice(1, 13)) {
    await page.goto("/#" + path + "?project=all");
    await expect(container.locator("h1")).toHaveText(label);
    const records = container.locator(".workRow,article,.projCard");
    await expect(records.first()).toBeVisible();
    await expect(container).not.toContainText("Service unavailable");
    await reviewProjects(page, w, key);
    if (
      [
        "projects",
        "baseline-packs",
        "work-packages",
        "wbs",
        "locations",
        "versions",
      ].includes(key)
    ) {
      await records.first().click();
      await expect(container.locator("article").first()).toBeVisible();
      await reviewProjects(page, w);
    }
  }
  const form = container.locator("form");
  await page.goto("/#/proj/from-award?project=LVR-A");
  await container.locator(".workRow").first().click();
  await container.getByRole("button", { name: "Set up project" }).click();
  await expect(form.locator("[name=sourceId]")).not.toHaveValue("");
  await form.getByRole("button", { name: "Continue" }).click();
  await expect(form.locator("[name=done]")).toHaveValue("62");
  await reviewProjects(page, w, "setup-progress");
  await form.getByText("Save draft", { exact: true }).click();
  await expect(container.locator("article")).toContainText("Draft");
  await page.goto("/#/proj/locations?project=NH44-B");
  await container.getByRole("button", { name: "New", exact: true }).click();
  await form.locator("[name=title]").fill("Casting yard " + w);
  await form.getByText("Save", { exact: true }).click();
  await expect(container.locator("article")).toContainText("Casting yard " + w);
  await container.getByRole("button", { name: "Edit", exact: true }).click();
  await form.locator("[name=title]").fill("Casting yard east " + w);
  await form.getByText("Save", { exact: true }).click();
  await expect(container.locator("article")).toContainText(
    "Casting yard east " + w,
  );
  await page.goto("/#/proj/work-packages?project=LVR-A");
  await container.getByRole("button", { name: "New", exact: true }).click();
  await form.locator("[name=title]").fill("Block B package " + w);
  await form.locator("[name=description]").fill("Inspect slab");
  await form.locator("[name=wbsId]").selectOption({ label: "Tower B" });
  await form.locator("[name=siteId]").selectOption({ index: 1 });
  await reviewProjects(page, w, "package-form");
  await form.getByText("Save draft").click();
  await expect(container.locator("article")).toContainText("LVR-TB-11");
  await container.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(container.locator("article")).toContainText("Submitted");
  const address = page.url();
  for (const [user, state] of [
    ["ramesh.p", "Project Director"],
    ["mahesh.r", "Approved"],
  ]) {
    await projectSession(page, user);
    await page.goto(address);
    await container
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect(container.locator("article")).toContainText(state);
  }
  await projectSession(page, "lakshmi.k");
  await page.goto("/#/proj/versions?project=LVR-A");
  await container.getByRole("button", { name: "New", exact: true }).click();
  await form.locator("[name=title]").fill("Revised quantities " + w);
  await form.locator("[name=description]").fill("Tower B changes");
  await form.locator("[name=wbs0]").selectOption({ label: "Tower B" });
  await form.locator("[name=rate0]").fill("12345.67");
  await reviewProjects(page, w, "boq-form");
  await form.getByText("Save draft").click();
  await expect(container.locator("article")).toContainText("₹12,345.67");
});

everySize("Projects pages 13 to 24", async (page, w) => {
  test.setTimeout(400000);
  page.setDefaultTimeout(11000);
  const root = page.locator(".projPage");
  const goto = (key, scope = "all") =>
    page.goto("/#/proj/" + key + "?project=" + scope);
  const button = (name) => root.getByRole("button", { name, exact: true });
  const firstBatch = new Set([
    ...projectPages.slice(13, 19).map((p) => p.key),
    "import-preview",
    "location-report",
  ]);
  const capture = (key) =>
    reviewProjects(page, w, key, firstBatch.has(key) ? "114" : "115");
  await projectSession(page, "lakshmi.k");
  for (const { key, label } of projectPages.slice(13, 25)) {
    if (key === "team") await projectSession(page, "sravani.t");
    await goto(key);
    await expect(root.locator("h1")).toHaveText(label);
    await expect(
      root.locator(".workRow,article:visible,.projEditor").first(),
    ).toBeVisible();
    await expect(root).not.toContainText("Service unavailable");
    await capture(key);
    if (key === "boq-reports") {
      const groups = root.locator(".compareLine");
      // The second phone width shares the mapped draft submitted at 360 px.
      if (w === 390) {
        await expect(root.locator("article h2")).toHaveText("December BOQ 360");
        await button("Location").click();
        await expect(groups).toHaveCount(1);
        await expect(groups).toContainText("₹51,253.13");
      }
      // BOQ-0005 also contains three electrical items without a site.
      await root
        .getByRole("combobox", { name: "BOQ Versions", exact: true })
        .selectOption({ label: "BOQ-0005 · Approved" });
      await expect(root.locator("article")).toContainText("BOQ-0005");
      await button("Location").click();
      await expect(groups).toHaveCount(2);
      await expect(groups.filter({ hasText: "Lakeview site" })).toHaveCount(1);
      await expect(groups.filter({ hasText: "Unmapped" })).toContainText(
        "₹58,08,000",
      );
      await capture("location-report");
      if (w === 1280)
        for (const [name, ext] of [
          ["PDF", "pdf"],
          ["Excel", "xlsx"],
        ]) {
          const [file] = await Promise.all([
            page.waitForEvent("download", { timeout: 45000 }),
            button(name).click(),
          ]);
          expect(await file.failure()).toBeNull();
          if (process.env.PROJ_SHOTS)
            await file.saveAs(process.env.PROJ_SHOTS + "/boq." + ext);
        }
    }
    if (
      ["team", "stakeholders", "meetings", "action-tracker", "risks"].includes(
        key,
      )
    ) {
      await root.locator(".workRow").first().click();
      if (w >= 1024) await root.locator(".projPreview button").click();
      await expect(root.locator("article h2")).toBeVisible();
      await capture("");
    }
  }
  await goto("risk-dashboard");
  await root.locator(".riskMetrics button").nth(2).click();
  // The 390 px pass shares the risk created at 360 px. Match the live metric.
  const high = Number(
    await root.locator(".riskMetrics button strong").nth(2).textContent(),
  );
  await expect(root.locator(".workRow")).toHaveCount(high);
  await expect(
    root.locator(".workRow").filter({ hasText: "R-05" }),
  ).toBeVisible();
  await expect(
    root.locator(".workRow").filter({ hasText: "O-01" }),
  ).toHaveCount(0);
  await goto("meeting", "LVR-A");
  await button("Assign action").click();
  const form = root.locator(".projEditor");
  await expect(form.locator("[name=sourceId]")).not.toHaveValue("");
  await form.locator("[name=title]").fill("Check lift clearances " + w);
  await form.locator("[name=description]").fill("Verify pit levels");
  await form.locator("[name=ownerId]").selectOption("CLS:kiran.j");
  await capture("assign-action");
  await button("Save draft").click();
  await expect(root.locator("article")).toContainText(
    "Check lift clearances " + w,
  );
  await button("Submit").click();
  await expect(root.locator("article")).toContainText("Submitted");
  await goto("risks", "LVR-A");
  await button("New").click();
  await form.locator("[name=title]").fill("Supply lead time " + w);
  await form.locator("[name=description]").fill("Review supplier availability");
  await form.locator("[name=category]").fill("Procurement");
  await form.locator("[name=response]").fill("Reserve production slot");
  await form.locator("[name=likelihood]").fill("4");
  await form.locator("[name=impact]").fill("5");
  await form.locator("[name=ownerId]").selectOption("CLS:kiran.j");
  await capture("risk-form");
  await button("Save draft").click();
  await expect(root.locator("article")).toContainText("Score20");
  await projectSession(page, "lakshmi.k");
  await goto("boq-import", "LVR-A");
  await form.locator("[name=title]").fill("December BOQ " + w);
  await form.locator("[name=description]").fill("Concrete and shuttering");
  const paste = form.locator("textarea");
  await paste.fill("Unknown,m³,25,4100");
  await button("Check rows").click();
  await expect(form.getByRole("alert")).toHaveText("Unknown WBS");
  if (w === 1280) {
    const sheet = zip({
      "xl/worksheets/sheet1.xml":
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Tower A</t></is></c><c r="B1" t="inlineStr"><is><t>m³</t></is></c><c r="C1"><v>12.500</v></c><c r="D1"><v>4100.25</v></c></row></sheetData></worksheet>',
    });
    await form.locator("input[type=file]").setInputFiles({
      name: "rows.xlsx",
      mimeType: sheet.type,
      buffer: Buffer.from(await sheet.arrayBuffer()),
    });
    await expect(paste).toHaveValue(/Tower A/);
  } else await paste.fill("Tower A,m³,12.500,4100.25");
  await button("Check rows").click();
  await expect(form).toContainText("₹51,253.13");
  await capture("import-preview");
  await button("Save draft").click();
  await expect(root.locator("article")).toContainText("December BOQ " + w);
  await root
    .locator("article")
    .getByText("WBS and Location Mapping", { exact: true })
    .click();
  await form
    .locator("select")
    .first()
    .selectOption({ label: "LVR-A.02 · Tower B" });
  await form.locator("[name=site0]").selectOption({ index: 1 });
  await button("Save mapping").click();
  await expect(root.locator("article")).toContainText("LVR-TB-11");
  await expect(root.locator("article")).toContainText("₹51,253.13");
  await button("Submit").click();
  await expect(root.locator("article")).toContainText("Submitted");
});

everySize(
  "Projects pages 25 to 31",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const root = page.locator(".projPage");
    for (const { key, label, path } of projectPages.slice(25, 32)) {
      await page.goto("/#" + path + "?project=all");
      await expect(root.locator("h1")).toHaveText(label);
      await expect(root.locator(".workRow,article").first()).toBeVisible();
      await expect(root).not.toContainText("Service unavailable");
      await reviewProjects(page, w, "116-" + key);
      if (key === "map") await expect(root.getByRole("img")).toHaveCount(2);
      if (key === "strip-chart")
        await expect(root.locator("progress")).toHaveCount(4);
    }
    await page.goto("/#/proj/issues?project=LVR-A");
    await root.getByRole("button", { name: "New", exact: true }).click();
    for (const [key, value] of Object.entries({
      title: "Lift inspection " + w,
      category: "Quality",
      description: "Verify shaft opening",
    }))
      await root.locator("[name=" + key + "]").fill(value);
    await root.locator("[name=ownerId]").selectOption("CLS:ramesh.p");
    await root.getByText("Save draft", { exact: true }).click();
    await expect(root.locator("article")).toContainText("Lift inspection " + w);
    await reviewProjects(page, w);
  },
  420000,
);
