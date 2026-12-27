import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { files } from "../src/server/modules/core/files/service.js";
import { store } from "../src/server/modules/updates/store.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let code, setup;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  permissions: ["geolocation"],
  geolocation: { latitude: 17.4, longitude: 78.48 },
});
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
    setup = d;
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => {
    code = m.code;
  },
);
const material = "/#/ctr/work-orders/WOP-0001?project=LVR-A&tab=material";
everySize(
  "Subcontractor material and Stores evidence",
  async (page, w) => {
    const root = page.locator(".smrPage");
    const sign = (user) => projectSession(page, user, () => code);
    async function review(name) {
      await page.evaluate(() => document.fonts.ready);
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
      }
      if ([360, 1280].includes(w))
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-072/" + name + "-" + w + ".png",
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        });
    }
    if (w !== 390) await sign("pavan.r");
    await page.goto(material);
    await expect(root).toContainText("0.638 MT");
    await expect(root).toContainText("Over allowance");
    await expect(root).toContainText("46,985.51");
    const slip = root.locator(".smrSlip").filter({ hasText: "ISS-0002" });
    await expect(slip).toContainText("Photo 2");
    await review("material");
    await slip.getByRole("button", { name: "Photo 2" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("img")).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await slip.getByRole("button", { name: "Slip", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "Download" }),
    ).toBeEnabled();
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.goto("/#/ctr/material-recons/SMR-0001?project=LVR-A");
    await expect(root.locator(".protocol")).toContainText("Naresh P");
    await expect(root).toContainText("Srinivas B");
    await review("smr");
    await page.goto("/#/ctr/material-recons?project=LVR-A");
    await root.getByRole("button", { name: "Create reconciliation" }).click();
    await expect(root).toContainText("WOP-0001");
    await review("register");
    if (w === 1280) await movements(page, sign);
  },
  240000,
);
async function movements(page, sign) {
  const d = setup,
    s = store(d, { companyId: "CLS" }),
    who = s.person("CLS:naresh.p");
  const post = async (path, body) => {
    const res = await page.request.post("/api/v1/" + path, {
      headers: { "Idempotency-Key": randomUUID() },
      data: body,
    });
    const answer = await res.json();
    expect(res.ok(), JSON.stringify(answer.error)).toBeTruthy();
    return answer.data;
  };
  const act = async (user, docType, docId) => {
    await sign(user);
    const res = await page.request.get(
      "/api/v1/workflow/protocol?" + new URLSearchParams({ docType, docId }),
    );
    const { data } = await res.json();
    await post("workflow/tasks/" + data.taskId + "/act", {
      action: "approve",
      comment: "Checked the slip",
    });
  };
  const photo = (purpose) => ({
    purpose,
    fileId: files(d).generatedSitePhoto(
      who,
      { projectId: "LVR-A", name: "steel.png", purpose },
      readFileSync("seeds/demo/challan.png"),
      randomUUID(),
    ).id,
  });
  await sign("naresh.p");
  const o = s.one(
    "SELECT id,subcontractor_id FROM ctr_work_orders WHERE reference='WOP-0001'",
  );
  const v = s.one(
    "SELECT * FROM inv_reservations WHERE item_id='CLS:ITM-00125' AND quantity_milli>0",
  );
  const line = {
      requisitionLineId: v.requisition_line_id,
      quantityMilli: 2000,
    },
    person = { name: "Srinivas B", mobile: "9000003150" };
  const h = await post("inv/issues", {
    kind: "SUBCON",
    workOrderId: o.id,
    subcontractorId: s.find("ctr_subcontractors", o.subcontractor_id)
      .partner_id,
    issuedTo: person,
    storeId: v.store_id,
    lines: [line],
    photos: [photo("HANDOVER")],
  });
  if (h.state === "SUBMITTED") {
    await act("ramesh.p", "INV_ISSUE", h.id);
    await sign("naresh.p");
    await post("inv/issues/" + h.id + "/hand-over", { mobile: person.mobile });
  }
  await post("inv/issues/" + h.id + "/acknowledge", { code });
  await sign("pavan.r");
  await page.goto(material);
  const slip = page.locator(".smrSlip").filter({ hasText: h.reference });
  await expect(slip).toContainText("Received by code");
  await expect(slip).toContainText("Photo 1");
  await sign("naresh.p");
  const back = await post("inv/returns", {
    issueLineId: h.lines[0].id,
    quantityMilli: 300,
    condition: "GOOD",
    reason: "Unused steel",
    returnedBy: person,
    photos: [photo("RETURNED")],
  });
  await post("inv/returns/" + back.id + "/acknowledge", { code });
  await act("raju.k", "INV_RETURN", back.id);
  await sign("pavan.r");
  await page.goto(material);
  await expect(slip).toContainText("0.300 MT");
  await expect(page.locator(".smrAccount")).toContainText("2.338 MT");
  await sign("naresh.p");
  const older = await post("inv/issues", {
    kind: "WBS",
    storeId: v.store_id,
    lines: [{ ...line, quantityMilli: 500 }],
  });
  await page.goto("/#/inv/issues?project=LVR-A&id=" + older.id);
  await page.getByRole("button", { name: "Link to a subcontractor" }).click();
  await page.locator('select[name="order"]').selectOption(o.id);
  await page.locator('input[name="reason"]').fill("Earlier work");
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  await page.locator('input[name="code"]').waitFor();
  await page.locator('input[name="code"]').fill(code);
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(
    page.locator("b").filter({ hasText: "Received by Bhavani Constructions" }),
  ).toBeVisible();
}
