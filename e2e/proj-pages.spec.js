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
