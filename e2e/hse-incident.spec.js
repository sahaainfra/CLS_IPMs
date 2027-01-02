import { expect, test } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Incidents and near misses on 18 Dec 2026 at 10:40: the two-minute report, the list with
// its figures, and a lost-time injury from the report to its closure.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code,
  data,
  time = clock;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => time,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-123/";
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
  detail = (page) => page.locator("[data-detail]");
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
// One short form: opened, filled, saved and gone.
async function form(page, press, fill, save = "Save") {
  const dialog = page.getByRole("dialog");
  await press.click();
  await fill?.(dialog);
  await button(dialog, save).click();
  await expect(dialog).toHaveCount(0);
}

everySize(
  "the list with its figures, one closed incident, and the forms of the states",
  async (page, w) => {
    const look = (name, more) => review(page, w, name, more),
      row = (ref) => page.locator(`[data-incident="${ref}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/incidents?project=all", "Incidents");
    await expect(row("INC-0063")).toContainText("Being investigated");
    await expect(row("INC-0062")).toContainText("Reported, to classify");
    await expect(page.locator('[data-site="LVR-A"]')).toContainText("First aid 1 · Near misses 2");
    await expect(page.locator('[data-figure="ltifr"]')).toContainText("0.00");
    await look("list");
    await page.locator('[data-list="lessons"]').click();
    await expect(row("INC-0061")).toContainText("No cutting of bars without cut-resistant gloves");
    await row("INC-0061").click();
    await expect(detail(page)).toHaveAttribute("data-detail", "INC-0061");
    await expect(page.locator("[data-cost]")).toContainText("₹450.00");
    await expect(page.locator('[data-step="Project Manager"]')).toContainText("Ramesh P");
    await look("closed");
    await open(page, "/hse/incidents?project=LVR-A&id=rules", "State forms and man-hours");
    await expect(page.locator('[data-muster="LVR-A"]')).toContainText("3,73,560");
    const dialog = page.getByRole("dialog"),
      name = "Notice of an accident " + w;
    await form(page, button(page, "Add a form").first(), async () => {
      await dialog.getByLabel("Form", { exact: true }).fill(name);
      await dialog.getByLabel("Lost-time injury (LTI)").check();
      await dialog.getByLabel("Days after the incident").fill("3");
      await look("rule-form", { full: false, own: "dialog" });
    });
    await expect(page.locator("[data-rules]")).toContainText(name);
    await look("rules");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/incidents?project=LVR-A", say(l, "Incidents"));
      await expect(row("INC-0063")).toBeVisible();
      await look("list-" + l);
      await page.goto("/#/hse/incidents?project=LVR-A&id=" + one("SELECT id FROM hse_incidents WHERE reference='INC-0061'").id);
      await expect(detail(page)).toBeVisible();
      await look("closed-" + l);
      await open(page, "/hse/incident-report?project=LVR-A", say(l, "Report an incident"));
      await look("report-" + l);
    }
    await language(page, "en");
  },
  420000,
);

everySize(
  "a lost-time injury: the report, the stop of the place, the investigation and who lifts it",
  async (page, w) => {
    const look = (name, more) => review(page, w, name, more),
      place = "Terrace " + w,
      dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    await atSite(page);
    await projectSession(page, "kiran.j", () => code);
    await open(page, "/hse/incident-report?project=LVR-A", "Report an incident");
    await page.locator('[data-kind="INJURY"]').click();
    await page.getByLabel("How bad is it").selectOption("LTI");
    await page.getByLabel("Place", { exact: true }).fill(place);
    await page.getByLabel("What happened", { exact: true }).fill("Fell from the ladder at the parapet");
    await page.getByLabel("Who was hurt or near").fill("BHV-W-101");
    await look("report");
    await button(page, "Send").first().click();
    const sent = page.locator("[data-sent]");
    await expect(sent).toContainText("Reported to");
    await expect(sent).toContainText("Naveen T");
    await expect(sent).toContainText("The work at this place stands still");
    await look("sent");
    const { id } = one("SELECT id FROM hse_incidents WHERE location=?", place),
      at = async (who) => {
        await projectSession(page, who, () => code);
        await page.goto("/#/hse/incidents?project=LVR-A&id=" + id);
        await expect(detail(page)).toBeVisible();
      };
    await at("anil.r");
    await expect(page.locator("[data-stop]")).toBeVisible();
    await form(page, button(bar(page, w), "Take it up"));
    await button(bar(page, w), "Write the investigation").click();
    await button(dialog, "Ask why again").click();
    await dialog.getByLabel("Why 1").fill("The ladder was not tied");
    await dialog.getByLabel("Cause", { exact: true }).fill("Ladder not tied at the top");
    await dialog.getByLabel("Days lost").fill("4");
    await look("investigate-form", { full: false, own: "dialog" });
    await button(dialog, "Save").click();
    await expect(dialog).toHaveCount(0);
    await form(page, button(page, "Add an action"), async () => {
      await dialog.getByLabel("What is to be done").fill("Tie every ladder at the top");
      await dialog.getByLabel("Who does it").selectOption({ label: "Raju B" });
      await dialog.getByLabel("Until when").fill("2027-06-10");
      await look("action-form", { full: false, own: "dialog" });
    });
    await expect(page.locator('[data-action="open"]')).toContainText("Tie every ladder at the top");
    await look("investigated");
    await at("naveen.t");
    await form(page, button(bar(page, w), "Lift the stop"), (d) => d.getByLabel("Why the work may go on").fill("Ladder tied, seen at the place"), "Lift the stop");
    await expect(page.locator("[data-stop]")).toHaveCount(0);
    await expect(page.locator('[data-step="Stop lifted"]')).toContainText("Naveen T");
    await look("lifted");
  },
  420000,
);

// A lost signal writes into the console of the browser, so this stands outside everySize.
test("a near miss without signal with a photo: kept, sent later, on the list and for the next toolbox talk", async ({ page }, info) => {
  test.setTimeout(240000);
  const words = "A plank slipped from the staging";
  await page.clock.setFixedTime(clock);
  await atSite(page);
  await projectSession(page, "raju.b", () => code);
  await open(page, "/hse/incident-report?project=LVR-A", "Report an incident");
  await expect(page.locator("#incident-places option").first()).toBeAttached();
  await page.context().setOffline(true);
  await page.locator('[data-kind="NEAR_MISS"]').click();
  await page.locator('.sitePhotoPick input[type="file"]').first().setInputFiles("seeds/demo/service-before.png");
  await expect(page.locator('[data-photos="1"]')).toBeVisible();
  await page.getByLabel("Place", { exact: true }).fill("Tower B, slab 14");
  await page.getByLabel("What happened", { exact: true }).fill(words);
  await review(page, info.project.name, "report-offline");
  await button(page, "Send").first().click();
  await expect(page.locator('[data-sent="kept"]')).toContainText("Kept on this phone. It goes out when there is signal.");
  expect(one("SELECT count(*) n FROM hse_incidents WHERE words=?", words).n).toBe(0);
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => one("SELECT count(*) n FROM hse_incidents WHERE words=? AND entered_offline=1", words).n, { timeout: 30000 }).toBe(1);
  const x = one("SELECT * FROM hse_incidents WHERE words=?", words);
  expect(JSON.parse(x.photo_ids_json)).toHaveLength(1);
  expect(x.geo_distance_m).not.toBeNull();
  await projectSession(page, "anil.r", () => code);
  await open(page, "/hse/incidents?project=LVR-A", "Incidents");
  await expect(page.locator(`[data-incident="${x.reference}"]`)).toContainText(words);
  // The morning after it is a topic for the toolbox talk.
  time = Date.parse("2026-12-19T02:00:00Z");
  await page.clock.setFixedTime(time);
  await projectSession(page, "anil.r", () => code);
  const topics = (await (await page.request.get("/api/v1/hse/toolbox-talks/suggest?projectId=LVR-A")).json()).data;
  time = clock;
  expect(topics.rows.filter((r) => r.source === "INCIDENT").map((r) => r.reference)).toContain(x.reference);
});
