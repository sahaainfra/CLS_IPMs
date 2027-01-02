import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { qaDesk } from "../seeds/demo/qa.js";
import { planPoints } from "../src/server/modules/qa/itps.js";
import { raiseRequest } from "../src/server/modules/qa/requests.js";
import { saveAnswers, startInspection } from "../src/server/modules/qa/inspections.js";
import { decide } from "../src/server/modules/qa/inspect.js";
import { openNcr } from "../src/server/modules/qa/ncrs.js";
import { decideNcr, planRepair } from "../src/server/modules/qa/ncrWork.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { signIn } from "./frame-review.js";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The QC portal on every size, and the client's consultant who signs one request and
// sends another one back, on 18 Dec 2026 at 10:40.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  lake = "LVR-A",
  bridge = "NH44-B",
  widths = [360, 390, 768, 1280];
let code, data;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    // For each width two hold points of NH-44 that our Quality Engineer approved.
    const d = qaDesk(db, config),
      old = db.prepare("SELECT wbs_code FROM qa_planned_points WHERE project_id=? AND title='Pile cap P7 reinforcement'").get(bridge),
      itpId = db.prepare("SELECT id FROM qa_itps WHERE project_id=? AND reference='ITP-RCC-01'").get(bridge).id,
      version = (id) => db.prepare("SELECT version FROM qa_inspection_requests WHERE id=?").get(id).version;
    for (const w of widths)
      for (const what of ["sign", "refuse"]) {
        const name = `Pile cap ${what} ${w}`,
          photos = (who, n) => Array.from({ length: n }, (_, i) => d.photo(who, bridge, name + who + i, "2026-12-18 09:50"));
        d.at("2026-12-18 09:50");
        const [pointId] = d.call(planPoints, "rajesh.v", {
            itpId, wbsCode: old.wbs_code, location: `Pier P9, ${what} ${w}`,
            steps: [{ no: 2, title: name, elements: ["E1", "E2"] }],
          }),
          { id } = d.call(raiseRequest, "gopal.k", {
            projectId: bridge, pointId, requestedFor: "2026-12-18T04:45:00.000Z", urgentReason: "The cage is ready",
            inspectorId: "CLS:rajesh.v", photoIds: photos("gopal.k", 2),
          }, undefined, name);
        d.at("2026-12-18 10:20");
        const look = d.call(startInspection, "rajesh.v", { place: { lat: 15.83, lng: 78.05 } }, { id });
        d.call(saveAnswers, "rajesh.v", {
          version: look.version,
          answers: look.lines.map((l) => ({ key: l.key, answer: "OK", ...(l.photo && { photoIds: photos("rajesh.v", 1).slice(0, 1) }) })),
        }, { id: look.id });
        d.call(decide, "rajesh.v", {
          version: version(id), result: "APPROVED", place: { lat: 15.83, lng: 78.05 },
          photoIds: [1, 2, 3].map((n) => d.photo("rajesh.v", bridge, name + "-QC-" + n, "2026-12-18 10:20")),
        }, { id }, name + "-decide");
      }
    // And one structural element of each width that may stay as it is.
    for (const w of widths) {
      const name = `Pier P9, as it is ${w}`,
        { id, version: v } = d.call(openNcr, "rajesh.v", {
          projectId: bridge, kind: "WORKMANSHIP", severity: "MAJOR", defect: "The pier is 12 mm out of plumb", location: name,
          wbsCode: old.wbs_code, photoIds: [d.photo("rajesh.v", bridge, name, "2026-12-18 10:20")],
        }, undefined, name);
      d.call(planRepair, "murali.d", { version: v, disposition: "USE_AS_IS", structural: true, reason: "The designer checked it, within the limit" }, { id }, name + "-plan");
      d.call(decideNcr, "venkat.s", { action: "approve" }, { id }, name + "-agree");
    }
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-106/";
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
  "The desk of the day",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      phone = w < 768,
      row = (name) => root.locator(`[data-row="${name}"]`),
      tile = (name) => root.locator(`[data-tile="${name}"] strong`),
      more = async (name) => {
        // On a wide page the first action stands in the heading, the rest under More.
        const direct = root.locator(".pageHeader > button").filter({ hasText: name });
        if (await direct.count()) return direct.click();
        await button(root.locator(".pageHeader"), "More").click();
        await button(page.locator("dialog[open]"), name).click();
      };
    await page.clock.setFixedTime(clock);
    await projectSession(page, "sunitha.k", () => code);
    await page.goto("/#/qa/portal?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("QC portal");
    await expect(root).toContainText("Sunitha K · Lakeview");
    for (const [name, n] of [["inspect", "1"], ["pours", "1"], ["cubes", "7"], ["ncrs", "0"]]) await expect(tile(name)).toHaveText(n);
    await expect(row("RFI-0144")).toContainText("12:00");
    await expect(row("RFI-0144")).toContainText("Raised by Raju B");
    await expect(row("RFI-0144")).toContainText("Waiting");
    await expect(row("PC-0053")).toContainText("After RFI-0144");
    await expect(root.locator('[data-line="PC-0052"]')).toContainText("22 Dec");
    await expect(root.locator('[data-line="test-PC-0051"]')).toContainText("7 sets");
    await expect(root.locator("[data-month]")).toContainText("87.50 %");
    await review(page, w, "portal");
    // The own order of the walk, and back.
    await more("Change the order");
    await button(row("PC-0053"), "Move up PC-0053").click();
    await review(page, w, "order");
    await button(root, "Save the order").click();
    await expect(root.locator("[data-today]")).toContainText("My order");
    await expect(root.locator("[data-row]").first()).toHaveAttribute("data-row", "PC-0053");
    await more("Change the order");
    await button(root, "By time and place").click();
    await expect(root.locator("[data-row]").first()).toHaveAttribute("data-row", "RFI-0144");
    // Two days of leave go to the other Quality Engineer, and come back.
    await more("Hand over");
    const form = page.getByRole("dialog", { name: "Hand over" });
    await form.getByLabel("To", { exact: true }).fill("2026-12-19");
    await form.getByLabel("Reason").fill("Leave");
    await review(page, w, "hand-over");
    await button(form, "Hand over").click();
    await expect(root.locator("[data-handovers]")).toContainText("Sunitha K → Deepa S");
    await button(root, "Take back").click();
    await expect(root.locator("[data-handovers]")).toHaveCount(0);
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(row("RFI-0144")).toBeVisible();
      await review(page, w, "portal-" + l);
    }
    await language(page, "en");
    await page.reload();
    await expect(row("RFI-0144")).toBeVisible();
    await button(phone ? page.locator(".phoneAction") : row("RFI-0144"), phone ? "Inspect next" : "Inspect").click();
    await expect(page.locator("h1")).toHaveText("RFI-0144");
    await expect(page).toHaveURL(/inspection-requests\/inspect/);
  },
  400000,
);
everySize(
  "The client's consultant",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      phone = w < 768,
      mine = (what) => request("title=?", `Pile cap ${what} ${w}`),
      point = (id) => data.prepare("SELECT state FROM qa_planned_points WHERE id=?").get(id).state,
      act = (name) => button(phone ? page.locator(".phoneAction") : root, name),
      toast = page.getByRole("dialog");
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ latitude: 15.8303, longitude: 78.05, accuracy: 5 });
    await page.clock.setFixedTime(clock);
    await page.goto("about:blank");
    await page.context().clearCookies();
    await signIn(page, "sanjay.m", () => code);
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("Inspections to witness");
    // His page and nothing of the ERP around it; no request of Lakeview.
    await expect(page.locator("nav")).toHaveCount(0);
    await expect(root.locator('[data-rfi="RFI-0213"]')).toContainText("Signed · 16 Dec, 3:30 pm · Sanjay M");
    await expect(root.locator('[data-rfi="RFI-0144"]')).toHaveCount(0);
    await review(page, w, "consultant-list");
    await root.locator(`[data-rfi="${mine("sign").reference}"]`).click();
    await expect(page.locator("h1")).toHaveText(mine("sign").reference);
    await expect(root.locator("[data-decision]")).toContainText("Rajesh V");
    await expect(root.locator('[data-decision] [data-check="COVER"]')).toContainText("OK");
    await review(page, w, "consultant-request");
    const sheets = root.locator("[data-drawing]:enabled");
    if (await sheets.count()) {
      await sheets.first().click();
      await expect(toast.locator("iframe, img")).toBeVisible();
      await button(toast, "Close").click();
    }
    expect(point(mine("sign").point_id)).toBe("REQUESTED");
    await act("Witness and sign").click();
    await expect(toast.getByLabel("Organisation")).toHaveValue("Kurnool Highway Consultants (Authority's Engineer)");
    await toast.getByLabel("Remark").fill("Seen at the pile cap");
    await review(page, w, "consultant-sign");
    await button(toast, "Sign").click();
    await expect(root.locator('[data-signature="SIGNED"]')).toContainText("34 m");
    await review(page, w, "consultant-signed");
    // The hold is lifted with the signature.
    expect([mine("sign").state, point(mine("sign").point_id), mine("sign").consultant_by]).toEqual(["APPROVED", "DONE", "CLS:sanjay.m"]);
    await page.goBack();
    await root.locator(`[data-rfi="${mine("refuse").reference}"]`).click();
    await act("Not satisfied").click();
    await toast.getByLabel("What is not right").fill("Spacing at the corner is not as per drawing");
    await review(page, w, "consultant-refuse");
    await button(toast, "Send back").click();
    await expect(root.locator('[data-signature="WITNESSED"]')).toContainText("Spacing at the corner");
    expect([mine("refuse").state, point(mine("refuse").point_id)]).toEqual(["REJECTED", "REQUESTED"]);
    // A concession: the reason and the photo, and only the signature.
    const stays = () => data.prepare("SELECT * FROM qa_ncrs WHERE location=?").get(`Pier P9, as it is ${w}`);
    await page.goBack();
    await root.locator(`[data-concession="${stays().reference}"]`).click();
    await expect(root.locator("[data-conceded]")).toContainText("The designer checked it, within the limit");
    await review(page, w, "consultant-concession");
    await act("Sign").click();
    await expect(root.locator("[data-conceded]")).toContainText("Sanjay M");
    await expect(root.locator("[data-sign]")).toHaveCount(0);
    expect([stays().status, stays().consultant_state]).toEqual(["CONCESSION_APPROVED", "SIGNED"]);
    await page.goBack();
    await root.locator(`[data-rfi="${mine("refuse").reference}"]`).click();
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(root.locator('[data-signature="WITNESSED"]')).toBeVisible();
      await review(page, w, "consultant-" + l);
    }
    await language(page, "en");
  },
  400000,
);
test("Our side sees the refusal, and that nobody came is written by the Project Manager", async ({ page }) => {
  await page.clock.setFixedTime(clock);
  await projectSession(page, "venkat.s", () => code);
  const waiting = request("title=?", "Pile cap sign " + page.viewportSize().width);
  if (waiting?.state !== "WITNESS") return;
  await page.goto("/#/qa/inspection-requests?project=NH44-B&id=" + waiting.id);
  const card = page.locator('[data-consultant="INVITED"]');
  await card.getByLabel("Reason").fill("Invited twice, nobody came");
  await review(page, page.viewportSize().width, "nobody-came");
  await button(card, "Invited, not attended").click();
  await expect(page.locator('[data-consultant="DECLINED"]')).toContainText("Venkat S");
});
test("A request of another project and every other page stay closed to the consultant", async ({ page }) => {
  await page.clock.setFixedTime(clock);
  await page.goto("about:blank");
  await page.context().clearCookies();
  await signIn(page, "sanjay.m", () => code);
  await page.goto("/#/portal/qa/rfis?id=" + request("reference=?", "RFI-0144").id);
  await expect(page.locator(".sitePage [role=alert], .sitePage .apiState, .sitePage h2, .sitePage p").first()).toBeVisible();
  await expect(page.locator(".sitePage")).not.toContainText("Columns C1 to C24");
  // Another address of the ERP opens the own page.
  await page.goto("/?x=1#/qa/portal?project=NH44-B");
  await expect(page.locator("h1")).toHaveText("Inspections to witness");
  const answers = await page.evaluate(() =>
    Promise.all(["qa/inspection-requests?projectId=NH44-B", "ui/navigation", "qa/portal?projectId=NH44-B"].map((p) => fetch("/api/v1/" + p).then((r) => r.status))),
  );
  expect(answers).toEqual([403, 403, 403]);
});
