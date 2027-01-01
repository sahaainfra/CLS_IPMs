import { expect } from "@playwright/test";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { seedNotes } from "../seeds/demo/subNotes.js";
import { seedLabour } from "../seeds/demo/subLabour.js";
import { qaDesk } from "../seeds/demo/qa.js";
import { openNcr } from "../src/server/modules/qa/ncrs.js";
import { planRepair } from "../src/server/modules/qa/ncrWork.js";
import { atomic } from "../src/server/modules/updates/store.js";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// ERP-107: the NCRs of 18 Dec 2026 at 10:40, with the measurements and the debit notes of
// Subcontracts.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  lake = "LVR-A",
  bridge = "NH44-B";
// A new person signs in a minute later, so that the limit of sign-ins is never met.
let late = 0,
  code,
  data,
  desk;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    // One transaction, as the demo seed does it: the numbers of its papers need one.
    atomic(db, () => {
      seedDashboard({ db, config });
      seedNotes({ db, config });
      seedLabour({ db, config });
    });
    desk = qaDesk(db, config);
  },
  () => clock + late,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-107/",
  ncr = (reference) => data.prepare("SELECT * FROM qa_ncrs WHERE reference=?").get(reference),
  button = (root, name) => root.getByRole("button", { name, exact: true });
// The Quality Manager decided on the day before; the site repairs today.
function weakJoint(w) {
  desk.at("2026-12-17 10:00");
  return atomic(data, () => weak(w));
}
function weak(w) {
  const made = desk.call(openNcr, "sunitha.k", {
    projectId: lake,
    originKind: "OTHER",
    kind: "WORKMANSHIP",
    severity: "MINOR",
    defect: "Edge of the slab broken, " + w,
    location: "Tower B, slab 12",
    wbsCode: lake + ".03.004",
    photoIds: [desk.photo("sunitha.k", lake, "e2e-edge-" + w, "2026-12-17 09:55")],
  }, undefined, "e2e-ncr-" + w);
  desk.call(planRepair, "murali.d", { version: made.version, disposition: "REPAIR", plan: "Cut back and cast again", planBy: "Our masons", dueOn: "2026-12-19" }, { id: made.id }, "e2e-plan-" + w);
  return made;
}
// A picture of the whole page: on a phone the page scrolls inside itself.
const wholePage = `nav[aria-label=Main]{position:static!important}
  @media (max-width:767px){.sitePage{max-height:none!important}.siteScroll{overflow:visible!important;flex:none!important}}`;
