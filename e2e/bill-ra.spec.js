import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The bill to the client on every size, on 18 Dec 2026 at 10:40: Pavan R and Mounika S
// see what the server would bill, Harish N opens RA-18, and a draft runs to the client.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code, data;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-134/";
async function review(page, w, name, root = ".sitePage") {
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, root);
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  bar = (page, w) => (w < 768 ? page.locator(".phoneAction") : page.locator(".sitePage")),
  bill = (reference) => data.prepare("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC").get(reference),
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ language: l }),
        }),
      l,
    );
everySize(
  "RA-19 from the eligible work",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      word = (key) => root.locator(`[data-check-line="${key}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/client-bill-new?project=LVR-A");
    await expect(root.locator("[data-preview]")).toHaveAttribute("data-preview", "LVR-A/RA-19");
    await expect(root.locator(".cbTiles")).toContainText("₹74,50,150.00");
    await expect(root.locator('[data-part="Civil and structure"]')).toHaveAttribute("data-sum", "599015000");
    await expect(root.locator('[data-line="C-3.03"]')).toContainText("199.250 m³");
    await expect(root.locator('[data-line="C-3.03"]')).toContainText("₹19,12,800.00");
    await expect(root.locator('[data-site-open="Tower B, slab 14"]')).toContainText("Waiting for RFI");
    await expect(word("REGISTERS")).toHaveAttribute("data-word", "MISSING");
    await expect(root.locator("[data-missing]").first()).toHaveAttribute("data-missing", "1");
    await review(page, w, "new-bill");
    // One line stays for a later bill, and comes back.
    await button(root.locator('[data-line="C-2.08"]'), "Leave for later").click();
    await expect(root.locator('[data-left="C-2.08"]')).toContainText("Left out of this bill");
    await expect(root.locator(".cbTiles")).toContainText("₹54,37,350.00");
    await button(root.locator('[data-left="C-2.08"]'), "Take it in").click();
    await expect(root.locator(".cbTiles")).toContainText("₹74,50,150.00");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(root.locator(".cbTiles")).toContainText("₹74,50,150.00");
      await review(page, w, "new-bill-" + l);
    }
    await language(page, "en");
    await page.reload();
    await page.goto("/#/bill/bills/" + bill("LVR-A/RA-19").id + "/checklist");
    await expect(root.locator("[data-checklist]")).toHaveAttribute("data-missing", "1");
    await expect(word("REGISTERS")).toContainText("Attach the registers of the period");
    await expect(word("REGISTERS")).toContainText("Pavan R");
    await expect(page.locator('[data-submit="1"]')).toBeDisabled();
    await review(page, w, "checklist");
    await page.goto("/#/bill/client-bills?project=LVR-A&id=" + bill("LVR-A/RA-19").id);
    await expect(page.locator('[data-submit="1"]')).toBeDisabled();
    await expect(root.locator('[data-part="Lifts and E&M"]')).toHaveAttribute("data-sum", "146000000");
    await review(page, w, "draft");
  },
  400000,
);
everySize(
  "SPS-16 with two held stages",
  async (page, w) => {
    const root = page.locator(".sitePage");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/bill/client-bill-new?project=NH44-B");
    await expect(root.locator("[data-held-lines]")).toHaveAttribute("data-held-lines", "2");
    await expect(root.locator('[data-held-line="01-P-P8"]')).toContainText("NCR-0022");
    await expect(root.locator('[data-held-line="02-P-P6"]')).toContainText("NCR-0020");
    await expect(root.locator(".cbTiles")).toContainText("₹2,83,80,000.00");
    await expect(root.locator('[data-check-line="MIN_INTERIM_BILL"]')).toContainText("₹1,00,00,000.00 · not met (₹0.00)");
    await review(page, w, "held");
  },
  300000,
);
everySize(
  "RA-18 for the Billing Manager",
  async (page, w) => {
    const root = page.locator(".sitePage");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/client-bills?project=LVR-A");
    await expect(root.locator('[data-bill="LVR-A/RA-18"]')).toContainText("₹2,92,36,200.00");
    await review(page, w, "bills");
    const row = root.locator('[data-bill="LVR-A/RA-18"]');
    await (w < 768 ? row : row.getByRole("button")).click();
    await expect(root.locator("[data-bill-page]")).toContainText("Gross ₹2,92,36,200.00");
    const sums = await root.locator("[data-part]").evaluateAll((list) => list.map((e) => Number(e.getAttribute("data-sum"))));
    expect(sums).toEqual([2664000000, 259620000]);
    expect(sums[0] + sums[1]).toBe(2923620000);
    await expect(root.locator('[data-check-line="REGISTERS"]')).toHaveAttribute("data-word", "NOT_NEEDED");
    await expect(root.locator('[data-check-line][data-word="MISSING"]')).toHaveCount(0);
    await review(page, w, "ra-18");
    await page.goto("/#/bill/client-bills?project=LVR-A&q=checklist");
    // The thirteen lines of ERP-134, and the findings of the client's agency (ERP-109).
    await expect(root.locator("[data-contract-line]")).toHaveCount(14);
    await expect(root.locator('[data-contract-line="AGENCY"]')).toHaveCount(1);
    await review(page, w, "contract-lines");
  },
  300000,
);
// One run for the whole file: the draft is attached, released, approved, sent and revised.
test("A bill from the draft to the client and to its revision", async ({ page }) => {
  test.setTimeout(400000);
  const w = page.viewportSize().width;
  if (w !== 390 && w !== 1280) return;
  const root = page.locator(".sitePage"),
    sheet = page.getByRole("dialog"),
    steps = () =>
      data.prepare("SELECT count(*) n FROM wf_history h JOIN wf_instances i ON i.id=h.instance_id WHERE i.doc_id=? AND h.action='approve'").get(id).n,
    { id } = bill("LVR-A/RA-19");
  await page.clock.setFixedTime(clock);
  await projectSession(page, "pavan.r", () => code);
  await page.goto(`/#/bill/bills/${id}/checklist`);
  for (const kind of ["TEST_REGISTER", "MAS_REGISTER", "HINDRANCE_REGISTER"]) {
    await button(root.locator('[data-check-line="REGISTERS"]'), "Attach").click();
    await sheet.getByLabel("Paper").selectOption(kind);
    await sheet.locator("input[type=file]:not([capture])").setInputFiles({
      name: kind + ".png",
      mimeType: "image/png",
      buffer: readFileSync("seeds/demo/service-after.png"),
    });
    await expect(sheet.locator(".sitePhotoPick")).toContainText(kind);
    if (kind === "TEST_REGISTER") await review(page, w, "attach");
    await button(sheet, "Save").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(root.locator(`[data-paper="${kind}"]`)).toHaveCount(1);
  }
  await expect(root.locator('[data-check-line="REGISTERS"]')).toHaveAttribute("data-word", "DONE");
  await button(bar(page, w), "Send for check").click();
  await expect(root.locator("[data-bill-page]")).toHaveAttribute("data-state", "IN_APPROVAL");
  await review(page, w, "in-approval");
  for (const [n, who] of ["harish.n", "ramesh.p"].entries()) {
    await projectSession(page, who, () => code);
    await page.goto(`/#/bill/client-bills?project=LVR-A&id=${id}`);
    await button(page, "Approve").first().click();
    await expect.poll(steps).toBe(n + 1);
  }
  await expect.poll(() => bill("LVR-A/RA-19").state).toBe("APPROVED");
  await page.reload();
  await button(bar(page, w), "Send to the client").click();
  await sheet.getByLabel("Inward number of the client").fill("SC/IN/2026/1188");
  await review(page, w, "send");
  await button(sheet, "Send to the client").click();
  await expect(root.locator("[data-bill-page]")).toHaveAttribute("data-state", "SUBMITTED");
  await expect(root.locator("[data-bill-page]")).toContainText("2 Jan 2027");
  await button(bar(page, w), "Revise the bill").click();
  await sheet.getByLabel("Reason").fill("The client returned it: wrong page of the book");
  await button(sheet, "Make the next revision").click();
  await expect(root.locator("[data-bill-page]")).toHaveAttribute("data-bill-page", "LVR-A/RA-19 Rev 1");
  await expect(root.locator('[data-revision="0"]')).toContainText("Superseded");
  await review(page, w, "revision");
});
