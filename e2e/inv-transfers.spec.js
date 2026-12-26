import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { createRequisition } from "../src/server/modules/inv/requisitions.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withMdm } from "../src/server/modules/mdm/service.js";
import { identity } from "../src/server/platform/authz/index.js";
const now = "2026-12-18T06:00Z",
  root = ".storesPage",
  picture = "seeds/demo/challan.png",
  codes = [];
usePersonalServer(
  // A requisition of 20 t of cement, which NH-44 can spare in part.
  ({ db, config }) =>
    createRequisition(
      withMdm(
        withBudget(
          withProc(withInv({ db, config, clock: () => Date.parse(now) })),
        ),
      ),
      identity(
        db,
        db.prepare("SELECT * FROM iam_users WHERE login='naresh.p'").get(),
      ),
      {
        projectId: "LVR-A",
        storeId: db
          .prepare("SELECT id FROM inv_stores WHERE name='Lakeview main store'")
          .get().id,
        needBy: "2026-12-22",
        purpose: "Slab 13 Tower B",
        lines: [
          {
            wbsCode: "LVR-A.01",
            itemId: db
              .prepare(
                "SELECT id FROM mdm_items WHERE name='Cement OPC 53 grade'",
              )
              .get().id,
            quantityMilli: 20000,
          },
        ],
      },
      "e2e-requisition",
    ),
  () => Date.parse(now),
  (m) => codes.push(m.code),
);
const code = () => codes.at(-1);
const shoot = (page, w) => (name) =>
  page.screenshot({
    path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame{position:relative}.frame .bottom{position:absolute}",
  });
async function press(page, name) {
  const button = page
      .getByRole("button", { name, exact: true })
      .filter({ visible: true }),
    more = page
      .locator(".phoneAction .sheetToggle,.pageHeader .sheetToggle")
      .filter({ visible: true });
  await expect(button.or(more).first()).toBeVisible({ timeout: 15000 });
  if (!(await button.count())) await more.first().click({ timeout: 5000 });
  await button.first().click({ timeout: 5000 });
}
const photoOf = (page, name) =>
  page.locator(".storesPhotos > div", { hasText: name }).locator("input");
