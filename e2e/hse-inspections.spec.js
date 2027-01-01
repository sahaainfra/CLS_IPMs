import { expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The pages of the safety checks on 18 Dec 2026 at 10:40.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  () => {},
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-121/";
async function review(page, w, name, { full = true } = {}) {
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  if (full)
    await page.evaluate(() => {
      scrollTo(0, 0);
      document.querySelector(".siteScroll")?.scrollTo(0, 0);
    });
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true });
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
const bar = (page, w) => page.locator(w < 768 ? ".phoneAction" : ".sitePage");
async function here(page) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 17.4, longitude: 78.48, accuracy: 5 });
}

everySize(
  "Safety checklists",
  async (page, w) => {
    const phone = w < 700,
      dialog = page.getByRole("dialog"),
      list = page.locator('[data-list="DAILY_WALK"]'),
      line = (key) => list.locator('[data-line="' + key + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/checklist-settings?project=LVR-A", "Safety checklists");
    await expect(page.locator("[data-waiting]")).toContainText("Debris chute closed at the end of shift");
    await expect(page.locator("[data-waiting]")).toContainText("With Naveen T");
    await expect(page.locator('[data-row="DAILY_WALK"]')).toContainText("14/14 on");
    await review(page, w, "checklists");
    if (phone) await page.locator('[data-row="DAILY_WALK"]').click();
    await expect(list).toHaveAttribute("data-version", "4");
    await expect(line("EDGE").getByRole("img", { name: "Locked" })).toBeVisible();
    await expect(line("EDGE").getByRole("switch")).toBeDisabled();
    await expect(line("EDGE")).toContainText("Stops the permit");
    await expect(line("WIND")).toContainText("At most 40 km/h");
    await expect(list.locator("[data-coming]", { hasText: "Debris chute" })).toContainText("Waiting");
    if (phone) await review(page, w, "checklist");
    // The server refuses a locked line too.
    const refused = await page.request.post("/api/v1/hse/checklist-changes", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { projectId: "LVR-A", type: "DAILY_WALK", action: "OFF", lineKey: "EDGE", reason: "No open edge now" },
    });
    expect(refused.status()).toBe(422);
    // An own line of each width waits for the Safety Manager.
    await button(bar(page, w), "Add own line").click();
    await dialog.getByLabel("Line", { exact: true }).fill("Barricade light " + w);
    await dialog.locator("select[name=kind]").selectOption("VALUE");
    await dialog.getByLabel("Unit").fill("lux");
    await dialog.getByLabel("At least").fill("50");
    await dialog.getByLabel("Reason").fill("The gate is dark at six in the evening");
    await review(page, w, "checklist-add", { full: false });
    await button(dialog, "Send for approval").click();
    await expect(dialog).toHaveCount(0);
    await expect(list.locator("[data-coming]", { hasText: "Barricade light " + w })).toBeVisible();
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/checklist-settings?project=LVR-A&id=DAILY_WALK", say(l, "Safety checklists"));
      await expect(line("EDGE")).toBeVisible();
      await review(page, w, "checklist-" + l);
    }
    await language(page, "en");
  },
  240000,
);

