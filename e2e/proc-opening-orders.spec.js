import { say } from "../src/shared/words/say.js";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { openingColumns } from "../src/shared/procurement";
import { toWorkbook } from "../src/client/platform/print/toXlsx";
let code;
const sessions = {};
test.use({ actionTimeout: 15000 });
usePersonalServer(undefined, undefined, (m) => (code = m.code));
const root = ".procPage",
  path = "/#/proc/opening-orders?project=LVR-A";
everySize("Orders placed before the ERP", async (page, w) => {
  const m = page.locator(root);
  const as = async (who) => {
    // Leave the page first, or its open requests lose their session.
    await page.goto("about:blank");
    await page.context().clearCookies();
    if (sessions[who]) await page.context().addCookies(sessions[who]);
    else {
      await projectSession(page, who, () => code);
      sessions[who] = await page.context().cookies();
    }
    await page.goto(path);
    await page.reload();
  };
  const shot = (name) =>
    page.screenshot({
      path: "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
      fullPage: true,
    });
  await as("rajesh.b");
  const first = m.locator(".treeRow").filter({ hasText: "OPN-0001" });
  await expect(first).toContainText("₹14,18,00,100.00");
  await expect(first).toContainText("Approved");
  await review(page, w, "", root);
  await shot("opening-orders");
  const start = m.getByRole("button", { name: "Import orders" });
  if (w < 768) {
    // The file is prepared at a desk.
    await expect(start).toHaveCount(0);
    await expect(m.locator("input[type=file]")).toHaveCount(0);
  } else {
    await start.click();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      m.getByRole("button", { name: "Download the template" }).click(),
    ]);
    const head = openingColumns.map(([, label]) => label);
    const blank = toWorkbook([
      {
        name: "Orders",
        columns: head.map((label) => ({ label, type: "" })),
        rows: [],
      },
    ]);
    expect(
      (await readFile(await file.path())).equals(Buffer.concat(blank)),
    ).toBe(true);
    const name = test.info().outputPath("orders.xlsx");
    const item = (
      await (
        await page.request.get("/api/v1/proc/opening-orders?projectId=LVR-A")
      ).json()
    ).data.rows.find((r) => r.reference === "OPN-0001").lines[0].item;
    const line = (more) => {
      const row = {
        "Vendor code": "DTT",
        "Item code": item,
        "WBS code": "LVR-A.04.002",
        Quantity: 1,
        Unit: "MT",
        "Rate in rupees": 66000 + w / 100,
        "Order date": "05-11-2026",
        ...more,
      };
      return head.map((label) => row[label] ?? "");
    };
    await writeFile(
      name,
      toWorkbook([
        {
          name: "Orders",
          columns: head.map((label) => ({ label, type: "" })),
          rows: [line(), line({ "Item code": "ABC-1" })],
        },
      ]),
    );
    await m.locator("input[type=file]").setInputFiles(name);
    const rows = m.locator(".procCheck tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText(
      "Uses 1.000 MT of 2,140.000 MT in Rev 0",
    );
    await expect(rows.nth(0)).toContainText("OK");
    await expect(rows.nth(1)).toContainText("Unknown item");
    await expect(m.getByRole("status")).toContainText("1 left out");
    await review(page, w, "", root);
    await shot("opening-orders-import");
    await m.getByRole("button", { name: "Import", exact: true }).click();
    const made = m.locator(".treeRow").filter({ hasText: "Lakshmi V" }).first();
    await expect(made).toContainText("Waiting for approval");
    await made.getByRole("button").click();
    await expect(m.locator(".protocol")).toContainText("Lakshmi V");
    await expect(m.locator(".protocol")).toContainText("Mahesh R");
    await expect(m.locator(".procFigures")).toHaveCount(1);
    await review(page, w, "", root);
    await shot("opening-order");
  }
  if (w === 360 || w === 1280) {
    await inTelugu(page);
    await page.goto(path);
    await page.reload();
    await expect(m.locator("h1")).toHaveText(say("te", "Orders placed before the ERP"));
    await review(page, w, "", root);
    await shot("opening-orders-te");
    await page.unroute("**/api/v1/auth/me");
    // Without the right there is no page and no button.
    await as("sunil.t");
    await expect(page.locator(root)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Import orders" }),
    ).toHaveCount(0);
  }
});
