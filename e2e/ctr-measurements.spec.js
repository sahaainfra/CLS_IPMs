import { test, expect } from "@playwright/test";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { toWorkbook } from "../src/client/platform/print/toXlsx.js";
let code;
test.use({
  actionTimeout: 20000,
  screenshot: "only-on-failure",
  permissions: ["geolocation"],
  geolocation: { latitude: 15.83, longitude: 78.05 },
});
usePersonalServer(
  (d) => {
    seedDashboard(d);
    expect(seedDashboard(d)).toBe(0);
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => {
    code = m.code;
  },
);
everySize(
  "Measurement book and signature",
  async (page, w) => {
    const root = page.locator(".jmsPage"),
      button = (name) => root.getByRole("button", { name, exact: true });
    async function review(key) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
      }
      if (w === 360 || w === 1280)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-068/" + key + "-" + w + ".png",
          fullPage: true,
        });
    }
    await projectSession(page, "gopal.k");
    await page.goto("/#/ctr/measurements?project=NH44-B");
    await expect(root).toContainText("JMS-0003");
    await review("register");
    await root.locator(".jmsRecord").filter({ hasText: "JMS-0003" }).click();
    await expect(root).toContainText("93.13 %");
    await expect(root).toContainText("149.000 m");
    await review("pier");
    if (w === 390) {
      await button("Ask for signature").click();
      await expect(root).toContainText("4431");
      for (let n = 0; n < 6; n++)
        await root.locator(".jmsCode input").nth(n).fill(code[n]);
      await button("Sign with code").click();
      await expect(root).toContainText("Signed");
    }
    await projectSession(page, "kiran.j");
    await page.goto("/#/ctr/measurement-books?project=LVR-A");
    await expect(root).toContainText("MB-LVR-07");
    await review("books");
    await button("New measurement").click();
    await root
      .getByRole("combobox", { name: "Work order", exact: true })
      .selectOption({ label: "WOP-0001 · Bhavani Constructions" });
    // The drawings are picked at the line, never typed.
    await expect(root.getByLabel("Drawing number")).toHaveCount(0);
    await root
      .getByLabel("Location", { exact: true })
      .fill("Tower B · Slab 13");
    const rcc = root
      .locator(".jmsCard")
      .filter({ hasText: "Placing, vibrating" });
    await rcc
      .getByRole("combobox", { name: "Activity" })
      .selectOption({ index: 1 });
    await rcc.getByRole("button", { name: "+ Add row" }).click();
    await rcc.getByRole("button", { name: "− Deduction" }).click();
    for (const [index, length] of [10, 2].entries()) {
      const row = rcc.locator("fieldset").nth(index);
      for (const [key, value] of Object.entries({
        Description: index ? "Opening" : "Slab",
        Length: length,
        Breadth: 5,
        Depth: 0.2,
      }))
        await row.getByLabel(key).fill(String(value));
    }
    await expect(rcc).toContainText("8.000 m³");
    await expect(rcc.locator(".drawChips")).toContainText("LVR-STR-TB-112 Rev C");
    if (w === 1280) {
      const steel = root
        .locator(".jmsCard")
        .filter({ hasText: "Cutting, bending" });
      await steel
        .getByRole("combobox", { name: "Activity" })
        .selectOption({ index: 1 });
      const file = toWorkbook([
        {
          name: "BBS",
          columns: [
            "Bar mark",
            "Diameter",
            "Number of bars",
            "Cutting length",
          ].map((label) => ({ label, type: "" })),
          rows: [["B1", "20", "100", "10"]],
        },
      ]);
      await steel
        .locator("input[type=file]")
        .setInputFiles({
          name: "bars.xlsx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          buffer: Buffer.concat(file.map((x) => Buffer.from(x))),
        });
      await expect(steel).toContainText("2.470 MT");
    }
    await review("entry");
    const length = rcc.getByLabel("Length").first();
    await length.fill("9000");
    await expect(rcc).toContainText("Needs an amendment");
    await length.fill("10");
    await expect(rcc).toContainText("8.000 m³");
    if(w===390){
      await page.context().setOffline(true);
      await button("Save").click();
      await expect(root).toContainText("Draft queued on this device");
      const saved=page.waitForResponse(r=>r.url().endsWith("/api/v1/ctr/measurements")&&r.request().method()==="POST");
      await page.context().setOffline(false);
      const response=await saved;
      expect(response.status()).toBe(201);
      const {data}=await response.json();
      await page.goto("/#/ctr/measurements?project=LVR-A&id="+data.id);
    }else await button("Save").click();
    await expect(root).toContainText("Show working");
    await expect(root.locator(".drawChips").first()).toContainText("LVR-STR-TB-112 Rev C");
    await expect(root).toContainText("8.000 m³");
    await review("saved");
    if (w === 1280) {
      const link = root.getByRole("link", { name: "Bar bending schedule" });
      const response = await page.request.get(await link.getAttribute("href"));
      expect(response.status()).toBe(200);
      const workbook=await response.body();
      expect(workbook.subarray(0,2).toString()).toBe("PK");
      expect(workbook.toString()).toContain(">B1<");
    }
  },
  420000,
);
