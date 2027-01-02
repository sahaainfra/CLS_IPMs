import { expect } from "@playwright/test";
import { cubeLabels, qaDesk } from "../seeds/demo/qa.js";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// ERP-111: the additions of Quality on 18 Dec 2026 at 10:40, and the cubes on 21 Dec.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  cubeDay = Date.parse("2026-12-21T04:30:00Z"),
  lake = "LVR-A",
  bridge = "NH44-B";
// A new person signs in a minute later, so that the limit of sign-ins is never met.
let late = 0,
  start = clock,
  code,
  data,
  desk;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    desk = qaDesk(db, config);
  },
  () => start + late,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-111/",
  card = (reference) => data.prepare("SELECT * FROM qa_pour_cards WHERE reference=?").get(reference),
  button = (root, name) => root.getByRole("button", { name, exact: true }),
  picture = { name: "photo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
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
  "Quality additions",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 768,
      // Both phone sizes share one server: 360 looks, the others also change something.
      act = w !== 360,
      bar = phone ? page.locator(".phoneAction") : root,
      as = (login) => {
        late += 61000;
        return projectSession(page, login, () => code);
      },
      press = async (key) => {
        const b = bar.locator('[data-act="' + key + '"]');
        if (phone && !(await b.first().isVisible())) await bar.locator(".sheetToggle").click();
        await b.first().click();
      },
      shut = async () => {
        await button(dialog, "Close").last().click();
        await expect(dialog).toHaveCount(0);
      },
      download = async (press) => {
        const [file] = await Promise.all([page.waitForEvent("download"), press()]);
        return file.suggestedFilename();
      };
    start = clock;
    await page.clock.setFixedTime(clock);

    // ---------- the labels of slab 13, and the weather of slab 14 ----------
    await as("kiran.j");
    await page.goto(`/#/qa/pour-cards?project=${lake}&id=${card("PC-0051").id}`);
    await expect(page.locator("h1")).toHaveText("PC-0051");
    await expect(root).toContainText("42 · Printed 14 Dec, 3:30 pm");
    await expect(root).toContainText("Day 5 / 10 · Missed 1");
    await root.locator('[data-act="labels"]').click();
    await expect(dialog.locator("[data-labels]")).toHaveText("42 labels = 7 sets × 3 cubes × 7, 28 days");
    await review(page, w, "labels", { full: false, root: null });
    expect(await download(() => button(dialog, "Print labels").last().click())).toBe("cube-labels-PC-0051.pdf");
    await expect(dialog).toHaveCount(0);

    await page.goto(`/#/qa/pour-cards?project=${lake}&id=${card("PC-0052").id}`);
    await expect(page.locator("h1")).toHaveText("PC-0052");
    const weather = root.locator('[data-section="weather"]');
    await expect(weather.locator('[data-weather="warning"]')).toContainText("Weather warning · Rain 70 %, 5:00 am – 9:00 am");
    await expect(weather.locator('[data-measure="JOINT"]')).toContainText("Planned joint at grid D");
    await expect(weather.locator("[data-told]")).toContainText("Ramesh P · 18 Dec, 10:30 am");
    await review(page, w, "weather");
    await weather.locator('[data-act="weather"]').click();
    await expect(dialog.getByLabel("Chance of rain, %")).toHaveValue("70");
    await review(page, w, "weather-form", { full: false, root: null });
    await shut();
    await weather.locator('[data-act="measures"]').click();
    await expect(dialog.getByLabel("Cover sheets over the pour")).toBeChecked();
    await shut();

    // ---------- the curing days ----------
    await as("raju.b");
    await page.goto("/#/qa/curing?project=" + lake);
    const slab = root.locator('[data-card="PC-0051"]');
    await expect(slab).toContainText("Slab 13 Tower B · Day 5 / 10");
    await expect(slab).toContainText("Missed: 17 Dec");
    await review(page, w, "curing");
    await slab.click();
    await expect(root.locator('[data-day="2026-12-17"]')).toContainText("Told: Ramya D");
    await expect(root.locator('[data-day="2026-12-17"]')).toContainText("Missed");
    await review(page, w, "curing-days");
    if (act) {
      await press("day");
      await expect(dialog.getByLabel("How it is cured")).toHaveValue("PONDING");
      await button(dialog, "Save").click();
      await expect(dialog).toContainText("Add a photo of the curing");
      await dialog.locator("input[capture]").setInputFiles(picture);
      await expect(dialog).toContainText("Photos 1");
      await review(page, w, "curing-photo", { full: false, root: null });
      await button(dialog, "Save").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.locator('[data-day="2026-12-18"]')).toContainText("Recorded");
      await expect(root.locator('[data-act="day"]')).toHaveCount(0);
    }

    // ---------- the look-ahead, the files and the audits ----------
    await as("murali.d");
    await page.goto("/#/qa/lookahead?project=" + lake);
    const sunitha = root.locator('[data-person="Sunitha K"]');
    await expect(sunitha.locator('[data-cell="2026-12-21"]')).toContainText("2");
    await review(page, w, "lookahead");
    await (phone ? sunitha.locator('[data-cell="2026-12-21"]') : sunitha.locator('[data-cell="2026-12-21"] button')).click();
    await expect(dialog).toContainText("Slab 14 reinforcement");
    await review(page, w, "lookahead-day", { full: false, root: null });
    await shut();
    await page.goto("/#/qa/lookahead?project=" + bridge);
    await expect(root.locator('[data-person="Rajesh V"] [data-cell="2026-12-21"]')).toContainText("with Sanjay M");

    await page.goto("/#/qa/element-files?project=" + lake);
    await expect(root.locator('[data-zone="Tower B"]')).toBeVisible();
    await review(page, w, "elements");
    await root.locator('[data-row="Tower B, slab 13"]').click();
    const contents = root.locator("[data-contents]");
    await expect(contents.locator('[data-kind="Requests for inspection"]')).toContainText("RFI-0136");
    await expect(contents.locator('[data-kind="Drawings"]')).toContainText("LVR-STR-TB-112 Rev C");
    await expect(contents.locator('[data-kind="Curing"]')).toContainText("missed 17 Dec 2026");
    await review(page, w, "element");
    await button(root.locator('[data-part="Curing"]'), /^Curing/).click().catch(() => root.locator('[data-part="Curing"] .deskToggle').click());
    await expect(root.locator('[data-part="Curing"]')).toContainText("Ponding");
    await noOverflow(page);
    expect(await download(() => press("pdf"))).toMatch(/^quality-file-LVR-A-Tower B, slab 13\.pdf$/);

    await page.goto("/#/qa/audits?project=all");
    const november = root.locator('[data-month="2026-11"]');
    await expect(november).toContainText("82 % · Good");
    await expect(november).toContainText("78 % · Watch");
    await expect(november).toContainText("85 % · Good");
    await expect(november).toContainText("80 % · Good");
    await expect(root.locator('[data-month="2026-12"]')).toContainText("Due on 26 Dec 2026");
    await review(page, w, "audits");
    await november.locator('[data-audit="AUD-0001"]').first().click();
    await expect(root.locator('[data-finding="ACTION"]')).toContainText("Sorted by size and put on sleepers");
    await review(page, w, "audit");
    if (act) {
      await page.goto("/#/qa/audits?project=" + lake);
      await expect(bar.locator('[data-act="new"]').first()).toBeVisible();
      await press("new");
      await expect(dialog.getByLabel("Day of the audit")).toHaveValue("2026-12-18");
      await review(page, w, "audit-new", { full: false, root: null });
      await button(dialog, "Start").click();
      await expect(dialog).toHaveCount(0);
      const site = root.locator('[data-part="site"]');
      await site.locator('[data-act="marks"]').click();
      await dialog.getByLabel("Housekeeping in the laboratory", { exact: true }).fill("9");
      await review(page, w, "audit-marks", { full: false, root: null });
      await button(dialog, "Save").click();
      await expect(site.locator('[data-line="LAB_ORDER"]')).toContainText("9 / 10");
      await site.locator('[data-act="finding"]').click();
      await review(page, w, "audit-finding", { full: false, root: null });
      await shut();
    }

    // ---------- Telugu and Hindi ----------
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language } });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await page.goto("about:blank");
      await page.goto("/#/qa/curing?project=" + lake);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Curing"));
      await expect(slab).toBeVisible();
      await review(page, w, "curing-" + language);
      await page.goto("/#/qa/audits?project=" + lake);
      await expect(november).toBeVisible();
      await review(page, w, "audits-" + language);
      await page.goto("/#/qa/lookahead?project=" + lake);
      await expect(sunitha).toBeVisible();
      await review(page, w, "lookahead-" + language);
      await page.goto(`/#/qa/pour-cards?project=${lake}&id=${card("PC-0052").id}`);
      await expect(weather).toBeVisible();
      await review(page, w, "weather-" + language);
    }

    // ---------- 21 Dec: Prakash T scans each cube before its result ----------
    start = cubeDay;
    await page.clock.setFixedTime(cubeDay);
    await as("prakash.t");
    const tests = data.prepare("SELECT t.* FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE s.pour_card_id=? AND t.state='PLANNED' ORDER BY t.age_days,s.cast_at").all(card("PC-0051").id),
      week = tests.find((t) => t.age_days === 7),
      month = tests.find((t) => t.age_days === 28),
      codes = cubeLabels(desk.s, week.id),
      scan = async (code) => {
        await dialog.getByLabel("Code of the label").fill(code);
        await button(dialog, "Use code").click();
      };
    await page.goto("/#/qa/test-tracker?project=" + lake);
    await root.locator('[data-act="scan"]').click();
    await scan(cubeLabels(desk.s, month.id)[0]);
    await expect(dialog).toContainText("This cube is for another age: its day has not come");
    await review(page, w, "scan", { full: false, root: null });
    await scan(codes[0]);
    // The result of that set opens with the first cube scanned; the others wait.
    await expect(dialog.locator('[data-cube="1"]')).toContainText("Scanned");
    await expect(dialog.locator('[data-cube="2"]')).toContainText("Not scanned yet");
    await expect(dialog.locator('[data-cube="2"] input').first()).toBeDisabled();
    await review(page, w, "scan-result", { full: false, root: null });
    if (act) {
      await scan(codes[1]);
      await expect(dialog.locator('[data-cube="2"]')).not.toContainText("Not scanned yet");
      await scan(codes[2]);
      await dialog.getByLabel("Machine").selectOption({ index: 1 });
      for (const [i, load] of ["612", "608", "615"].entries()) {
        const cube = dialog.locator(`[data-cube="${i + 1}"]`);
        for (const [label, v] of [["Length, mm", "150"], ["Width, mm", "150"], ["Height, mm", "150"], ["Weight, kg", "8.1"], ["Maximum load, kN", load]]) await cube.getByLabel(label).fill(v);
        await cube.getByLabel("Type of failure").selectOption("SATISFACTORY");
      }
      await button(dialog, "Save").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.locator('[data-set="' + data.prepare("SELECT reference r FROM qa_cube_samples WHERE id=?").get(week.sample_id).r + '/7"]')).toContainText("27.19 MPa");
    } else await shut();
  },
  500000,
  // The label of a cube of another age is refused, which the test asks for.
  ["Failed to load resource: the server responded with a status of 409 (Conflict)"],
);