async function review(page, w, name, { full = true, root = ".sitePage" } = {}) {
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    if (root) await designD(page, root);
  }
  if (full) await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && { fullPage: true, style: wholePage }),
  });
}
everySize(
  "NCRs",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 768,
      // Both phone sizes share one server: 360 looks, the others also decide.
      act = w !== 360,
      bar = phone ? page.locator(".phoneAction") : root,
      as = (login) => {
        late += 61000;
        return projectSession(page, login, () => code);
      },
      row = (reference) => root.locator('[data-ncr="' + reference + '"]'),
      open = async (reference) => {
        const n = ncr(reference);
        await page.goto("/#/qa/ncrs?project=" + n.project_id + "&id=" + n.id);
        await expect(page.locator("h1")).toHaveText(reference);
        await expect(root.locator("[data-found]")).toBeVisible();
      },
      press = async (key) => {
        const b = bar.locator('[data-act="' + key + '"]').first();
        if (phone && !(await b.isVisible())) await bar.locator(".sheetToggle").click();
        await b.click();
      };
    await page.clock.setFixedTime(clock);
    // The register of the Quality Manager, with the filters.
    await as("murali.d");
    await page.goto("/#/qa/ncrs?project=all");
    await expect(row("NCR-0022")).toContainText("2 bill lines held");
    await expect(row("NCR-0022")).toContainText("Krishna Piling");
    await expect(row("NCR-0019")).toContainText("Murali D");
    if (w >= 768) await expect(row("NCR-0019")).toContainText("₹18,600.00");
    await expect(row("NCR-0020")).toContainText("Open");
    await review(page, w, "register");
    if (!phone) {
      await root.locator(".kitToolbar .sheetToggle").click();
      await review(page, w, "filters", { full: false, root: null });
      await dialog.getByLabel("Subcontractor", { exact: true }).selectOption({ label: "Bhavani Constructions" });
      await button(dialog, "Close").last().click();
      await expect(row("NCR-0022")).toHaveCount(0);
      await expect(row("NCR-0019")).toBeVisible();
    }
    // The cost of the honeycombing at the approved rates, and its one debit note.
    await open("NCR-0019");
    await expect(root.locator("[data-total]")).toHaveText("₹18,600.00");
    await expect(root.locator('[data-cost-line="Mason · Skilled"]')).toContainText("₹15,200.00");
    await expect(root.locator("[data-cost]")).toContainText("SDN-0003 · Disputed");
    await expect(root.locator("[data-cost]")).toContainText("Concrete came stiff from your plant");
    await expect(root.locator("[data-held]")).toHaveAttribute("data-held", "0");
    await review(page, w, "honeycomb");
    // The weak cubes of the pier, and the cores that are ordered.
    await open("NCR-0020");
    await expect(root.locator('[data-test="TRQ-0031"]')).toContainText("₹24,000.00");
    await expect(root.locator("[data-found]")).toContainText("30.20 MPa");
    await review(page, w, "cubes");
    // A Site Engineer repairs, and sees no money anywhere.
    const made = weakJoint(w);
    await as("kiran.j");
    await open(made.reference);
    await expect(root.locator("[data-plan]")).toContainText("Cut back and cast again");
    await root.locator('[data-act="cost"]').click();
    await dialog.locator('[data-line="1"]').getByLabel("Who or what").selectOption({ label: "Mason · Skilled" });
    await dialog.locator('[data-line="1"]').getByLabel("Man-days").fill("1.5");
    await dialog.locator("[data-add]").click();
    await dialog.locator('[data-line="2"]').getByLabel("Kind").selectOption("MATERIAL");
    await dialog.locator('[data-line="2"]').getByLabel("Who or what").selectOption({ label: "Cement OPC 53 grade · CEM-00019" });
    await dialog.locator('[data-line="2"]').getByLabel("Quantity").fill("0.05");
    await review(page, w, "cost-form", { full: false, root: null });
    await button(dialog, "Save").click();
    await expect(dialog).toHaveCount(0);
    await expect(root.locator('[data-cost-line="Mason · Skilled"]')).toContainText("1.5 man-days");
    await expect(root).not.toContainText("₹");
    expect(ncr(made.reference).rectification_paise).toBe(173700);
    await press("rectify");
    await expect(button(dialog, "Rectified")).toBeVisible();
    await review(page, w, "rectify-form", { full: false, root: null });
    await button(dialog, "Close").last().click();
    await page.goto("/#/qa/ncrs?project=" + lake);
    await button(phone ? bar : page.locator(".pageHeader"), "Raise NCR").click();
    await dialog.locator("select[name=place]").selectOption({ index: 1 });
    await dialog.getByLabel("What is wrong").fill("Cover block missing, " + w);
    await review(page, w, "raise-form", { full: false, root: null });
    await button(dialog, "Raise NCR").last().click();
    await expect(page.locator("h1")).toHaveText(/^NCR-00\d\d$/);
    await expect(root.locator("[data-plan]")).toContainText("The Quality Manager decides what is done");

    // The pile of P8: two lines of JMS-0003 wait until the last decision.
    await as("murali.d");
    await open("NCR-0022");
    if (!act || ncr("NCR-0022").status === "CLOSURE_REVIEW") {
      await expect(root.locator('[data-held-line="JMS-0003"]')).toHaveCount(2);
      await expect(root.locator("[data-hold]")).toBeVisible();
      await expect(root.locator("[data-found]")).toContainText("RFI-0215");
      await review(page, w, "held");
    }
    if (act) {
      await press("approve");
      await review(page, w, "close-form", { full: false, root: null });
      await button(dialog, "Agree and send on").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.locator("[data-with]")).toContainText("Venkat S");
      await as("mounika.s");
      data.prepare("UPDATE ctr_measurements SET state='APPROVED' WHERE reference='JMS-0003'").run();
      await page.goto("/#/ctr/ncr-holds?project=" + bridge);
      await expect(page.locator(".jmsPage")).toContainText("NCR-0022");
      await as("venkat.s");
      await open("NCR-0022");
      await press("approve");
      await button(dialog, "Close NCR").last().click();
      await expect(root.locator(".pourWord")).toHaveText("Closed");
      await expect(root.locator('[data-held-line="JMS-0003"]')).toHaveCount(0);
      await review(page, w, "closed");
      // Subcontracts may bill the lines now.
      await as("mounika.s");
      await page.goto("/#/ctr/ncr-holds?project=" + bridge);
      await expect(page.locator(".jmsPage")).not.toContainText("JMS-0003");
      await page.goto("/#/ctr/ready-to-bill?project=" + bridge);
      await expect(page.locator(".jmsPage")).toContainText("JMS-0003");
    }
    // Telugu and Hindi.
    await as("murali.d");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language } });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await page.goto("about:blank");
      await page.goto("/#/qa/ncrs?project=" + lake);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "NCR register"));
      await expect(row("NCR-0019")).toBeVisible();
      await review(page, w, "register-" + language);
      await open("NCR-0019");
      await review(page, w, "honeycomb-" + language);
    }
  },
  400000,
);