everySize(
  "Scaffolds and equipment",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      row = (tag) => page.locator('[data-scaffold="' + tag + '"]'),
      tool = (tag) => page.locator('[data-equipment="' + tag + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/scaffolds?project=LVR-A", "Scaffolds");
    await expect(row("SCF-L-03")).toContainText("Green to 22 Dec");
    await expect(row("SCF-L-04")).toContainText("Red");
    await expect(row("SCF-L-04")).toContainText("The inspection was due on 17 Dec 2026");
    await expect(page.locator('.checkTag[data-green="true"]')).toHaveCount(5);
    await review(page, w, "scaffolds");
    await button(bar(page, w), "Add scaffold").click();
    await dialog.getByLabel("Tag", { exact: true }).fill("SCF-L-" + w);
    await dialog.getByLabel("Place").fill("Tower A, roof");
    await review(page, w, "scaffold-add", { full: false });
    await button(dialog, "Save").click();
    await expect(row("SCF-L-" + w)).toContainText("Not inspected yet");
    await open(page, "/hse/equipment?project=LVR-A", "Equipment");
    await expect(tool("FE-L-11")).toContainText("Valid to 26 Dec");
    await expect(page.locator('[data-machine="TC-2"]')).toContainText("Load test · valid to 31 Jan 2027");
    await review(page, w, "equipment");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/scaffolds?project=LVR-A", say(l, "Scaffolds"));
      await expect(row("SCF-L-04")).toBeVisible();
      await review(page, w, "scaffolds-" + l);
      await open(page, "/hse/equipment?project=LVR-A", say(l, "Equipment"));
      await expect(tool("FE-L-11")).toBeVisible();
      await review(page, w, "equipment-" + l);
    }
    await language(page, "en");
  },
  240000,
);

everySize(
  "Safety observations",
  async (page, w) => {
    const phone = w < 768,
      dialog = page.getByRole("dialog"),
      row = (no) => page.locator('[data-observation="' + no + '"]'),
      tab = (name) => page.locator('.deskTabs [data-list="' + name + '"]');
    await page.clock.setFixedTime(clock);
    await here(page);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/observations?project=LVR-A", "Safety observations");
    await tab("verify").click();
    await expect(row("OBS-0452")).toContainText("Action done, to verify");
    await tab("closed").click();
    await expect(row("OBS-0451")).toContainText("Closed");
    await review(page, w, "observations");
    await row("OBS-0451").click();
    await expect(page.locator("h1")).toHaveText("OBS-0451");
    await expect(page.locator("[data-detail]")).toContainText("R-02");
    await expect(page.locator("[data-detail]")).toContainText("Bhavani Constructions (WOP-0001)");
    await review(page, w, "observation");
    // A new one: the photo first, the party from the part of the work, the instance
    // as the server will count it.
    await open(page, "/hse/observations?project=LVR-A", "Safety observations");
    await button(bar(page, w), "New observation").click();
    await expect(page.locator("h1")).toHaveText("New observation");
    await page.locator(".checkPhotoFirst input[type=file]").first().setInputFiles("seeds/demo/service-after.png");
    await expect(page.locator("[data-photos]")).toHaveAttribute("data-photos", "1");
    const field = (name) => page.locator("#observation [name=" + name + "]");
    await field("finding").fill("Two workers without harness at the slab edge, seen at " + w);
    await field("wbsCode").selectOption("LVR-A.04.002");
    await expect(field("workOrderId").locator("option:checked")).toHaveText("Bhavani Constructions (WOP-0001 at this place)");
    await field("location").fill("Tower B, slab 14");
    await field("ruleCode").selectOption("R-02");
    const instance = Number(await page.locator("[data-instance]").getAttribute("data-instance"));
    await field("persons").fill("2");
    await field("hours").selectOption("1");
    await field("actionNeeded").fill("Stop work, harness both");
    await review(page, w, "observation-new");
    await button(bar(page, w), "Save").click();
    await expect(page.locator("h1")).toHaveText(/^OBS-04/);
    await expect(page.locator("[data-detail]")).toContainText("Instance" + instance);
    await expect(page.locator("[data-state]")).toContainText("18 Dec 2026, 11:40");
    await expect(page.locator("[data-detail] img")).toBeVisible();
    // The action with its photo; the same person cannot close it.
    await button(bar(page, w), "Action done").click();
    await dialog.getByLabel("What was done").fill("Both workers have a harness on the lifeline");
    await button(dialog, "Save").click();
    await expect(dialog.getByRole("alert")).toHaveText("Add a photo of the work");
    await dialog.locator("input[type=file]").first().setInputFiles("seeds/demo/service-after.png");
    await expect(dialog).toContainText("Photos 1");
    await button(dialog, "Save").click();
    await expect(page.locator("[data-state]")).toContainText("Another person verifies the action");
    await expect(button(page, "Close the observation")).toHaveCount(0);
    const address = page.url().split("#")[1];
    await projectSession(page, "naveen.t", () => code);
    await page.goto("/#" + address);
    await button(bar(page, w), "Close the observation").click();
    await button(dialog, "Close the observation").click();
    await expect(page.locator("[data-state]")).toHaveAttribute("data-state", "CLOSED");
    await expect(page.locator("[data-state]")).toContainText("Naveen T");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#" + address);
      await expect(page.locator("[data-detail]")).toBeVisible();
      await review(page, w, "observation-" + l, { full: !phone });
      await open(page, "/hse/observations?project=LVR-A&id=new", say(l, "New observation"));
      await expect(page.locator("#observation")).toBeVisible();
      await review(page, w, "observation-new-" + l);
    }
    await language(page, "en");
  },
  300000,
);

