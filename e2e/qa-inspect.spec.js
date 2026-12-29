import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { qaDesk } from "../seeds/demo/qa.js";
import { planPoints } from "../src/server/modules/qa/itps.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The inspection of a request: element by element on every size, and on the phone
// without signal, on 18 Dec 2026 at 10:40.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  lake = "LVR-A",
  widths = [360, 390, 768, 1280];
let code, data;
test.beforeEach(({ page }) => {
  page.on("console", (m) => m.type() === "error" && console.log("PAGE " + m.text().slice(0, 1500)));
});
usePersonalServer(
  ({ db, config }) => {
    data = db;
    // Three columns of a level for each width, asked for by Raju B this morning.
    const d = qaDesk(db, config);
    d.at("2026-12-18 10:00");
    const itpId = db.prepare("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'").get(lake).id;
    for (const w of widths) {
      const [pointId] = d.call(planPoints, "sunitha.k", {
        itpId, wbsCode: lake + ".03.004", location: "Tower B · Columns, bay " + w,
        steps: [{ no: 2, title: "Columns of bay " + w + " reinforcement", elements: ["C1", "C2", "C3"] }],
      });
      d.call(raiseRequest, "raju.b", {
        projectId: lake, pointId, requestedFor: "2026-12-18T09:30:00.000Z", inspectorId: "CLS:sunitha.k",
        photoIds: [1, 2].map((n) => d.photo("raju.b", lake, "bay-" + w + "-" + n, "2026-12-18 09:50")),
      }, undefined, "bay-" + w);
    }
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-104/";
async function review(page, w, name, root = ".sitePage") {
  await page.evaluate(() => scrollTo(0, 0));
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
  request = (sql, value) => data.prepare("SELECT * FROM qa_inspection_requests WHERE " + sql).get(value),
  picture = (name) => ({
    name: name + ".png",
    mimeType: "image/png",
    buffer: readFileSync("seeds/demo/service-" + name + ".png"),
  }),
  // The buttons of the decision stand in the bar of the phone or on the page.
  decide = (page, w, result) => page.locator((w < 768 ? ".phoneAction" : ".sitePage") + ' [data-decide="' + result + '"]'),
  answer = (root, key, pick) => root.locator('[data-check="' + key + '"] [data-pick="' + pick + '"]').click(),
  strip = async (root, names) => {
    for (const name of names) {
      const before = Number(await root.locator("[data-strip]").getAttribute("data-strip"));
      await root.locator(".lookPhotos input[capture]").setInputFiles(picture(name));
      await expect(root.locator("[data-strip]")).toHaveAttribute("data-strip", String(before + 1));
    }
  },
  saved = (root) => expect(root.locator("[data-saved]")).toHaveAttribute("data-saved", "true", { timeout: 20000 }),
  here = (page, latitude) => page.context().setGeolocation({ latitude, longitude: 78.48, accuracy: 5 }),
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
  "Inspect",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = () => request("title=?", "Columns of bay " + w + " reinforcement"),
      place = root.locator("[data-metres]");
    await page.context().grantPermissions(["geolocation"]);
    await here(page, 17.4108);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "sunitha.k", () => code);
    // From the request to its inspection.
    await page.goto("/#/qa/inspection-requests?project=LVR-A&id=" + row().id);
    await button(w < 768 ? page.locator(".phoneAction") : root, "Inspect").click();
    await expect(page.locator("h1")).toHaveText(row().reference);
    await expect(place).toContainText("1.2 km from site");
    await expect(root.locator('[data-drawing="LVR-STR-TB-112"]')).toContainText("Rev C");
    await expect(root.locator("[data-check]")).toHaveCount(4);
    // Nothing is entered before the start, and nothing decided far from the site.
    await expect(root.locator('[data-pick="OK"]').first()).toBeDisabled();
    await review(page, w, "start");
    await button(w < 768 ? page.locator(".phoneAction") : root, "Start inspection").click();
    await saved(root);
    await expect(root).toContainText("You are too far from the site");
    await here(page, 17.4003);
    await button(root, "Check again").click();
    await expect(place).toContainText("At site · 34 m");
    // C1 and C3 first: C2 stays open.
    await root.locator('[data-element="C2"]').click();
    for (const k of ["BARS", "COVER", "LAPS", "CLEAN"]) await answer(root, k, "OK");
    await strip(root, ["before", "after", "before"]);
    await saved(root);
    await expect(decide(page, w, "APPROVED")).toBeEnabled();
    await review(page, w, "ready");
    await decide(page, w, "APPROVED").click();
    await expect(page.getByRole("dialog")).toContainText("C1, C3");
    await button(page.getByRole("dialog"), "Approve").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(root.locator("[data-chosen]")).toHaveAttribute("data-chosen", "1");
    expect([row().state, row().finalized_at]).toEqual(["INSPECTING", null]);
    // C2 has a checklist of its own. Not OK needs a photo, and a hold line a rejection.
    await expect(root.locator('[data-answer="OK"]')).toHaveCount(0);
    // One line more, for this request alone (ERP-110).
    await button(root, "Add a line").click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Line", { exact: true }).fill("Bars wiped dry after the rain");
    await form.getByLabel("What is entered").selectOption("YES_NO");
    await form.getByLabel("Reason").fill("It rained this morning");
    await review(page, w, "add-line");
    await button(form, "Save").click();
    await expect(form).toHaveCount(0);
    await expect(root.locator("[data-check]")).toHaveCount(5);
    await expect(root.locator('[data-check="EXTRA_1"] [data-pick="OK"]')).toHaveText("Yes");
    for (const k of ["BARS", "LAPS", "CLEAN", "EXTRA_1"]) await answer(root, k, "OK");
    await answer(root, "COVER", "NOT_OK");
    await expect(root.locator('[data-check="COVER"]')).toContainText("Add a photo");
    await root.locator('[data-check="COVER"] input[capture]').setInputFiles(picture("before"));
    await root.locator('[data-check="COVER"] .lookNote').fill("No blocks at two sides");
    await strip(root, ["after", "before"]);
    await saved(root);
    await expect(decide(page, w, "APPROVED")).toBeDisabled();
    await expect(decide(page, w, "REJECTED")).toBeEnabled();
    await review(page, w, "not-ok");
    await decide(page, w, "REJECTED").click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Reason").selectOption("COVER");
    await sheet.getByLabel("Remark of the inspection").fill("Cover blocks missing at C2");
    await sheet.getByLabel(/^Corrected at once/).check();
    await sheet.getByLabel("What is corrected").fill("Blocks are placed at C2 now");
    await review(page, w, "reject");
    await button(sheet, "Reject").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Both decisions stand on the request, each with its own evidence.
    await expect(root.locator("[data-decision]")).toHaveCount(2);
    await expect(root.locator('[data-decision="1"]')).toContainText("Approved");
    await expect(root.locator('[data-decision="2"]')).toContainText("Cover blocks missing at C2");
    await expect(root.locator("[data-partial]")).toContainText("2 / 3");
    await page.reload();
    await expect(root.locator("[data-decision]")).toHaveCount(2);
    await review(page, w, "decided");
    // The page in the other languages, on the request that waits.
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#/qa/inspection-requests/inspect?project=LVR-A&id=" + request("reference=?", "RFI-0144").id);
      await page.reload();
      await expect(root.locator("[data-check]")).toHaveCount(6);
      await expect(place).toBeVisible();
      await review(page, w, "start-" + l);
    }
    await language(page, "en");
  },
  400000,
);
// Sunitha at the columns of level 12: the checklist and the photos without signal,
// the decision when the signal is back.
test("An inspection without signal", async ({ page }) => {
  test.setTimeout(240000);
  if (page.viewportSize().width !== 390) return;
  const root = page.locator(".sitePage"),
    id = request("reference=?", "RFI-0144").id,
    now = () => request("reference=?", "RFI-0144"),
    look = () => data.prepare("SELECT * FROM qa_inspections WHERE request_id=?").get(id),
    given = () => data.prepare("SELECT count(*) n FROM qa_inspection_answers a JOIN qa_inspections i ON i.id=a.inspection_id WHERE i.request_id=?").get(id).n,
    pour = data.prepare("SELECT id FROM qa_pour_cards WHERE reference='PC-0053'").get().id,
    held = () => page.evaluate((id) => fetch("/api/v1/qa/pour-cards/" + id).then((r) => r.json()).then((x) => x.data.holdWords), pour);
  await page.context().grantPermissions(["geolocation"]);
  await here(page, 17.4003);
  await page.clock.setFixedTime(clock);
  await projectSession(page, "sunitha.k", () => code);
  await page.goto("/#/qa/inspection-requests/inspect?project=LVR-A&id=" + id);
  await expect(root.locator("[data-metres]")).toContainText("At site · 34 m");
  expect(await held()).toBe("Shuttering RFI-0144, Sunitha K");
  await page.context().setOffline(true);
  await button(page.locator(".phoneAction"), "Start inspection").click();
  for (const k of ["COVER", "LINE", "PROPS", "JOINTS", "CLEAN", "OWN_1"]) await answer(root, k, "OK");
  // The line that the project added asks for a photo of its own (ERP-110).
  await root.locator('[data-check="OWN_1"] input[capture]').setInputFiles(picture("after"));
  await expect(root.locator('[data-check="OWN_1"] [data-shots]')).toHaveAttribute("data-shots", "1");
  await strip(root, ["before", "after", "before"]);
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  await expect(page.locator(".phoneAction")).toContainText("Decide when online (protocol)");
  for (const result of ["APPROVED", "REJECTED"]) await expect(decide(page, 390, result)).toBeDisabled();
  await review(page, 390, "offline");
  expect([now().state, look()]).toEqual(["SUBMITTED", undefined]);
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  await saved(root);
  expect([now().state, given(), look().entered_offline, JSON.parse(look().photo_ids_json).length]).toEqual(["INSPECTING", 6, 1, 3]);
  await expect(decide(page, 390, "APPROVED")).toBeEnabled();
  await review(page, 390, "online-again");
  await decide(page, 390, "APPROVED").click();
  await button(page.getByRole("dialog"), "Approve").click();
  await expect(root.locator('[data-request="RFI-0144"]')).toContainText("Approved");
  expect([now().state, now().decided_by]).toEqual(["APPROVED", "CLS:sunitha.k"]);
  await review(page, 390, "approved");
  // The pour card of these columns is not held by the shuttering any more.
  expect(await held()).toBe("");
});
test("Who may not inspect sees no form", async ({ page }) => {
  await page.clock.setFixedTime(clock);
  await projectSession(page, "ramesh.p", () => code);
  await page.goto("/#/qa/inspection-requests/inspect?project=LVR-A&id=" + request("reference=?", "RFI-0144").id);
  await expect(page.locator(".sitePage")).toContainText("This request is not with you");
  await expect(page.locator("[data-decide]")).toHaveCount(0);
});
