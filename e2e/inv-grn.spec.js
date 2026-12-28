import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";

const evening = "2026-12-18T10:50Z";
// The evening of 18 Dec 2026, when the M-sand comes.
usePersonalServer(
  () => {},
  () => Date.parse(evening),
);
const root = ".storesPage",
  challan = "seeds/demo/challan.png";
const shoot = (page, w) => (name) =>
  page.screenshot({
    path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame{position:relative}.frame .bottom{position:absolute}",
  });
// Phones show the actions in the bar below, the rest behind More.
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
  "Material without an order",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    await page.clock.setFixedTime(evening);
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/grn?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Goods received");
    await expect(p.locator(".storesLoads li").first()).toContainText("PO-0398");
    await review(page, w, "", root);
    await shot("grn-expected");
    await press(page, "No PO for this");
    await p.getByLabel("Supplier").fill("Sai Krishna Aggregates");
    await p.getByLabel("Item", { exact: true }).fill("M-sand");
    await expect(p.locator(".storesOffer")).toContainText("PO-0398");
    await p.getByLabel(/^Delivered/).fill("100");
    await p.getByLabel("Challan no.").fill("DC-77" + w);
    await p.getByLabel("Who ordered it").selectOption({ label: "Sunil T" });
    await p.getByLabel("For which work").selectOption({ index: 1 });
    const save = page
      .getByRole("button", { name: "Save and receive" })
      .filter({ visible: true });
    await expect(save).toBeDisabled();
    await expect(page.locator(root)).toContainText("Add the challan photo");
    await photoOf(page, "Challan").setInputFiles(challan);
    await expect(p.locator(".storesTaken")).toHaveCount(1);
    await expect(save).toBeEnabled();
    await review(page, w, "", root);
    await shot("grn-no-po");
    await save.click();
    // Received by measurement: the Site Engineer checks it first.
    await expect(p.locator(".pageHeader .status")).toHaveText(
      "Waiting for the Site Engineer's check",
    );
    const reference = await page.locator(".pageHeader h1").innerText();
    const url = page.url();
    await projectSession(page, "kiran.j");
    await page.goto(url);
    await press(page, "Measurement is right");
    await expect(p.locator(".storesBand").first()).toContainText("PO awaited");
    // The person who rang the vendor sees it and makes the order.
    await projectSession(page, "sunil.t");
    await page.goto(url);
    await expect(p).toContainText("The supplier's bill waits for this PO");
    await review(page, w, "", root);
    await shot("grn-awaited");
    await press(page, "Link a PO");
    await expect(page.locator("dialog[open]")).toContainText(
      /Make the PO|Will be linked/,
    );
    await shot("grn-link");
    await page.keyboard.press("Escape");
    await press(page, "Make the PO");
    const form = page.locator("#order");
    await expect(form.getByLabel(/^Quantity/).first()).toHaveValue("100");
    await expect(form.locator("select").first()).toHaveValue(/.+/);
    await expect(form.getByLabel(/^Why/)).toHaveValue(new RegExp(reference));
    await form.getByLabel("Payment term").selectOption({ index: 1 });
    await form.getByLabel("Rate", { exact: true }).fill("1150");
    await shot("grn-make-po");
    await press(page, "Save");
    await expect(page.locator(".procOrder")).toContainText(
      "Linked by itself when the order is approved",
    );
    await expect(page.locator(".procOrder")).toContainText(reference);
  },
  150000,
);
everySize(
  "A delivery against its order",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root);
    await page.unroute("**/api/v1/auth/me");
    await page.clock.setFixedTime(evening);
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/grn?project=LVR-A");
    await p
      .getByRole("button", { name: /^Receive PO-0398/ })
      .first()
      .click();
    await expect(p.locator(".storesWhat")).toContainText(
      /Open [\d.]+ m³\. Up to [\d.]+ m³ can be accepted \(2 %\)\./,
    );
    await p.getByLabel(/^Delivered/).fill("900");
    await expect(p.locator(".storesWhat")).toContainText(
      /^.*Needs Ramesh P and Rajesh B to approve$/,
    );
    await p.getByLabel(/^Delivered/).fill("10");
    await p.getByLabel(/^Accepted/).fill("9");
    await p.getByLabel(/^The rest/).selectOption("REJECTED");
    await p.getByLabel("Reason").selectOption("Damaged");
    await p.getByLabel("Challan no.").fill("DC-88" + w);
    const post = page
      .getByRole("button", { name: "Post receipt" })
      .filter({ visible: true });
    await expect(post).toBeDisabled();
    await photoOf(page, "Challan").setInputFiles(challan);
    await expect(post).toBeEnabled();
    await review(page, w, "", root);
    await shot("grn-receive");
    await post.click();
    await expect(p.locator(".storesLines")).toContainText("9.000 m³");
    const url = page.url();
    await projectSession(page, "kiran.j");
    await page.goto(url);
    await press(page, "Measurement is right");
    await expect(p.locator(".pageHeader .status")).toHaveText("Posted");
    await expect(p.locator(".storesLines")).toContainText("Partly received");
    await review(page, w, "", root);
    await shot("grn-receipt");
    // Procurement sees what came short.
    await projectSession(page, "sunil.t");
    await page.goto("/#/proc/follow-up?project=LVR-A");
    await page
      .locator(".procPage .chips")
      .getByRole("button", { name: /^Received/ })
      .click();
    await expect(page.locator(".procPage")).toContainText(
      "Received short 3.800 m³",
    );
    // The register, its chips and Telugu.
    await inTelugu(page);
    await page.goto("/#/inv/grn?project=LVR-A&q=list");
    await page.reload();
    await expect(p.locator(".treeRow").first()).toBeVisible();
    await review(page, w, "", root);
    await shot("grn-list-te");
  },
  150000,
);
everySize(
  "Hold until test report",
  async (page, w) => {
    const p = page.locator(root);
    await projectSession(page, "ramesh.p");
    await page.goto("/#/inv/settings/quality-hold?project=LVR-A");
    const all = p.getByRole("switch").first(),
      cement = p.getByRole("switch", { name: /cement/i }).first();
    await expect(all).toBeVisible();
    await review(page, w, "", root);
    await shoot(page, w)("quality-hold");
    const was = await all.getAttribute("aria-checked");
    await all.click();
    const sheet = page.locator("dialog[open]");
    await expect(sheet).toContainText("Keep it On for cement and steel");
    await sheet.getByLabel("Reason").fill("The small site has no laboratory");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(all).not.toHaveAttribute("aria-checked", was);
    await expect(cement).toHaveAttribute("aria-checked", "true");
    // The Project Manager holds. What needs a test is the Quality Manager's.
    const marks = p.locator(".storesMarks");
    await expect(marks).toContainText("Needs a test");
    await expect(marks.getByRole("button", { name: /^Change/ })).toHaveCount(0);
  },
  90000,
);
everySize(
  "A receipt without signal",
  async (page, w) => {
    const p = page.locator(root);
    await page.clock.setFixedTime(evening);
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/grn?project=LVR-A");
    await p
      .getByRole("button", { name: /^Receive PO-0398/ })
      .first()
      .click();
    await p.getByLabel(/^Delivered/).fill("5");
    await p.getByLabel("Challan no.").fill("DC-99" + w);
    await photoOf(page, "Challan").setInputFiles(challan);
    await expect(p.locator(".storesTaken")).toHaveCount(1);
    await page.context().setOffline(true);
    await page
      .getByRole("button", { name: "Post receipt" })
      .filter({ visible: true })
      .click();
    await expect(p.getByRole("status")).toContainText("Saved on this phone");
    await page.context().setOffline(false);
    // It leaves by itself, with its photo, and only once.
    const mine = async () => {
      const r = await page.request.get("/api/v1/inv/grns?projectId=LVR-A");
      return (await r.json()).data.rows
        .filter((x) => x.acceptedMilli === 5000)
        .map((x) => x.label);
    };
    await expect
      .poll(async () => (await mine()).length, { timeout: 20000 })
      .toBe(w === 390 ? 2 : 1);
    await expect
      .poll(async () => (await mine())[0], { timeout: 20000 })
      .toBe("Waiting for the Site Engineer's check");
  },
  90000,
);