everySize(
  "Safety inspections",
  async (page, w) => {
    const check = page.locator(".checkLine"),
      pick = (name) => page.locator('[data-pick="' + name + '"]');
    await page.clock.setFixedTime(clock);
    await here(page);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/inspection-schedules?project=LVR-A", "Safety inspections");
    await expect(page.locator('[data-start="SCF-L-04"]')).toContainText("Due 17 Dec");
    await review(page, w, "inspections");
    await page.goto("/#/hse/inspection-schedules?project=LVR-A&q=DAILY_WALK");
    await expect(page.locator("h1")).toHaveText("Daily site walk");
    // A No shows the observation with its words, and raises it with the inspection.
    await pick("NO").click();
    await expect(page.locator(".checkRaise")).toBeVisible();
    const field = (name) => page.locator(".checkRaise [name=" + name + "]");
    await expect(field("finding")).toHaveValue("Edge protection at every open edge");
    await field("location").fill("Tower B, slab 14");
    await field("wbsCode").selectOption("LVR-A.04.002");
    await field("ruleCode").selectOption("R-04");
    await review(page, w, "walk-no");
    await button(page, "Next line").click();
    for (let n = 2; n <= 11; n++) {
      if (n === 6) {
        await expect(check).toContainText("Scaffold tag green and in date");
        await expect(check.locator('[data-fact="SCF-L-04"]')).toContainText("Tower B, east lift shaft");
        await review(page, w, "walk-line");
      }
      await pick(n === 8 ? "NA" : "YES").click();
    }
    await expect(check).toContainText("Rebar ends capped");
    await pick("YES").click();
    await pick("YES").click();
    await expect(check).toContainText("Enter the value");
    await check.getByLabel("Value").fill("18.5");
    await pick("YES").click();
    await check.locator("input[type=file]").first().setInputFiles("seeds/demo/service-after.png");
    await expect(check.locator("[data-shots]")).toHaveAttribute("data-shots", "1");
    await pick("YES").click();
    await expect(page.locator("[data-left]")).toHaveAttribute("data-left", "0");
    await review(page, w, "walk-end");
    await button(page, "Save the inspection").last().click();
    await expect(page.locator("[data-detail]")).toContainText("No 1 / 14");
    await expect(page.locator('[data-line="EDGE"]')).toContainText(/OBS-04\d\d · Open/);
    await expect(page.locator('[data-line="WIND"]')).toContainText("18.5 km/h");
    await review(page, w, "inspection");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/inspection-schedules?project=LVR-A", say(l, "Safety inspections"));
      await expect(page.locator("[data-due]")).toBeVisible();
      await review(page, w, "inspections-" + l);
      await page.goto("/#/hse/inspection-schedules?project=LVR-A&q=DAILY_WALK");
      await expect(check).toBeVisible();
      await pick("NO").click();
      await expect(page.locator(".checkRaise")).toBeVisible();
      await review(page, w, "walk-" + l);
    }
    await language(page, "en");
  },
  300000,
);
