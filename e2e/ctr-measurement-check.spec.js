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
    // Isolate unbilled beam work from the already billed slabs.
    const { db } = d;
    db.exec(`INSERT INTO ctr_measurements(id,company_id,project_id,created_at,created_by,updated_at,updated_by,reference,work_order_id,measured_to,checked_on,state,location,signed_at,signed_by,review_json)
      SELECT 'beam','CLS','LVR-A',created_at,created_by,updated_at,updated_by,'JMS-B15',work_order_id,measured_to,checked_on,'APPROVED','Slab 13 · Beam B15',signed_at,signed_by,review_json FROM ctr_measurements WHERE reference='JMS-0001';
    INSERT INTO ctr_measurement_lines(id,company_id,project_id,created_at,created_by,updated_at,updated_by,measurement_id,work_order_item_id,description,activity_id,location,quantity_milli,amount_paise,rate_paise,part_bp,unit)
      SELECT 'b15',company_id,project_id,created_at,created_by,updated_at,updated_by,'beam',work_order_item_id,'Beam B15',activity_id,'Slab 13 · Beam B15',1000,rate_paise,rate_paise,10000,unit FROM ctr_measurement_lines WHERE measurement_id=(SELECT id FROM ctr_measurements WHERE reference='JMS-0001') AND position=1;`);
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => {
    code = m.code;
  },
);
everySize(
  "Measurement check and abstract",
  async (page, w) => {
    const root = page.locator(".jmsPage"),
      button = (name) => root.getByRole("button", { name, exact: true });
    async function review(key) {
      const original = page.viewportSize();
      for (const width of w === 390 && key !== "abstract" ? [360, 390] : [w]) {
        if (width !== page.viewportSize().width)
          await page.setViewportSize({
            width,
            height: width === 360 ? 740 : original.height,
          });
        for (const large of [true, false]) {
          await page
            .locator(".frame")
            .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
          await noOverflow(page);
          await bigEnough(page);
          await noCutText(page);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        if (width === 360 || width === 1280)
          await page.screenshot({
            path:
              "audit-reports/fresh-ui/" +
              (key === "entry" ? "ERP-070/" : "ERP-069/") +
              key +
              "-" +
              width +
              ".png",
            fullPage: true,
            style: "nav[aria-label=Main]{position:static!important}",
          });
      }
    }
    const request = async (path, data = null) => {
      const res = await page.request.fetch("/api/v1/" + path, {
        method: data ? "POST" : "GET",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        ...(data && { data }),
      });
      expect(res.ok(), path + " " + res.status()).toBeTruthy();
      return (await res.json()).data;
    };
    const visit = async (user, path, project = "NH44-B") => {
      await projectSession(page, user, () => code);
      await page.goto("/#/" + path + "?project=" + project);
    };
    await visit("mounika.s", "ctr/measurement-abstract");
    await expect(root).toContainText("WOP-0002");
    await expect(root).toContainText("2002.000 m");
    await expect(root).toContainText("95.17 %");
    await expect(root).toContainText("84.12 %");
    await review("abstract");
    if (w === 1280) {
      for (const format of ["Excel", "PDF"]) {
        const response = await page.request.get(
          await root.getByRole("link", { name: format }).getAttribute("href"),
        );
        expect(response.status()).toBe(200);
        expect((await response.body()).subarray(0, 2).toString()).toBe(
          format === "Excel" ? "PK" : "%P",
        );
      }
    }
    if (w === 360) return;
    const path = "ctr/measurements/JMS-0003";
    await projectSession(page, "gopal.k");
    await request(path + "/send-for-signature", {});
    const m = await request(path + "/sign", { code, lat: 15.83, lng: 78.05 });
    await visit("mounika.s", "ctr/measurements/" + m.id);
    await expect(root).toContainText("Quantity surveyor check");
    const field = root.getByRole("spinbutton").first();
    await field.fill("95");
    await root.getByLabel("Reason").first().fill("Overlap checked on drawing");
    await review("qs");
    await button("Confirm").click();
    await expect(button("Confirm")).toHaveCount(0);
    await expect(root).toContainText("Checked");
    await visit("venkat.s", "ctr/measurements/" + m.id);
    await expect(root).toContainText("Project manager test-check");
    await expect(root).not.toContainText("95.000 m");
    await review("blind");
    for (const [n, value] of ["97.850", "31"].entries()) {
      const row = root.locator("fieldset").nth(n);
      await row.getByRole("spinbutton").fill(value);
      await row
        .locator('input[type="file"]')
        .setInputFiles(
          "seeds/demo/service-" + (n ? "after" : "before") + ".png",
        );
      await expect(row).toContainText("Photo added");
    }
    await button("Check difference").click();
    await expect(root).toContainText("Outside tolerance", { timeout: 15000 });
    await expect(root).toContainText("To check");
    await review("returned");
    await visit("pavan.r", "ctr/ready-to-bill", "LVR-A");
    await expect(root).toContainText("Beam B15");
    const [line] = (await request("ctr/ready-to-bill?projectId=LVR-A")).rows;
    await review("ready");
    await projectSession(page, "kiran.j");
    const items = (await request("qa/ncrs?projectId=LVR-A")).items;
    const partnerId = items.find((x) => x.id === line.itemId).partner_id;
    const n = await request("qa/ncrs", {
      projectId: "LVR-A",
      reference: "B15-NCR",
      location: line.location,
      activityId: line.activityId,
      partnerId,
      severity: "Major",
      defect: "Inspection failed",
    });
    await visit("pavan.r", "ctr/ncr-holds", "LVR-A");
    await expect(root).toContainText("Held: open NCR B15-NCR");
    await review("held");
    await page.goto("/#/ctr/ready-to-bill?project=LVR-A");
    await expect(root).toContainText("No records");
    const update = async (status) => {
      await projectSession(page, "deepa.s");
      await request("qa/ncrs/" + n.id, {
        projectId: "LVR-A",
        status,
        reason: "Repair inspected",
        reinspectionPassed: status === "CLOSED",
      });
      await visit("pavan.r", "ctr/ready-to-bill", "LVR-A");
    };
    await update("RECTIFIED");
    await expect(root).toContainText("No records");
    await update("CLOSED");
    await expect(root).toContainText("Beam B15");
    await button("Make bill").click();
    await expect(
      root.getByRole("checkbox", { name: /Beam B15/ }),
    ).toBeChecked();
    await button("Preview").click();
    await expect(root).toContainText("Net payable");
    await expect(root).toContainText("420.00");
    await review("entry");
  },
  420000,
);
