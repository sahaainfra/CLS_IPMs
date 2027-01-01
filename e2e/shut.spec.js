import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code,
  data,
  now = clock;
test.use({ actionTimeout: 25000, screenshot: "only-on-failure", timezoneId: "Asia/Kolkata" });
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
const reviewer = (page, w) =>
  async function review(name) {
    for (const large of [true, false]) {
      await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      const still = await page.addStyleTag({ content: ".phoneAction,.enggActs{position:static!important}" });
      await noCutText(page);
      await still.evaluate((e) => e.remove());
      await designD(page);
    }
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-390/" + name + "-" + w + ".png",
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    });
  };
async function open(page, who, path) {
  now += 300000;
  await projectSession(page, who, () => code);
  await page.goto("/#" + path);
  await expect(page.locator(".shutPage")).toBeVisible();
}
const press = (page, name) =>
  page.getByRole("button", { name, exact: true }).filter({ visible: true }).first().click();
everySize(
  "The hirer and the cost of shuttering",
  async (page, w) => {
    const root = page.locator(".shutPage"),
      review = reviewer(page, w),
      at = async (path, title) => {
        await page.goto("/#" + path);
        await expect(page.locator("h1")).toHaveText(title);
      };
    await page.clock.setFixedTime(clock);
    await open(page, "naresh.p", "/shut/home?project=LVR-A");
    // The cost of our own plates on the first page: ₹38 for a m² and use.
    await expect(root.locator("[data-hire]")).toContainText("₹38.00");
    await review("home");
    await root.locator("[data-hire]").getByText("A m² for each use").click();
    await expect(root.locator('[data-cost="PLATE 600X1200"]')).toContainText("₹27.36");
    await expect(root).toContainText("96.000 m²");
    await review("costs");
    await press(page, "What went back");
    await expect(root).toContainText("Cup-lock vertical 3 m, hired");
    await expect(root).toContainText("Still with us");
    await root.getByText("Cup-lock vertical 3 m, hired").first().click();
    await expect(root.locator("[data-papers]")).toContainText("Counted and photographed, all good");
    await review("returns");
    await press(page, "Hire bills");
    // November: our figure and the bill side by side.
    await expect(root).toContainText("Kurnool Equipment Hire");
    await expect(root).toContainText("₹45,540.00");
    await review("bills");
    await root.getByText(/^SHB-0001/).first().click();
    const cup = root.locator('[data-line="Cup-lock vertical 3 m, hired"]');
    await expect(cup).toContainText("18,720 piece days");
    await expect(cup).toContainText("19,200 piece days");
    await expect(cup).toContainText("480 piece days");
    await expect(cup).toContainText("₹576.00");
    await expect(root.locator("[data-sums]")).toContainText("₹44,964.00");
    await review("bill");
    // The other project is refused, and shows nothing.
    const denied = await page.request.get("/api/v1/shut/hire-bills?projectId=NH44-B");
    expect(denied.status()).toBe(403);
    // The switches of both parts.
    await at("/shut/settings?project=LVR-A", "Shuttering settings");
    await expect(root.locator('[data-option="shut.opt.hire_bill_check"]')).toBeVisible();
    await expect(root.locator('[data-option="shut.opt.own_cost"]')).toBeVisible();
    await inTelugu(page);
    await page.goto("/#/shut/hire?project=LVR-A");
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Shuttering hire and cost"));
    await review("bills-te");
    await page.goto("/#/shut/hire?project=LVR-A&q=new");
    await expect(page.locator("h1")).toHaveText(say("te", "Check a bill"));
    await review("form-te");
    await page.unroute("**/api/v1/auth/me");
  },
  240000,
);
everySize(
  "A hire bill is checked, sent and passed",
  async (page, w) => {
    const root = page.locator(".shutPage"),
      review = reviewer(page, w),
      box = (item, name) => root.getByLabel(item + ", " + name, { exact: true });
    await page.clock.setFixedTime(clock);
    await open(page, "naresh.p", "/shut/hire?project=LVR-A");
    await press(page, "Check a bill");
    await expect(page.locator("h1")).toHaveText("Check a bill");
    await root.getByLabel("Month", { exact: true }).fill("2026-10");
    // October, 31 days of 900 ledgers at ₹0.60.
    const ledger = root.locator('[data-line="CUP-L 1.2M KEH"]');
    await expect(ledger).toContainText("₹16,740.00");
    // In October no piece stood on a component yet: the work is chosen.
    await root.getByLabel("Work that carries the rent").selectOption("LVR-A.03.004");
    await root.getByLabel("Number of the bill").fill("KEH/INV/1026/" + w);
    await root.getByLabel("Date of the bill").fill("2026-11-02");
    await box("Cup-lock ledger 1.2 m, hired", "Billed piece days").fill("28000");
    await box("Cup-lock ledger 1.2 m, hired", "Billed amount").fill("16800");
    // More than our own figure asks for a reason.
    await box("Cup-lock ledger 1.2 m, hired", "Passed amount").fill("16790");
    await expect(root.getByLabel("Why more than our own figure")).toBeVisible();
    await box("Cup-lock ledger 1.2 m, hired", "Passed amount").fill("");
    await review("form");
    // A phone has room for one button: the others stand under More.
    if (w < 768) await page.locator(".phoneAction").getByRole("button", { name: "More" }).click();
    await press(page, "Save draft");
    await expect(page.locator("h1")).toHaveText(/^SHB-00/);
    await expect(root.locator("[data-sums]")).toContainText("₹16,800.00");
    const url = new URL(page.url()).hash.slice(1),
      row = data.prepare("SELECT * FROM shut_hire_bills WHERE bill_no=?").get("KEH/INV/1026/" + w);
    expect([row.state, row.billed_paise, row.passed_paise]).toEqual(["DRAFT", 1680000, 1674000]);
    // 360 and 390 share one server: the first one takes its draft away again.
    if (w === 360) {
      await page.locator(".phoneAction").getByRole("button", { name: "More" }).click();
      await press(page, "Remove draft");
      await expect(page.locator("h1")).toHaveText("Shuttering hire and cost");
      return;
    }
    await press(page, "Send for approval");
    await expect(root).toContainText("Waiting with Ramesh P");
    for (const who of ["ramesh.p", "lakshmi.v"]) {
      await open(page, who, url);
      await root.getByRole("button", { name: "Approve", exact: true }).click();
      await expect
        .poll(() => data.prepare("SELECT count(*) n FROM wf_tasks t JOIN wf_instances i ON i.id=t.instance_id WHERE i.doc_id=? AND t.action='approve'").get(row.id).n)
        .toBe(who === "ramesh.p" ? 1 : 2);
    }
    await page.goto("/#" + url);
    await expect(root).toContainText("Approved on");
    await review("passed");
    expect(data.prepare("SELECT event_name e,amount_paise a FROM core_posting_queue WHERE doc_id=?").all(row.id)).toEqual([{ e: "shut.hire_bill.passed", a: 1674000 }]);
  },
  240000,
);
