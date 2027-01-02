import { expect, test } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The permits to work on 18 Dec 2026 at 10:40: asked for from the work, issued at the
// place, authorised online, and the work that stands still without one.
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
const pictures = "audit-reports/fresh-ui/ERP-118/";
async function review(page, w, name, { full = true, own = ".sitePage" } = {}) {
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, own);
  }
  if (full)
    await page.evaluate(() => {
      scrollTo(0, 0);
      document.querySelectorAll(".siteScroll").forEach((e) => e.scrollTo(0, 0));
    });
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  bar = (page, w) => page.locator(w < 700 ? ".phoneAction" : ".sitePage"),
  one = (sql, ...args) => data.prepare(sql).get(...args),
  item = (reference) => one("SELECT id FROM site_work_items WHERE reference=?", reference).id,
  row = (id) => one("SELECT * FROM hse_permits WHERE id=?", id);
async function language(page, value) {
  const res = await page.request.put("/api/v1/iam/me/language", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { language: value },
  });
  expect(res.ok()).toBeTruthy();
  await page.goto("about:blank");
}
async function open(page, path, title) {
  await page.goto("/#" + path);
  await expect(page.locator("h1")).toHaveText(title);
}
async function atSite(page) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 17.4, longitude: 78.48, accuracy: 5 });
}
// The Safety Engineer at the place: line by line, the photos, the PPE.
async function issueAt(page, w, id, look = null) {
  const pick = (name) => page.locator(`[data-pick="${name}"]`).first();
  await projectSession(page, "anil.r", () => code);
  await page.goto("/#/hse/permits?project=LVR-A&id=" + id);
  await button(bar(page, w), "Issue at the place").click();
  await expect(page.locator(".checkLine")).toContainText("Harness anchored to a rated point");
  await look?.("issue-line");
  for (const answer of ["YES", "YES", "NA", "YES"]) await pick(answer).click();
  const end = page.locator("#permit-issue");
  for (const n of [1, 2]) {
    await end.locator("input[type=file]:not([capture])").setInputFiles("seeds/demo/service-before.png");
    await expect(end.locator(`[data-photos="${n}"]`)).toBeVisible();
  }
  await end.getByRole("checkbox").check();
  await look?.("issue-end");
  await button(page, "Issue").first().click();
  await expect(page.locator("[data-permit-page]")).toHaveAttribute("data-state", "ISSUED");
}
async function authorise(page, w, id) {
  const dialog = page.getByRole("dialog");
  await page.goto("/#/hse/permits?project=LVR-A&id=" + id);
  await button(bar(page, w), "Authorise").click();
  await button(dialog, "Authorise").click();
  await expect(dialog).toHaveCount(0);
}

everySize(
  "a permit from the work: the request, the issue at the place, the authorisation",
  async (page, w) => {
    const look = (name) => review(page, w, name);
    await page.clock.setFixedTime(clock);
    await atSite(page);
    await projectSession(page, "raju.b", () => code);
    await open(page, `/hse/permit-request?project=LVR-A&q=w~${item("WI-0106")}~WAH~`, "Request permit");
    await expect(page.locator('[data-why="HEIGHT"]')).toHaveText("Type picked by the server: Work at height (Height 42 m)");
    const refused = page.locator('[data-worker="BHV-W-114"]');
    await expect(refused).toContainText("Height training ended on 12 Dec 2026");
    await expect(refused).toContainText("Refused");
    await expect(page.locator('[data-worker="BHV-W-101"]')).toContainText("Ready");
    await expect(page.locator("[data-crew]")).toHaveAttribute("data-refused", "2");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("2026-12-19T08:00");
    await look("request");
    await button(page, "Send for issue").first().click();
    const paper = page.locator("[data-permit-page]");
    await expect(paper).toHaveAttribute("data-state", "REQUESTED");
    await expect(paper.locator("[data-crew]")).toHaveAttribute("data-crew", "22");
    const id = one("SELECT id FROM hse_permits WHERE reference=?", await paper.getAttribute("data-permit-page")).id;
    await issueAt(page, w, id, look);
    await projectSession(page, "ramya.d", () => code);
    await open(page, "/hse/permit-approvals?project=LVR-A", "Permits waiting for me");
    await expect(page.locator('[data-what="AUTHORISE"] [data-permit="' + row(id).reference + '"]')).toBeVisible();
    await look("approvals");
    await authorise(page, w, id);
    await expect(paper).toHaveAttribute("data-state", "SCHEDULED");
    await expect(paper.locator('.permitProtocol [data-step="AUTHORISED"]')).toContainText("Ramya D");
    await expect(paper.locator('.permitProtocol [data-step="ISSUED"]')).toContainText("Anil R");
    await look("permit");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#/hse/permits?project=LVR-A&id=" + id);
      await expect(paper).toContainText(say(l, "Gate log of this work"));
      await look("permit-" + l);
    }
    await language(page, "en");
  },
  420000,
);

