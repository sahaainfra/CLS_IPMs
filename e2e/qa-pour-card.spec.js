import { expect } from "@playwright/test";
import { qaDesk } from "../seeds/demo/qa.js";
import { decide } from "../src/server/modules/qa/inspect.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// ERP-105: no concrete before the OK, on 18 Dec 2026 at 10:40.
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
    desk = qaDesk(db, config);
    // The request for the concrete of the columns is approved; only its pour card holds it.
    db.prepare("UPDATE wf_instances SET status='APPROVED' WHERE doc_id=(SELECT id FROM rmc_pours WHERE project_id=? AND source_code='PR-12')").run(lake);
  },
  () => clock + late,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-105/",
  find = (table, column, value) => data.prepare(`SELECT * FROM ${table} WHERE ${column}=?`).get(value),
  card = (reference) => find("qa_pour_cards", "reference", reference),
  button = (root, name) => root.getByRole("button", { name, exact: true });
// Sunitha K looks at the shuttering and approves it, as on her phone.
function approveShuttering() {
  const r = find("qa_inspection_requests", "reference", "RFI-0144"),
    at = "2026-12-18 10:41";
  desk.at(at);
  const x = desk.call(startInspection, "sunitha.k", { place: { lat: 17.4, lng: 78.48 } }, { id: r.id }, "e2e-start");
  desk.call(saveAnswers, "sunitha.k", {
    version: x.version,
    answers: x.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.photo && { photoIds: [desk.photo("sunitha.k", lake, "pour-" + l.key, at)] }) })),
  }, { id: x.id }, "e2e-answers");
  desk.call(decide, "sunitha.k", {
    version: find("qa_inspection_requests", "id", r.id).version,
    result: "APPROVED",
    place: { lat: 17.4, lng: 78.48 },
    photoIds: [1, 2, 3].map((n) => desk.photo("sunitha.k", lake, "pour-look-" + n, at)),
  }, { id: r.id }, "e2e-decide");
}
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
    ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
  });
}
everySize(
  "Pour cards and hold points",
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
      row = (id) => root.locator('[data-card="' + id + '"]'),
      openCard = async (reference) => {
        const c = card(reference);
        await page.goto("/#/qa/pour-cards?project=" + c.project_id + "&id=" + c.id);
        await expect(page.locator("h1")).toHaveText(reference);
        await expect(root.locator('[data-kind="REINFORCEMENT"]').first()).toBeVisible();
      },
      // On a phone the second button may stand behind the three dots.
      press = async (key) => {
        const b = bar.locator('[data-act="' + key + '"]');
        if (!(await b.count())) await bar.getByRole("button").last().click();
        await page.locator('[data-act="' + key + '"]').first().click();
      };
    await page.clock.setFixedTime(clock);
    // The Site Engineer reads what holds each pour.
    await as("kiran.j");
    await page.goto("/#/qa/pour-cards?project=" + lake);
    await expect(row("PC-0053")).toContainText("Held");
    await expect(row("PC-0053")).toContainText("RFI-0144");
    await expect(row("PC-0053")).toContainText("Locked at the plant");
    await expect(row("PC-0051")).toContainText("Poured");
    await review(page, w, "cards");
    await button(phone ? bar : page.locator(".pageHeader"), "Make a pour card").click();
    await expect(dialog.getByLabel("Place")).toBeVisible();
    await review(page, w, "new", { full: false, root: null });
    await button(dialog, "Close").last().click();
    await openCard("PC-0053");
    await expect(root.locator("[data-gate]")).toContainText("Shuttering RFI-0144");
    await expect(root.locator("[data-lock]")).toContainText("Pour card PC-0053 is not released: Shuttering RFI-0144 waiting with Sunitha K");
    await expect(bar.locator('[data-act="submit"]')).toBeDisabled();
    await expect(page.locator(phone ? ".actionNote" : ".pourWaits")).toHaveText("Waits for RFI-0144");
    await review(page, w, "held");
    // The points of the ITPs, place by place.
    await page.goto("/#/qa/hold-points?project=" + lake);
    const slab = root.locator('[data-place="Tower B, slab 14"]');
    await expect(slab.locator("[data-step]")).toHaveCount(7);
    await expect(slab).toContainText("PC-0052");
    await expect(button(root, "Waive")).toHaveCount(0);
    await review(page, w, "points");

    // The control room shows the lock, and the plant cannot release.
    await as("ravi.t");
    await page.goto("/#/rmc/control?project=" + lake + "&id=" + find("rmc_pours", "id", card("PC-0053").rmc_requisition_id).id);
    const plan = page.locator(".rmcPlan");
    await page.locator(".rmcQueue .workRow").filter({ hasText: "Columns, level 12" }).click();
    if (card("PC-0053").state === "DRAFT") await expect(plan.locator(".rmcLock")).toContainText("Pour card PC-0053 is not released");
    await expect(plan.getByText("Release to batching")).toBeVisible();
    if (card("PC-0053").state === "DRAFT") await expect(plan.getByRole("button", { name: "Release to batching" })).toBeDisabled();
    await noOverflow(page);
    await plan.screenshot({ path: pictures + "plant-" + w + ".png" });
    if (act) {
      approveShuttering();
      await as("kiran.j");
      await openCard("PC-0053");
      await expect(root.locator(".pourWord")).toHaveText("Ready for check");
      await press("submit");
      await button(dialog, "Send for check").click();
      await expect(dialog).toHaveCount(0);
      // The Quality Engineer ticks every check at the element.
      await as("sunitha.k");
      await openCard("PC-0053");
      await press("check");
      const last = button(dialog, "Checked, send on");
      await expect(last).toBeDisabled();
      for (const line of await dialog.locator("[data-check]").all()) await line.locator("input[type=checkbox]").check();
      await expect(last).toBeEnabled();
      await review(page, w, "check", { full: false, root: null });
      await last.click();
      await expect(dialog).toHaveCount(0);
      // The Project Manager of the other project has no say, the own one gives it.
      await as("venkat.s");
      const id = card("PC-0053").id,
        no = await page.request.post("/api/v1/qa/pour-cards/" + id + "/release", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { version: card("PC-0053").version } });
      expect([403, 404]).toContain(no.status());
      await as("ramesh.p");
      await openCard("PC-0053");
      await expect(root.locator(".pourWord")).toHaveText("Ready to release");
      await press("release");
      await review(page, w, "permission", { full: false, root: null });
      await button(dialog, "Give pouring permission").last().click();
      await expect(root.locator(".pourWord")).toHaveText("Released");
      await expect(root.locator("[data-lock]")).toHaveCount(0);
      await review(page, w, "released");
      // Now the plant may.
      await as("ravi.t");
      await page.goto("/#/rmc/control?project=" + lake);
      await page.locator(".rmcQueue .workRow").filter({ hasText: "Columns, level 12" }).click();
      await expect(plan.locator(".rmcLock")).toContainText("PC-0053");
      await plan.getByRole("button", { name: "Release to batching" }).click();
      await expect.poll(() => find("rmc_pours", "id", card("PC-0053").rmc_requisition_id).production_state).toBe("SCHEDULED");
    }

    // The Quality Manager waives a point with a reason.
    await as("murali.d");
    await page.goto("/#/qa/hold-points?project=" + lake);
    const inserts = slab.locator("[data-step]").filter({ hasText: "Slab 14 embedments" });
    if (act) {
      await button(inserts, "Waive").click();
      await dialog.getByLabel("Reason", { exact: true }).fill("No inserts in this slab, the electrical drawing shows none");
      await review(page, w, "waive", { full: false, root: null });
      await button(dialog, "Waive").last().click();
      await expect(inserts).toContainText("Waived by Murali D");
      await expect(button(inserts, "Open again")).toBeVisible();
      await review(page, w, "waived");
    }

    // The pour of this morning, with its loads and its cubes.
    await as("gopal.k");
    await openCard("PC-0047");
    await expect(root.locator('[data-loads="18"]')).toContainText("18 / 26");
    await expect(root.locator('[data-loads="18"]')).toContainText("95 to 120 mm");
    await expect(root.locator('[data-loads="18"]')).toContainText("3 / 6");
    await expect(root.locator("[data-concrete]")).toContainText("75 to 125 mm");
    await review(page, w, "pouring");
    await press("cubes");
    await expect(dialog.getByLabel("Load")).toBeVisible();
    await review(page, w, "cubes", { full: false, root: null });
    await button(dialog, "Close").last().click();

    // Telugu and Hindi.
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language } });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await page.goto("about:blank");
      await page.goto("/#/qa/pour-cards?project=" + bridge);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Pour cards"));
      await expect(row("PC-0047")).toBeVisible();
      await review(page, w, "cards-" + language);
      await openCard("PC-0047");
      await review(page, w, "pouring-" + language);
      await page.goto("/#/qa/hold-points?project=" + bridge);
      await expect(root.locator("[data-step]").first()).toBeVisible();
      await review(page, w, "points-" + language);
    }
  },
  400000,
);