everySize(
  "Stock of both sites side by side",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "mahesh.r", code);
    await page.goto("/#/inv/stock/by-site?project=all");
    await expect(page.locator("h1")).toHaveText("Stock by site");
    await p.getByLabel("Search").fill("cement");
    const cement = p
      .locator(w < 768 ? ".storesSite" : ".storesSites tbody tr")
      .filter({ hasText: "Cement OPC 53" });
    await expect(cement).toHaveCount(1);
    for (const words of [
      "94.000 t",
      "₹5,86,560.00",
      "132.000 t",
      "₹7,98,600.00",
      "40.000 t",
      "₹2,42,000.00",
      "266.000 t",
      "₹16,27,160.00",
      "Spare 10.100 t",
    ])
      await expect(cement).toContainText(words);
    await p.getByLabel("Search").fill("");
    await expect(
      p.locator(w < 768 ? ".storesSite" : ".storesSites tbody tr").nth(3),
    ).toBeVisible();
    await review(page, w, "", root);
    await shot("stock-by-site");
    // A Site Engineer sees quantities without values.
    await projectSession(page, "kiran.j");
    await page.goto("/#/inv/stock/by-site?project=LVR-A");
    await page.reload();
    await expect(p.getByText("94.000 t").first()).toBeVisible();
    await expect(p).not.toContainText("₹");
    // What SRQ-0014 waits for is not spare at any other site.
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/requisitions?project=LVR-A");
    await p.locator(".treeRow").getByText("SRQ-0014").click();
    await p.getByRole("button", { name: "Find stock" }).click();
    const found = page.locator("dialog[open]");
    await expect(found).toContainText("No store has spare stock of this item");
    await page.keyboard.press("Escape");
    // The next slab needs cement, which NH-44 can spare in part.
    await page.goto("/#/inv/requisitions?project=LVR-A");
    await p.locator(".treeRow", { hasText: "20.000" }).locator("b").click();
    await p.getByRole("button", { name: "Find stock" }).click();
    await expect(found).toContainText("NH-44 main store · 10.100 t spare");
    await expect(found).toContainText("₹6,050.00 per t, before transfer costs");
    await shot("find-stock");
    await found.getByRole("button", { name: "Request transfer" }).click();
    await expect(p.locator(".pageHeader h1")).toHaveText("New transfer");
    await expect(p.getByLabel(/^Quantity/)).toHaveValue("10.1");
    await expect(p.getByLabel("For which work")).toHaveValue("LVR-A.01");
    await review(page, w, "", root);
  },
  120000,
);
everySize(
  "STO-0001 is received at Lakeview",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/transfers?project=LVR-A");
    await expect(p.locator(".treeRow")).toHaveCount(1);
    await review(page, w, "", root);
    await shot("transfers");
    await p.locator(".treeRow").getByText("STO-0001").click();
    await expect(p.locator(".storesSteps li[data-done=true]")).toHaveCount(3);
    await expect(p.locator(".storesCosting")).toContainText(
      "₹2,42,000.00 + IGST 18% ₹43,560.00",
    );
    await review(page, w, "", root);
    await shot("transfer-in-transit");
    await press(page, "Receive");
    const sheet = page.locator("dialog[open]");
    await sheet.getByLabel("Damaged", { exact: true }).fill("0.4");
    await expect(sheet.getByLabel("Good", { exact: true })).toHaveValue("39.6");
    await sheet.getByLabel("What is damaged or short").fill("8 torn bags");
    await photoOf(page, "Photo of the material").setInputFiles(picture);
    await expect(sheet.getByText("Photo added")).toBeVisible();
    for (const [i, [kind, amount]] of [
      ["Freight", "16000"],
      ["Loading", "1200"],
      ["Unloading", "1200"],
    ].entries()) {
      if (i) await sheet.getByRole("button", { name: "Add a cost" }).click();
      const cost = sheet.getByRole("group", {
        name: "Transfer cost " + (i + 1),
      });
      await cost.getByLabel("Cost for").selectOption({ label: kind });
      await cost.getByLabel("Amount ₹").fill(amount);
      await cost
        .getByRole("combobox", { name: /^Paper/ })
        .selectOption({ label: "Site expense voucher" });
      await cost.getByLabel("Paper number").fill("SEV-0" + (i + 1));
    }
    await review(page, w, "", root);
    await shot("transfer-receive");
    // The two phones share a server: the 390 px one receives the truck.
    if (w === 360) return;
    await sheet.getByRole("button", { name: "Receive", exact: true }).click();
    await expect(p.locator(".storesSteps li[data-done=true]")).toHaveCount(4);
    await expect(p.locator(".pageHeader .status")).toHaveText(
      "Damaged or short to settle",
    );
    const panel = p.locator(".storesCosting");
    for (const words of [
      "₹2,42,000.00",
      "₹18,400.00",
      "₹2,60,400.00",
      "₹6,510.00 per t",
      "39.600 t",
      "₹2,57,796.00",
      "0.400 t",
      "₹2,604.00",
      "94.000 t",
      "₹5,86,560.00",
      "133.600 t · ₹6,320.03 per t",
      "₹8,44,356.00",
      "₹−2,42,000.00",
      "IGST 18% ₹43,560.00",
    ])
      await expect(panel).toContainText(words);
    await review(page, w, "", root);
    await shot("transfer-costed");
    await p
      .locator(".storesDocs")
      .getByRole("button", { name: "Print" })
      .click();
    await expect(page.locator("dialog[open]")).toContainText("CLS/STR/F-02", {
      timeout: 20000,
    });
    await page.keyboard.press("Escape");
    // Damaged cement is separate from usable stock on the receiving item card.
    await page.goto("/#/inv/stock?project=LVR-A");
    await p.getByLabel("Search").fill("cement opc");
    const cement = p.locator(".treeRow").filter({ hasText: "133.600 t" });
    await cement.locator("button").click();
    const figures = p.locator(".storesHead");
    await expect(figures).toContainText("133.600 t");
    await expect(
      figures.locator("div").filter({ hasText: "Damaged bin" }),
    ).toContainText("0.400 t");
    await review(page, w, "", root);
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-000/damaged-" + w + ".png",
    });
    if (w === 390) {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-000/damaged-360.png",
      });
      await page.setViewportSize({ width: 390, height: 844 });
    }
    // Another person checks what came, and the damage is claimed.
    await projectSession(page, "kiran.j");
    await page.goto("/#/inv/transfers?project=LVR-A");
    await p.locator(".treeRow").getByText("STO-0001").click();
    await press(page, "Checked");
    await expect(p.locator(".finDimensions")).toContainText("Checked by");
    await projectSession(page, "ramesh.p");
    await page.goto("/#/inv/transfers?project=LVR-A");
    await p.locator(".treeRow").getByText("STO-0001").click();
    await press(page, "Claim what is damaged");
    await sheet.getByLabel("Reason").fill("Torn in the truck");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(p.locator(".pageHeader .status")).toHaveText("Received");
    await inTelugu(page);
    await page.reload();
    await expect(p.locator(".storesCosting h2")).toHaveText(say("te", "How this is costed"));
    await review(page, w, "", root);
    await shot("transfer-te");
  },
  180000,
);
everySize(
  "A transfer is asked, approved and dispatched",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      sheet = page.locator("dialog[open]");
    await page.unroute("**/api/v1/auth/me");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/transfers?project=LVR-A");
    await press(page, "New transfer");
    await p
      .getByLabel("From store")
      .selectOption({ label: "NH-44 main store · NH44-B" });
    await p
      .getByLabel("To store")
      .selectOption({ label: "Lakeview main store · LVR-A" });
    await p.getByLabel(/^Item/).selectOption({ label: "Bulk cement" });
    await p.getByLabel(/^Quantity/).fill("2");
    await expect(p.getByLabel("Received as")).toContainText(
      "Cement OPC 53 grade",
    );
    await p.getByLabel("For which work").selectOption("LVR-A.01");
    const words = p.locator(".procGate");
    await expect(words).toContainText("₹12,100.00");
    await expect(words).toContainText("Within budget");
    await expect(words).toContainText("Approval");
    await p.getByLabel("Reason").fill("Cement for slab 13");
    await p.getByLabel("Need by").fill("2026-12-22");
    await review(page, w, "", root);
    await shot("transfer-new");
    await press(page, "Send request");
    await expect(p.locator(".pageHeader h1")).toHaveText(/^STO-000/);
    const number = await p.locator(".pageHeader h1").innerText();
    await expect(p.locator(".storesBand")).toContainText("Waiting with");
    await shot("transfer-waiting");
    // One phone width goes on: the server limits how often a person signs in.
    if (w === 390) return;
    for (const [who, project] of [
      ["venkat.s", "NH44-B"],
      ["ramesh.p", "LVR-A"],
      ["lakshmi.v", "LVR-A"],
    ]) {
      await projectSession(page, who, code);
      await page.goto("/#/inv/transfers?id=" + number + "&project=" + project);
      await press(page, "Approve");
      const sure = sheet.getByRole("button", { name: "Approve" });
      if (await sure.count()) await sure.click();
      await expect(
        p.getByRole("button", { name: "Approve", exact: true }),
      ).toHaveCount(0);
    }
    await projectSession(page, "yadagiri.m");
    await page.goto("/#/inv/transfers?tab=out&project=NH44-B");
    await p.locator(".treeRow", { hasText: number }).getByText(number).click();
    await press(page, "Dispatch");
    await sheet.getByLabel("Vehicle number").fill("AP 21 TX 6620");
    await sheet.getByLabel("Name of the driver").fill("Sample Driver");
    await photoOf(page, "Photo of the loaded truck").setInputFiles(picture);
    await expect(sheet.getByText("Photo added")).toBeVisible();
    await review(page, w, "", root);
    await shot("transfer-dispatch");
    await sheet.getByRole("button", { name: "Dispatch", exact: true }).click();
    await expect(p.locator(".pageHeader .status")).toHaveText("In transit");
    await expect(p.locator(".storesSteps li[data-done=true]")).toHaveCount(3);
  },
  180000,
);
everySize(
  "Gate passes",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      sheet = page.locator("dialog[open]");
    await page.unroute("**/api/v1/auth/me");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/transfers?project=LVR-A");
    await p.getByRole("button", { name: "Gate passes" }).click();
    await expect(p.locator(".treeRow")).toHaveCount(1);
    await expect(p.locator(".treeRow")).toContainText("GP-0001");
    await expect(p.locator(".treeRow .status")).toHaveText("Out");
    await review(page, w, "", root);
    await shot("gate-passes");
    await press(page, "New gate pass");
    await p.getByLabel("Goes to").fill("Sample Repair Works");
    await p.getByLabel("Reason").fill("Motor to be rewound");
    await p.getByLabel("What leaves").fill("Vibrator motor");
    await p.getByLabel(/^Quantity/).fill("1");
    await p.getByLabel(/^Value/).fill("8000");
    await p.getByLabel("Back by").fill("2026-12-21");
    await review(page, w, "", root);
    await shot("gate-pass-new");
    await press(page, "Make gate pass");
    await expect(p.locator(".pageHeader h1")).toHaveText(/^GP-000/);
    await expect(p.locator(".pageHeader .status")).toHaveText("Out");
    await press(page, "Print");
    await expect(sheet).toContainText("CLS/STR/F-05", { timeout: 20000 });
    await page.keyboard.press("Escape");
    await press(page, "Mark returned");
    await sheet.getByRole("button", { name: "Mark returned" }).click();
    await expect(p.locator(".pageHeader .status")).toHaveText("Back");
    await review(page, w, "", root);
    await shot("gate-pass");
    await inTelugu(page);
    await page.goto("/#/inv/transfers?tab=passes&project=LVR-A");
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Transfers and gate passes"));
    await review(page, w, "", root);
    await shot("gate-passes-te");
    await page.goto("/#/inv/stock/by-site?project=LVR-A");
    await expect(page.locator("h1")).toHaveText(say("te", "Stock by site"));
    await expect(p).toContainText(say("te", "In transit"));
    await review(page, w, "", root);
    await shot("stock-by-site-te");
  },
  120000,
);