everySize(
  "the board, the register and the work that is held",
  async (page, w) => {
    const look = (name) => review(page, w, name),
      column = (site, name) => page.locator(`[data-site="${site}"] [data-column="${name}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/permit-board?project=all", "Permit board");
    await expect(column("LVR-A", "active")).toContainText("PTW-0311");
    await expect(column("NH44-B", "waiting")).toContainText("PTW-0210");
    await expect(column("NH44-B", "open")).toContainText("PTW-0205");
    await expect(column("NH44-B", "refused")).toContainText("PTW-0209");
    await expect(page.locator('[data-held-item="WI-0102"]')).toContainText("PTW-0312");
    await look("board");
    await open(page, "/hse/permits?project=all", "Permits to work");
    await expect(page.locator("[data-permits]")).not.toHaveAttribute("data-permits", "0");
    await look("register");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/permit-board?project=all", say(l, "Permit board"));
      await expect(column("NH44-B", "open")).toContainText("PTW-0205");
      await look("board-" + l);
      await projectSession(page, "naveen.t", () => code);
    }
    await language(page, "en");
    await projectSession(page, "raju.b", () => code);
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, `/hse/permit-request?project=LVR-A&q=w~${item("WI-0101")}~WAH~`, say(l, "Request permit"));
      await expect(page.locator("[data-crew]")).toHaveAttribute("data-refused", "2");
      await look("request-" + l);
    }
    await language(page, "en");
    await open(page, "/hse/permit-request?project=LVR-A", "Request permit");
    await expect(page.locator('[data-item="WI-0106"]')).toContainText("WAH");
    await look("request-work");
    // The red band of the work desk, with the permit that waits.
    await projectSession(page, "gopal.k", () => code);
    await page.goto("/#/site/desk?project=NH44-B&id=" + item("WI-0207"));
    await expect(page.locator('[data-hold="HOT"]')).toContainText("PTW-0210");
    await look("desk-held");
    await projectSession(page, "ramesh.p", () => code);
    await page.goto("/#/qa/pour-cards?project=LVR-A&id=" + one("SELECT id FROM qa_pour_cards WHERE reference='PC-0052'").id);
    await expect(page.locator('[data-permits="MISSING"]')).toContainText("Permits for the pour (work at height, excavation) active");
    await look("pour-card");
  },
  420000,
);

// A refused call and lost signal write into the console of the browser, so these stand
// outside everySize.
test("asked for without signal, sent later, issued and authorised: then the work starts", async ({ page }, info) => {
  test.setTimeout(300000);
  const w = page.viewportSize().width;
  await page.clock.setFixedTime(clock);
  await atSite(page);
  // No other permit at the slab edge: the work of tomorrow is held until the new one.
  data.prepare("UPDATE hse_permits SET state='CLOSED',handed_back_at=?,closed_at=? WHERE reference='PTW-0311'").run("2026-12-18T05:00:00.000Z", "2026-12-18T05:05:00.000Z");
  await projectSession(page, "kiran.j", () => code);
  const desk = "/#/site/desk?project=LVR-A&id=" + item("WI-0106");
  await page.goto(desk);
  await expect(page.locator('[data-hold="WAH"]')).toBeVisible();
  await button(bar(page, w), "Start").click();
  await expect(page.getByRole("alert").filter({ hasText: "Held: no active permit for work at height" })).toBeVisible();
  await projectSession(page, "raju.b", () => code);
  await open(page, `/hse/permit-request?project=LVR-A&q=w~${item("WI-0101")}~WAH~`, "Request permit");
  await expect(page.locator('[data-worker="BHV-W-114"]')).toContainText("Refused");
  await page.context().setOffline(true);
  await page.getByLabel("From", { exact: true }).fill("2026-12-18T10:30");
  await page.getByLabel("To", { exact: true }).fill("2026-12-18T16:30");
  await page.getByLabel("Why it is urgent").fill("Edge open, the crew is waiting");
  await review(page, info.project.name, "request-offline");
  await button(page, "Send for issue").first().click();
  await expect(page.getByText("Kept on this phone. It goes out when there is signal.")).toBeVisible();
  await expect(page.locator("[data-entry]")).toHaveCount(1);
  expect(one("SELECT count(*) n FROM hse_permits WHERE raised_offline=1").n).toBe(0);
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("[data-entry]")).toHaveCount(0, { timeout: 30000 });
  const { id } = one("SELECT id FROM hse_permits WHERE raised_offline=1");
  expect(one("SELECT count(*) n FROM hse_permit_workers WHERE permit_id=? AND state='REFUSED'", id).n).toBe(2);
  await issueAt(page, w, id);
  await projectSession(page, "ramya.d", () => code);
  await authorise(page, w, id);
  await expect(page.locator("[data-permit-page]")).toHaveAttribute("data-state", "ACTIVE");
  await expect(page.locator(".permitBar").first()).toContainText("left");
  await projectSession(page, "kiran.j", () => code);
  await page.goto(desk);
  await expect(page.locator("[data-hold]")).toHaveCount(0);
  await button(bar(page, w), "Start").click();
  await expect(page.locator(".siteHead")).toContainText("Working");
});

test("welding without a permit does not start, and the refusal stands on the board", async ({ page }) => {
  test.setTimeout(180000);
  const w = page.viewportSize().width;
  await page.clock.setFixedTime(clock);
  await projectSession(page, "gopal.k", () => code);
  await page.goto("/#/site/desk?project=NH44-B&id=" + item("WI-0207"));
  await button(bar(page, w), "Start").click();
  await expect(page.getByRole("alert").filter({ hasText: "Held: no active permit for hot work" })).toBeVisible();
  await open(page, "/hse/permit-board?project=NH44-B", "Permit board");
  await expect(page.locator("[data-refusals]")).toContainText("Held: no active permit for hot work");
  await expect(page.locator("[data-refusals]")).toContainText("Start of work");
});
