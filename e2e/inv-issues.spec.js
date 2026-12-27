import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
const now = "2026-12-18T06:00Z",
  root = ".storesPage",
  picture = "seeds/demo/challan.png",
  codes = [];
usePersonalServer(
  () => {},
  () => Date.parse(now),
  (m) => codes.push(m.code),
);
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
  "Diesel to a machine",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "yadagiri.m");
    await page.goto("/#/inv/issues?project=NH44-B");
    await expect(page.locator("h1")).toHaveText("Issues");
    await expect(p.locator(".treeRow").first()).toBeVisible();
    await review(page, w, "", root);
    await shot("issues-list");
    await press(page, "New issue");
    await p.getByRole("button", { name: "Diesel to machine" }).click();
    const digger = p.locator(".rmcMachines button", { hasText: "EX-4" });
    await expect(digger.getByTestId("icon-erp.cx.excavator")).toBeVisible();
    await digger.click();
    // The second phone width follows the first on the same server.
    const last = w === 390 ? "2,298.000" : "2,276.000";
    await expect(p.getByText("Last reading " + last)).toBeVisible();
    await p.getByLabel(/^Quantity/).fill("150");
    await expect(p.locator(".procGate")).toContainText("litres not compared");
    await p.getByLabel(/^Meter reading, hours/).fill("2298");
    await p.getByLabel("Operator").fill("Sample Operator");
    await p.getByLabel(/^Receiver(?! photo)/).selectOption({
      label: "Srinu M",
    });
    await review(page, w, "", root);
    await shot("issue-diesel");
    await press(page, "Post issue");
    await expect(p.locator(".pageHeader h1")).toHaveText(/^ISS-00/);
    await expect(p.locator(".storesBand")).toHaveText(
      "Waiting for acknowledgement 0 hours",
    );
    const slip = await p.locator(".pageHeader h1").innerText();
    await projectSession(page, "srinu.m");
    await page.goto("/#/inv/issues?project=NH44-B");
    await p.locator(".treeRow", { hasText: slip }).getByText(slip).click();
    await shot("issue-receiver");
    await press(page, "I received this");
    await expect(p.locator(".storesBand")).toContainText(
      "Acknowledged by Srinu M",
    );
    await expect(p.locator(".pageHeader .status")).toHaveText("Acknowledged");
    await review(page, w, "", root);
  },
  120000,
);
everySize(
  "A free issue to a subcontractor",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "yadagiri.m");
    await page.goto("/#/inv/issues?project=NH44-B");
    await press(page, "New issue");
    await p
      .getByRole("button", { name: "Free issue to subcontractor" })
      .click();
    await p
      .getByLabel(/^Item/)
      .selectOption({ label: "TMT Fe550D · Reinforcement" });
    await p.getByLabel("For which work").selectOption("NH44-B.02");
    await p.getByLabel(/^Quantity/).fill("1");
    await expect(p.locator(".procGate")).toContainText("Within budget");
    await p.getByLabel("Returnable").check();
    await p.getByLabel("Comes back by").fill("2026-12-28");
    await p
      .getByLabel(/^Subcontractor/)
      .selectOption({ label: "Krishna Piling" });
    await p.getByLabel(/^Work order/).selectOption({ label: "WOP-0002" });
    await p.getByLabel(/^Receiver(?! photo)/).fill("Sample Foreman");
    await p.getByLabel("Mobile for the code").fill("9000000000");
    await photoOf(page, "Handover photo").setInputFiles(picture);
    await expect(p.getByText("Photo added")).toBeVisible();
    await review(page, w, "", root);
    await shot("issue-free");
    await press(page, "Post issue");
    await expect(p.locator(".pageHeader h1")).toHaveText(/^ISS-00/);
    await expect(p.locator(".storesBand")).toContainText(
      "The Project Manager approves.",
    );
    const issueUrl = page.url();
    await projectSession(page, "venkat.s", () => codes.at(-1));
    await page.goto(issueUrl);
    await p.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(p.getByText("The Project Manager approves.")).toHaveCount(0);
    await projectSession(page, "yadagiri.m");
    await page.goto(issueUrl);
    await press(page, "Hand over");
    const handover = page.locator("dialog[open]");
    await handover.getByLabel("Mobile for the code").fill("9000000000");
    await handover.getByRole("button", { name: "Hand over" }).click();
    await expect(handover).toHaveCount(0);
    await press(page, "Enter the code");
    const sheet = page.locator("dialog[open]");
    await sheet.getByLabel("Code of the receiver").fill("000000");
    await sheet.getByRole("button", { name: "Confirm" }).click();
    await expect(sheet.getByRole("alert")).toHaveText(
      "Wrong code. Tries left: 4",
    );
    await shot("issue-code");
    await sheet.getByLabel("Code of the receiver").fill(codes.at(-1));
    await sheet.getByRole("button", { name: "Confirm" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(p.locator(".storesBand")).toContainText(
      "Acknowledged by Sample Foreman",
    );
    await expect(p.locator(".storesBand")).toContainText("••••0000");
    await expect(p.locator(".storesDocs b")).toHaveText([
      "Slip",
      "Receipt",
      "Handover",
    ]);
    await expect(p.locator(".storesLines")).toContainText(
      "Returnable · 28 Dec 2026 · Out",
    );
    await review(page, w, "", root);
    await shot("issue-free-done");
    await p
      .locator(".storesDocs")
      .getByRole("button", { name: "Print" })
      .click();
    await expect(page.locator("dialog[open]")).toContainText("CLS/STR/F-03", {
      timeout: 20000,
    });
    await shot("issue-print");
  },
  120000,
);
everySize(
  "SRQ-0014 is issued, and steel comes back",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    await page.unroute("**/api/v1/auth/me");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/requisitions?project=LVR-A");
    await p.locator(".treeRow").getByText("SRQ-0014").click();
    if (w !== 390) {
      await press(page, "Issue");
      await expect(
        p.getByRole("combobox", { name: /^Requisition/ }),
      ).toHaveValue("SRQ-0014");
      await expect(p.getByLabel(/^Quantity/)).toHaveValue("11.62");
      await expect(p.locator(".procGate")).toContainText("Within budget");
      await review(page, w, "", root);
      await shot("issue-work");
      await press(page, "Post issue");
      await expect(p.locator(".pageHeader h1")).toHaveText(/^ISS-00/);
      await expect(p.locator(".storesLines")).toContainText("11.620 MT");
      await p.locator(".finLink", { hasText: "SRQ-0014" }).click();
    }
    await expect(p.locator(".pageHeader .status")).toHaveText("Partly issued");
    if (w !== 390)
      await expect(p.locator(".procLine")).toContainText("Free stock 0.000 MT");
    await projectSession(page, "kiran.j");
    await page.goto("/#/inv/issues?project=LVR-A");
    await p.getByRole("button", { name: /^To work/ }).click();
    await p.locator(".treeRow").getByText("ISS-0002").click();
    await press(page, "Return");
    const sheet = page.locator("dialog[open]");
    await sheet.getByLabel(/^Quantity/).fill("0.5");
    await sheet.getByLabel("Reason").fill("Left over at slab 13");
    await shot("return-new");
    await sheet.getByRole("button", { name: "Return to store" }).click();
    await expect(p.locator(".pageHeader h1")).toHaveText(/^MRT-000/);
    await expect(p.locator(".storesLines")).toContainText("0.500 MT");
    const note = await p.locator(".pageHeader h1").innerText();
    await review(page, w, "", root);
    await shot("return-waiting");
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/returns?project=LVR-A");
    await p.locator(".treeRow", { hasText: note }).getByText(note).click();
    await press(page, "Approve");
    await expect(p.locator(".pageHeader .status")).toHaveText(
      "Back in the store",
    );
    await p.locator(".finLink", { hasText: "ISS-0002" }).click();
    await expect(p.locator(".storesLines")).toContainText(note);
    await inTelugu(page);
    await page.reload();
    await expect(p.locator(".storesLines")).toContainText(
      say("te", "Came back"),
    );
    await review(page, w, "", root);
    await shot("issue-te");
    await page.goto("/#/inv/returns?project=LVR-A");
    // The slip that is left had a second heading in its approval.
    await expect(page.locator("h1").first()).toHaveText(
      say("te", "Returns to store"),
    );
    await review(page, w, "", root);
    await shot("returns-te");
  },
  120000,
);
