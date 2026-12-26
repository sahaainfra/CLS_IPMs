import { say } from "../src/shared/words/say.js";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { openingColumns } from "../src/shared/stores";
import { toWorkbook } from "../src/client/platform/print/toXlsx";
let code;
const sessions = {};
test.use({ actionTimeout: 15000 });
usePersonalServer(undefined, undefined, (m) => (code = m.code));
const root = ".storesPage",
  path = "/#/inv/opening-stock?project=LVR-A";
everySize("Stock before the ERP", async (page, w) => {
  const m = page.locator(root);
  const as = async (who) => {
    // Close the old page before switching identities between phone widths.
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
      path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
      fullPage: true,
    });
  await as("naresh.p");
  const first = m.locator(".treeRow").filter({ hasText: "OPS-0001" });
  await expect(first).toContainText("₹58,69,299.00");
  await expect(first).toContainText("Posted to stock");
  await review(page, w, "", root);
  await shot("opening-stock");
  const start = m.getByRole("button", { name: "Import stock" });
  if (w < 768) {
    // The count sheet is prepared at a desk.
    await expect(start).toHaveCount(0);
    await expect(m.locator("input[type=file]")).toHaveCount(0);
    await first.getByRole("button").click();
  } else {
    await start.click();
    await review(page, w, "", root);
    await shot("opening-stock-file");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      m.getByRole("button", { name: "Download the template" }).click(),
    ]);
    const head = openingColumns.map(([, label]) => label),
      columns = head.map((label) => ({ label, type: "" }));
    expect(
      (await readFile(await file.path())).equals(
        Buffer.concat(toWorkbook([{ name: "Stock", columns, rows: [] }])),
      ),
    ).toBe(true);
    // An item of the main store that the yard has no stock of yet. The
    // comfortable run of the same size takes the next one.
    const { data } = await (
      await page.request.get("/api/v1/inv/opening-stock?projectId=LVR-A")
    ).json();
    const lines = data.rows.find((r) => r.reference === "OPS-0001").lines,
      used = data.rows.flatMap((r) =>
        r.lines.map((l) => l.store + "|" + l.item),
      ),
      free = lines.find(
        (l) =>
          l.store === "LVR-MS" &&
          !l.madeOn &&
          !used.includes("LVR-YD|" + l.item),
      );
    expect(free).toBeTruthy();
    const line = (more) => {
      const row = {
        "Item code": free.item,
        Quantity: 1.5,
        Unit: free.unit,
        "Rate in rupees": 1000,
        Store: "LVR-YD",
        "Last movement date": "20-08-2026",
        ...more,
      };
      return head.map((label) => row[label] ?? "");
    };
    const name = test.info().outputPath("stock.xlsx");
    await writeFile(
      name,
      toWorkbook([
        {
          name: "Stock",
          columns,
          rows: [line(), line({ "Item code": "ABC-1" })],
        },
      ]),
    );
    await m.locator("input[type=file]").setInputFiles(name);
    const rows = m.locator(".storesRead tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("₹1,500.00");
    await expect(rows.nth(0)).toContainText("OK");
    await expect(rows.nth(1)).toContainText("Unknown item");
    await expect(m.getByRole("status")).toContainText("1 left out");
    await expect(m.locator(".storesTotals tbody tr")).toHaveCount(1);
    await review(page, w, "", root);
    await shot("opening-stock-import");
    await m.getByRole("button", { name: "Send for approval" }).click();
    await expect(m.locator("h1").first()).toContainText("OPS-");
    await expect(m).toContainText("Waiting for approval");
  }
  await expect(m.locator(".protocol")).toContainText("Ramesh P");
  await expect(m.locator(".protocol")).toContainText("Lakshmi V");
  await review(page, w, "", root);
  await shot("opening-stock-document");
  if (w === 360 || w === 1280) {
    await inTelugu(page);
    await page.goto(path);
    await page.reload();
    await expect(m.locator("h1")).toHaveText(say("te", "Stock before the ERP"));
    await review(page, w, "", root);
    await shot("opening-stock-te");
    await page.unroute("**/api/v1/auth/me");
    // Without the right there is no page.
    await as("kiran.j");
    await expect(page.getByRole("alert")).toHaveText("No permission");
    await expect(page.locator(root)).toHaveCount(0);
  }
});
