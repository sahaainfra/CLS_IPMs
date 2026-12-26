import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
const now = "2026-12-18T06:00Z",
  root = ".storesPage",
  words = "Measure the stack again with the SE",
  codes = [];
usePersonalServer(
  undefined,
  () => Date.parse(now),
  (m) => codes.push(m.code),
);
const shoot = (page, w) => (name) =>
  page.screenshot({
    path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame{position:relative}.frame .bottom{position:absolute}",
  });
// The papers of one server go one way only: the first size of a project sends
// ADJ-0001 back and has it approved, the others read the end of it.
everySize(
  "Stores approvals, the day, the rules and the history",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      first = w !== 390,
      open = async (who, path, sent) => {
        await projectSession(page, who, sent);
        await page.goto("/#" + path);
        await page.reload();
      },
      button = (name) => p.getByRole("button", { name, exact: true });
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    // The Storekeeper's phone opens Stores on the day; a desktop on the figures.
    await open("naresh.p", "/inv?project=LVR-A");
    if (w < 768) {
      await expect(p.locator("h1")).toHaveText("Stores day");
      await button("Figures").click();
      await expect(page.locator(".storesHome h1")).toContainText("Stores");
    } else {
      await expect(page.locator(".storesHome h1")).toContainText("Stores");
    }
    await open("naresh.p", "/inv/my-day?project=LVR-A");
    const section = (key) => p.locator(`[data-section="${key}"]`);
    await expect(section("receipts")).toContainText("GRN-0003");
    await expect(section("receipts")).toContainText(
      "Waiting for the challan photo",
    );
    await expect(section("allocate")).toContainText("SRQ-0014");
    await expect(section("transfers")).toContainText("STO-0001");
    await expect(section("passes")).toContainText("GP-0001");
    await expect(section("out").locator(".workRow")).toHaveCount(2);
    await review(page, w, root);
    await shot("my-day");
    if (first) {
      await open("ramesh.p", "/inv/approvals?project=LVR-A");
      const card = p.locator('[data-group="approve"] li');
      await expect(card).toHaveCount(1);
      await expect(card).toContainText("20 mm aggregate −6.400 m³ · ₹9,280.00");
      await expect(card).toContainText("1 photo");
      await review(page, w, root);
      await shot("approvals");
      await button("Send back").click();
      const sheet = page.locator("dialog[open]");
      await sheet.getByLabel("Reason for sending back").fill(words);
      await shot("approvals-back");
      await sheet.getByRole("button", { name: "Send back" }).last().click();
      await expect(p).toContainText("Nothing waits for you");
      // The Storekeeper reads the remark and sends it again.
      await open("naresh.p", "/inv/my-day?project=LVR-A");
      const id = await page.evaluate(() =>
        fetch("/api/v1/inv/counts/CNT-0001")
          .then((r) => r.json())
          .then((r) => r.data.adjustment.id),
      );
      await page.goto("/#/inv/adjustments?project=LVR-A&id=" + id);
      await page.reload();
      await expect(p.locator(".storesProtocol")).toContainText(words);
      await expect(p.locator(".wfBlocked")).toHaveText(
        "Stock and cost do not change until Naresh P sends it again",
      );
      await page
        .getByRole("button", { name: "Send again" })
        .filter({ visible: true })
        .first()
        .click();
      await expect(p.locator(".wfBlocked")).toHaveText(
        "Stock and cost do not change until Lakshmi V approves",
      );
      await shot("adjustment-cycle-2");
      await open("ramesh.p", "/inv/approvals?project=LVR-A");
      await button("Approve").click();
      await expect(p).toContainText("Nothing waits for you");
      await open("lakshmi.v", "/inv/approvals?project=LVR-A", () =>
        codes.at(-1),
      );
      await expect(p.locator('[data-group="approve"]')).toContainText(
        "ADJ-0001",
      );
      await button("Approve").click();
      await expect(p).toContainText("Nothing waits for you");
    }
    await open("ramesh.p", "/inv/approvals?project=LVR-A");
    await expect(p).toContainText("Nothing waits for you");
    const id = await page.evaluate(() =>
      fetch("/api/v1/inv/counts/CNT-0001")
        .then((r) => r.json())
        .then((r) => r.data.adjustment.id),
    );
    await page.goto("/#/inv/adjustments?project=LVR-A&id=" + id);
    await page.reload();
    const box = p.locator(".storesProtocol");
    await expect(box).toContainText("Skipped: below ₹1,00,000.00");
    await expect(box).toContainText("Cycle 1");
    await expect(box).toContainText("Cycle 2");
    await review(page, w, root);
    await shot("adjustment-approved");
    const pdf = await page.evaluate(
      (path) =>
        fetch(path).then(async (r) => [r.status, (await r.text()).slice(0, 4)]),
      "/api/v1/inv/adjustments/" + id + "/print",
    );
    expect(pdf).toEqual([200, "%PDF"]);
    await button("History").click();
    const trail = p.locator(".storesHistory");
    await expect(trail).toContainText("Sent back");
    await expect(trail).toContainText("Sent again · Cycle 2");
    await expect(trail).toContainText(words);
    await expect(trail).toContainText("Submitted → Returned");
    await review(page, w, root);
    await shot("adjustment-history");
    await page.goto("/#/inv/approval-rules?project=LVR-A");
    await expect(p.locator(".storesRuleList > li")).toHaveCount(15);
    await expect(p).toContainText("from ₹1,00,000.00");
    await review(page, w, root);
    await shot("approval-rules");
    await inTelugu(page);
    await page.reload();
    await expect(p.locator("h1")).toHaveText(say("te", "Approval rules"));
    await review(page, w, root);
    await shot("approval-rules-te");
    await page.goto("/#/inv/my-day?project=LVR-A");
    await expect(p.locator("h1")).toHaveText(say("te", "Stores day"));
    await review(page, w, root);
    await shot("my-day-te");
    await page.goto("/#/inv/adjustments?project=LVR-A&id=" + id);
    await page.reload();
    await expect(box).toContainText(say("te", "Skipped"));
    await review(page, w, root);
    await shot("adjustment-te");
  },
);
