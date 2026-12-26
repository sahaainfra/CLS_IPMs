import { say } from "../src/shared/words/say.js";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { openingColumns } from "../src/shared/subcontracts";
import { toWorkbook } from "../src/client/platform/print/toXlsx";
let code,
  batch = 0;
const sessions = {};
test.use({ actionTimeout: 15000 });
usePersonalServer(undefined, undefined, (m) => (code = m.code));
const root = ".subPage",
  path = "/#/ctr/opening-work-orders?project=LVR-A",
  options = "/#/ctr/settings/options?project=LVR-A";
everySize("Work orders placed before the ERP", async (page, w) => {
  const m = page.locator(root);
  const as = async (who, to = path) => {
    // Nothing of the last person is still on its way.
    await page.goto("about:blank");
    await page.context().clearCookies();
    if (sessions[who]) await page.context().addCookies(sessions[who]);
    else {
      await projectSession(page, who, () => code);
      sessions[who] = await page.context().cookies();
    }
    await page.goto(to);
    await page.reload();
  };
  const shot = (name) =>
    page.screenshot({
      path: "audit-reports/fresh-ui/17-subcontracts/" + name + "-" + w + ".png",
      fullPage: true,
    });
  await as("rajesh.b");
  const first = m.locator(".treeRow").filter({ hasText: "WOP-0001" });
  await expect(first).toContainText("₹52,77,300.00");
  await expect(first).toContainText("Approved");
  await review(page, w, "", root);
  await shot("opening-work-orders");
  const start = m.getByRole("button", { name: "Import work orders" });
  if (w < 768) {
    // The file is prepared at a desk.
    await expect(start).toHaveCount(0);
    await expect(m.locator("input[type=file]")).toHaveCount(0);
    await first.getByRole("button").click();
    await expect(m).toContainText("₹2,10,96,800.00");
    await expect(m).toContainText("₹7,90,975.00");
  } else {
    await start.click();
    await review(page, w, "", root);
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      m.getByRole("button", { name: "Download template" }).click(),
    ]);
    const head = openingColumns.map(([, label]) => label),
      columns = head.map((label) => ({ label, type: "" }));
    expect(
      (await readFile(await file.path())).equals(
        Buffer.concat(toWorkbook([{ name: "Work orders", columns, rows: [] }])),
      ),
    ).toBe(true);
    // The comfortable run of the same size takes the next number.
    const number = "PAPER-" + w + "-" + ++batch;
    const line = (more) => {
      const row = {
        "Subcontractor code": "BHC",
        "Work order number": number,
        "Work order date": "01-09-2026",
        Type: "Item rate",
        Work: "Kerb laying",
        "WBS code": "LVR-A.03.004",
        Unit: "m³",
        Quantity: 10,
        "Rate in rupees": 1000,
        "Quantity certified to date": 4,
        "Retention held": 200,
        ...more,
      };
      return head.map((label) => row[label] ?? "");
    };
    const name = test.info().outputPath("orders.xlsx");
    await writeFile(
      name,
      toWorkbook([
        {
          name: "Work orders",
          columns,
          rows: [
            line(),
            line({
              Work: "Painting of kerbs",
              "Quantity certified to date": 11,
            }),
          ],
        },
      ]),
    );
    await m.locator("input[type=file]").setInputFiles(name);
    const rows = m.locator(".subRead tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("₹10,000.00");
    await expect(rows.nth(0)).toContainText("OK");
    await expect(rows.nth(1)).toContainText("Certified more than ordered");
    await expect(m.getByRole("status")).toContainText("1 left out");
    await expect(m.locator(".subOrders tbody tr")).toContainText("₹6,000.00");
    await review(page, w, "", root);
    await shot("opening-work-orders-import");
    await m.getByRole("button", { name: "Import", exact: true }).click();
    await expect(m.locator("h1").first()).toContainText("WOP-");
    await expect(m).toContainText("Waiting for approval");
  }
  await expect(m.locator(".protocol")).toContainText("Anil M");
  await expect(m.locator(".protocol")).toContainText("Lakshmi V");
  await expect(m.locator(".protocol")).toContainText("Mahesh R");
  await review(page, w, "", root);
  await shot("opening-work-order");
  if (w === 360 || w === 1280) {
    await inTelugu(page);
    await page.goto(path);
    await page.reload();
    await expect(m.locator("h1")).toHaveText(say("te", "Work orders placed before the ERP"));
    await review(page, w, "", root);
    await page.goto(options);
    await page.reload();
    await expect(m.locator("h1")).toHaveText(say("te", "Options and taxes"));
    await review(page, w, "", root);
    await shot("options-te");
    await page.unroute("**/api/v1/auth/me");
    // Without the right there is no page.
    await as("naresh.p");
    await expect(page.locator(root)).toHaveCount(0);
  }
});
everySize("Subcontract options and taxes", async (page, w) => {
  const m = page.locator(root),
    sheet = page.locator("dialog.kitSheet[open]");
  const as = async (who) => {
    // Nothing of the last person is still on its way.
    await page.goto("about:blank");
    await page.context().clearCookies();
    if (sessions[who]) await page.context().addCookies(sessions[who]);
    else {
      await projectSession(page, who, () => code);
      sessions[who] = await page.context().cookies();
    }
    await page.goto(options);
    await page.reload();
  };
  const shot = (name) =>
    page.screenshot({
      path: "audit-reports/fresh-ui/17-subcontracts/" + name + "-" + w + ".png",
      fullPage: true,
    });
  await as("anil.m");
  const row = m
    .locator(".subValues li")
    .filter({ hasText: "Safety penalties taken from the bill" });
  await expect(m.locator(".subValues > li")).toHaveCount(14);
  await review(page, w, "", root);
  await shot("options");
  await row.getByRole("button", { name: "Change" }).click();
  await review(page, w, "", "dialog.kitSheet[open]");
  await sheet.getByLabel("Value").selectOption("off");
  await sheet.getByRole("textbox", { name: "Reason" }).fill("Not used here");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(row).toContainText("This project Off");
  await row.getByRole("button", { name: "Change" }).click();
  await sheet.getByRole("textbox", { name: "Reason" }).fill("Used again");
  await sheet.getByRole("button", { name: "Follow the company" }).click();
  await expect(row).not.toContainText("This project Off");
  // Taxes belong to Finance.
  await m.getByRole("button", { name: "Taxes and levies" }).click();
  await expect(m.locator("[data-line=TDS]")).toContainText("1 % / 2 %");
  await expect(m.getByRole("button", { name: "Add levy" })).toHaveCount(0);
  await as("lakshmi.v");
  await m.getByRole("button", { name: "Taxes and levies" }).click();
  await expect(m.locator("[data-line=GST]")).toContainText(
    "Confirm with the tax adviser",
  );
  await review(page, w, "", root);
  await shot("taxes");
  const name = "Levy " + w + " " + ++batch;
  await m.getByRole("button", { name: "Add levy" }).click();
  await review(page, w, "", "dialog.kitSheet[open]");
  await shot("add-levy");
  await sheet.getByLabel("Name").fill(name);
  await sheet.getByLabel("Rate (%)").fill("0.25");
  await sheet.getByRole("textbox", { name: "Reason" }).fill("State order");
  await sheet.getByRole("button", { name: "Add levy" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(m.locator(".subValues > li", { hasText: name })).toContainText(
    "0.25 %",
  );
  await m.getByRole("button", { name: "Settings" }).click();
  await expect(m).toContainText("₹25,00,000.00");
  await review(page, w, "", root);
  await shot("settings");
});
