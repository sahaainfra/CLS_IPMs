import { expect } from "@playwright/test";
import { qaDesk } from "../seeds/demo/qa.js";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// ERP-112: what waits in Quality on 18 Dec 2026 at 10:40, the approval of each record with
// its thread and its history, the Quality group, and the waiver of a point.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  lake = "LVR-A",
  bridge = "NH44-B";
// A new person signs in a minute later, so that the limit of sign-ins is never met.
let late = 0,
  code,
  data;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    qaDesk(db, config);
  },
  () => clock + late,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-112/",
  button = (root, name) => root.getByRole("button", { name, exact: true }),
  // A picture of the whole page: on a phone the page scrolls inside itself.
  wholePage = `nav[aria-label=Main]{position:static!important}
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
  "Quality approvals",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      wide = w >= 1024,
      phone = w < 768,
      as = (login) => {
        late += 61000;
        return projectSession(page, login, () => code);
      },
      go = async (path) => {
        await page.goto("about:blank");
        await page.goto("/#" + path);
      },
      row = (reference) => root.locator(`[data-ref="${reference}"]`),
      open = (reference) => (wide ? row(reference).locator("[data-open]") : row(reference)).click(),
      panel = (type) => root.locator(`[data-protocol="${type}"]`);

    // ---------- what waits for the Quality Manager ----------
    await as("murali.d");
    await go("/qa/approvals?project=all");
    await expect(page.locator("h1")).toHaveText("Quality approvals");
    await expect(row("NCR-0019").locator("[data-sla]")).toHaveText("Late");
    await expect(row("NCR-0019")).toContainText("Murali D");
    await expect(row("NCR-0019")).toContainText("13 Dec");
    await expect(row("NCR-0022").locator("[data-sla]")).toHaveText("On time");
    await expect(row("NCR-0022")).toContainText("17 Dec");
    await expect(row("NCR-0020").locator("[data-sla]")).toHaveText("Waiting for a test");
    await expect(row("NCR-0020")).toContainText("TRQ-0031 · Core test, pier P6 shaft · Due 22 Dec");
    await review(page, w, "approvals");
    await root.locator('[data-list="open"]').click();
    await expect(row("RFI-0144")).toContainText("Sunitha K");
    await expect(row("RFI-0144").locator("[data-sla]")).toHaveText("On time");
    await review(page, w, "approvals-all");
    await root.locator('[data-list="done"]').click();
    await expect(root.locator("[data-sla]").first()).toHaveText(/Approved|Rejected/);
    await review(page, w, "approvals-done");

    // ---------- one record: its approval at the top, its thread, its history ----------
    await root.locator('[data-list="me"]').click();
    await open("NCR-0019");
    await expect(page.locator("h1")).toHaveText("NCR-0019");
    const closure = panel("QA_NCR_CLOSURE");
    await expect(closure).toContainText("Severity and decision");
    await expect(closure).toContainText("The bill hold stays until Ramesh P approves");
    if (phone) {
      const first = await root.locator(".siteScroll > *").first().getAttribute("data-protocol");
      expect(first).toBe("QA_NCR_CLOSURE");
    }
    await review(page, w, "ncr");
    const state = () => JSON.stringify(data.prepare("SELECT status,version FROM qa_ncrs WHERE reference='NCR-0019'").get()),
      before = state();
    await button(closure, "Thread").click();
    await expect(closure).toContainText("Nothing is approved here");
    await closure.getByLabel("Comment").fill("Approved, looked at with RFI-0138 at " + w);
    await button(closure, "Send").click();
    await expect(closure.locator("li", { hasText: "at " + w }).first().getByRole("link", { name: "RFI-0138" })).toBeVisible();
    expect(state()).toBe(before);
    await review(page, w, "ncr-thread");
    await button(closure, "History").click();
    await expect(closure).toContainText("Sent for approval");
    await review(page, w, "ncr-history");
    await button(closure, "Approval").click();
    await expect(closure.getByRole("button", { name: /^Discussed in the thread/ })).toBeVisible();

    // ---------- the group of the project ----------
    await go("/qa/approvals?project=" + lake);
    await root.locator('[data-list="group"]').click();
    const group = root.locator(`[data-group="${lake}"]`);
    await expect(group.locator("summary").first()).toHaveText(/^\d+ people$/);
    await group.getByLabel("Comment").fill("PC-0053 waits for RFI-0144, seen at " + w);
    await button(group, "Send").click();
    await expect(group.getByRole("link", { name: "RFI-0144" }).first()).toBeVisible();
    await review(page, w, "group");

    // ---------- the signature of the client and the lifted hold point ----------
    await as("rajesh.v");
    await go(`/qa/inspection-requests?project=${bridge}&id=${data.prepare("SELECT id FROM qa_inspection_requests WHERE reference='RFI-0213'").get().id}`);
    const signed = panel("QA_INSPECTION_REQUEST");
    for (const words of ["Gopal K", "Rajesh V", "Online", "Signature of the client", "Sanjay M", "In the client's portal", "Lifted", "Attempt 1"])
      await expect(signed).toContainText(words);
    await expect(signed.locator('[data-linked="PC-0047"]')).toBeVisible();
    await review(page, w, "rfi-signed");

    // ---------- a waiver: asked by the Quality Engineer, decided by the Quality Manager ----------
    const point = data
      .prepare("SELECT id,title FROM qa_planned_points WHERE project_id=? AND kind='EMBEDMENTS' AND state='PLANNED' AND location LIKE '%slab 14%'")
      .get(lake),
      step = root.locator(`[data-step="${point?.id}"]`);
    await as("sunitha.k");
    await go("/qa/approvals?project=" + lake);
    await expect(row("RFI-0144").locator("[data-sla]")).toHaveText("On time");
    await open("RFI-0144");
    await expect(panel("QA_INSPECTION_REQUEST")).toContainText("Not lifted");
    await review(page, w, "rfi");
    if (w !== 390) {
      await go("/qa/hold-points?project=" + lake);
      await button(step, "Ask for a waiver").click();
      await dialog.getByLabel("Reason", { exact: true }).fill("The inserts come with the next slab, as the client wrote");
      await review(page, w, "waiver-ask", { full: false, root: null });
      await button(dialog, "Send for approval").click();
      await expect(step).toContainText("Waiver asked by Sunitha K");
      await expect(step).toContainText("With Murali D");
      await as("murali.d");
      await go("/qa/hold-points?project=" + lake);
      await expect(step).toContainText("Waiver asked by Sunitha K");
      await review(page, w, "waiver");
      await button(step, "Approval and thread").click();
      await expect(dialog).toContainText("The point stays open until Murali D approves");
      await review(page, w, "waiver-approval", { full: false, root: null });
      await button(dialog, "Close").last().click();
      await expect(dialog).toHaveCount(0);
      await button(step, "Agree").click();
      await button(dialog, "Agree").click();
      await expect(step).toContainText("Waived by Murali D");
    } else await as("murali.d");

    // ---------- Telugu and Hindi ----------
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language } });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await go("/qa/approvals?project=all");
      await expect(page.locator("h1")).toHaveText(say(language, "Quality approvals"));
      await expect(row("NCR-0019")).toBeVisible();
      await review(page, w, "approvals-" + language);
      await open("NCR-0019");
      await expect(closure).toContainText(say(language, "Severity and decision"));
      await review(page, w, "ncr-" + language);
    }

    // A Site Supervisor has the group, without the page of the approvals.
    await as("raju.b");
    await go(`/qa/inspection-requests?project=${lake}&q=group`);
    await expect(group).toContainText("PC-0053 waits for");
    // The storekeeper has none of it.
    await as("naresh.p");
    expect((await page.request.get("/api/v1/qa/approvals?projectId=" + lake)).status()).toBe(403);
  },
  500000,
);
