import { expect, test } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The papers before the work, and the permits of the next days, on 18 Dec 2026 at 10:40.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  () => {},
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-117/";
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
  read = async (page, path) => (await (await page.request.get("/api/v1/" + path)).json()).data;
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

everySize(
  "Permits needed in the next days",
  async (page, w) => {
    const need = (ref) => page.locator(`[data-need-row^="${ref}|"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/permit-needs?project=all", "Permits needed");
    await expect(page.locator("[data-day]")).toHaveCount(2);
    await expect(page.locator('[data-site="LVR-A"]')).toContainText("4 permits needed");
    await expect(page.locator('[data-site="NH44-B"]')).toContainText("2 not yet requested");
    const pit = page.locator('[data-day="2026-12-21"]').locator(need("WI-0199"));
    await expect(pit).toContainText("Pile cap P8: excavation and dewatering");
    await expect(pit).toContainText("EXC · Deep excavation · Depth 2.8 m");
    await expect(pit).toContainText("Not yet requested");
    await expect(need("TC-2")).toContainText("Crane TC-2 · Tower crane");
    await expect(need("WI-0207")).toContainText("HIRA-0031");
    await expect(page.locator("[data-missing]")).toHaveAttribute("data-missing", "2");
    await review(page, w, "needs");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/permit-needs?project=LVR-A", say(l, "Permits needed"));
      await expect(need("WI-0106")).toContainText(say(l, "Not yet requested"));
      await review(page, w, "needs-" + l);
    }
    await language(page, "en");
  },
  240000,
);

everySize(
  "HIRA: the list, one paper, a new one and its approval",
  async (page, w) => {
    const phone = w < 700,
      dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/hira?project=LVR-A", "Hazards and risks (HIRA)");
    const row = (ref) => page.locator(`[data-row="${ref}"]`);
    await expect(row("HIRA-0021")).toContainText("Extreme 20");
    await expect(row("HIRA-0021")).toContainText("Medium 8");
    await review(page, w, "hira");
    await row("HIRA-0021").click();
    const paper = page.locator("[data-paper]");
    await expect(paper).toHaveAttribute("data-paper", "HIRA-0021");
    await expect(paper).toContainText("anchored harness");
    await expect(paper.locator('[data-type="WAH"]')).toBeVisible();
    await review(page, w, "hira-one");
    if (phone) await page.goBack();
    const title = "Terrace waterproofing " + w;
    await button(page, "New HIRA").first().click();
    await dialog.getByLabel("Kind of work").fill(title);
    await dialog.getByLabel("WBS code").selectOption("LVR-A.05.007");
    // One HIRA covers each WBS code once: the other sizes take an activity.
    await dialog.getByLabel("Search an activity").fill("05.007-A1");
    await dialog.getByLabel(w === 390 ? /LVR-A\.05\.007-A192/ : /LVR-A\.05\.007-A180/).check();
    await dialog.getByLabel("WAH · Work at height").check();
    await dialog.getByLabel("Hazard", { exact: true }).fill("Fall from the terrace edge");
    await dialog.getByLabel("What is done against it").fill("Parapet or rail before the work starts");
    await dialog.getByRole("combobox", { name: "Likelihood", exact: true }).selectOption("5");
    await dialog.getByRole("combobox", { name: "Severity", exact: true }).selectOption("5");
    await dialog.getByRole("combobox", { name: "Likelihood after it" }).selectOption("4");
    await dialog.getByRole("combobox", { name: "Severity after it" }).selectOption("4");
    await expect(dialog.locator('[data-risk="Extreme"]')).toHaveCount(2);
    await review(page, w, "hira-form", { full: false });
    await button(dialog, "Save draft").click();
    await expect(paper).toContainText(title);
    await expect(paper).toContainText("The Project Manager decides too");
    await button(bar(page, w), "Send for approval").click();
    await button(dialog, "Send").click();
    await expect(paper).toContainText("Naveen T");
    const id = (await read(page, "hse/hira?projectId=LVR-A&state=SUBMITTED")).rows.find((x) => x.title === title).id;
    for (const [who, next] of [["naveen.t", "Ramesh P"], ["ramesh.p", null]]) {
      await projectSession(page, who, () => code);
      await page.goto("/#/hse/hira?project=LVR-A&id=" + id);
      await button(bar(page, w), "Approve").click();
      await button(dialog, "Approve").click();
      await expect(dialog).toHaveCount(0);
      if (next) await expect(paper).toContainText(next);
    }
    await expect(paper.locator('[data-state="APPROVED"]')).toBeVisible();
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#/hse/hira?project=LVR-A&id=" + id);
      await expect(paper).toContainText(say(l, "Risk that stays"));
      await review(page, w, "hira-" + l);
    }
    await language(page, "en");
  },
  300000,
);

everySize(
  "JSA from the work, its release and the crew",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      paper = page.locator("[data-paper]");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "gopal.k", () => code);
    // From the work desk: the part of Safety says what the work needs.
    const item = (await read(page, "hse/jsa-work?projectId=NH44-B&search=WI-0207")).rows[0].id;
    await page.goto("/#/site/desk?project=NH44-B&id=" + item);
    const safety = page.locator('[data-safety="HIRA-0031"]');
    await expect(safety).toContainText("Hot work");
    await expect(safety).toContainText(/JSA-0\d{3}/);
    await safety.scrollIntoViewIfNeeded();
    await review(page, w, "desk-safety");
    await button(safety, "New JSA").click();
    await expect(dialog).toContainText("WI-0207");
    await expect(dialog).toContainText("Extinguisher within 10 m");
    await expect(dialog.locator("[data-picked]")).toHaveAttribute("data-picked", "3");
    await button(dialog, "Add a step of this site").click();
    await dialog.getByLabel("Step or danger").fill("Wind at the cage yard " + w);
    await dialog.getByLabel("What is done against it").fill("Screen turned against the wind");
    await review(page, w, "jsa-form", { full: false });
    await button(dialog, "Save draft").click();
    await expect(paper).toContainText("Wind at the cage yard " + w);
    await expect(paper.locator("[data-crew]")).toHaveAttribute("data-crew", "3");
    const reference = await paper.getAttribute("data-paper"),
      { id } = (await read(page, "hse/jsa?projectId=NH44-B&search=" + reference)).rows[0];
    await button(bar(page, w), "Send for release").click();
    await button(dialog, "Send").click();
    await expect(paper).toContainText("Farhan S");
    // The Safety Engineer releases it. Welding is of high risk: it goes on to the Safety Manager.
    for (const [who, next] of [["farhan.s", "Naveen T"], ["naveen.t", null]]) {
      await projectSession(page, who, () => code);
      await page.goto("/#/hse/jsa?project=NH44-B&id=" + id);
      await expect(paper).toHaveAttribute("data-paper", reference);
      await button(bar(page, w), "Release").click();
      await button(dialog, "Release").click();
      await expect(dialog).toHaveCount(0);
      if (next) await expect(paper).toContainText(next);
    }
    await expect(paper.locator('[data-state="APPROVED"]')).toHaveText("Released");
    await review(page, w, "jsa");
    // The crew: every step, then a card and a signature.
    await projectSession(page, "gopal.k", () => code);
    await page.goto("/#/hse/jsa?project=NH44-B&id=" + id);
    await button(bar(page, w), "Brief the crew").click();
    await expect(page.locator("h1")).toHaveText("Brief the crew");
    await expect(button(page.locator('[data-worker="KRP-W-001"]'), "Sign")).toBeDisabled();
    for (const step of await page.locator(".riskTicks button").all()) await step.click();
    await page.getByLabel("Code on the card").fill("KRP-W-001");
    await button(page.locator(".hseCard"), "Briefed").click();
    await expect(page.locator('[data-worker="KRP-W-001"]')).toContainText("Own card");
    await button(page.locator('[data-worker="KRP-W-002"]'), "Sign").click();
    const pad = dialog.locator("canvas"),
      box = await pad.boundingBox();
    await page.mouse.move(box.x + 30, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 110, box.y + 70, { steps: 6 });
    await page.mouse.move(box.x + 170, box.y + 30, { steps: 6 });
    await page.mouse.up();
    await review(page, w, "jsa-sign", { full: false });
    await button(dialog, "Save").click();
    await expect(page.locator('[data-worker="KRP-W-002"]')).toContainText("Signature or thumb mark");
    await expect(page.locator("[data-signed]")).toHaveAttribute("data-signed", "2");
    await review(page, w, "jsa-brief");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/jsa?project=NH44-B&id=" + id + "&q=brief", say(l, "Brief the crew"));
      await expect(page.locator("[data-signed]")).toHaveAttribute("data-signed", "2");
      await review(page, w, "jsa-brief-" + l);
      await page.goto("/#/hse/jsa?project=NH44-B&id=" + id);
      await expect(paper).toContainText(say(l, "Released by"));
      await review(page, w, "jsa-" + l);
    }
    await language(page, "en");
  },
  420000,
);

everySize(
  "Safety plan, the activity of the look-ahead and the safety of a method statement",
  async (page, w) => {
    const phone = w < 700,
      dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/plans?project=LVR-A", "Safety plan");
    await page.locator('[data-row="HSP-0001"]').click();
    const paper = page.locator("[data-paper]");
    await expect(paper).toContainText("City Hospital (demo)");
    await expect(paper).toContainText("4.2 km · 12 minutes");
    await expect(paper).toContainText("FE-L-10");
    await review(page, w, "plan");
    await button(bar(page, w), "New revision").click();
    await expect(dialog.getByLabel("Nearest hospital")).toHaveValue("City Hospital (demo)");
    await review(page, w, "plan-form", { full: false });
    await button(dialog, "Close").last().click();
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#/hse/plans?project=LVR-A&id=" + (await read(page, "hse/plans?projectId=LVR-A")).rows[0].id);
      await expect(paper).toContainText(say(l, "Nearest hospital"));
      await review(page, w, "plan-" + l);
    }
    await language(page, "en");
    // The panel of an activity in the look-ahead.
    await projectSession(page, "ramesh.p", () => code);
    await page.goto("/#/plan/lookahead?project=LVR-A");
    await page.locator(".planTask", { hasText: "Slab 11 casting" }).click();
    const safety = page.locator('[data-safety="HIRA-0022"]');
    await expect(safety).toContainText("Heavy lift by crane");
    await expect(safety).toContainText("21 Dec");
    await safety.scrollIntoViewIfNeeded();
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await page.screenshot({ path: pictures + "lookahead-" + w + ".png" });
    // The method statement takes its safety from the HIRA.
    await projectSession(page, "rajesh.v", () => code);
    await open(page, "/qa/method-statements?project=NH44-B", "Method statements");
    await button(page, "New method statement").first().click();
    await dialog.getByLabel(/HIRA-0032/).check();
    await expect(dialog.getByRole("textbox", { name: "PPE", exact: true })).toHaveValue("Helmet, Safety shoes, Vest");
    await dialog.getByLabel("Responsible persons").fill("Mahender G, Farhan S");
    await dialog.getByRole("textbox", { name: "Activity", exact: true }).fill("Pile cap P8 " + w);
    await dialog.getByLabel("Inspection and test plan").selectOption("ITP-RCC-01");
    await dialog.getByRole("textbox", { name: "PPE", exact: true }).scrollIntoViewIfNeeded();
    await review(page, w, "method-form", { full: false });
    await button(dialog, "Save the draft").click();
    await expect(page.locator('[data-safety="EXC"]')).toContainText("HIRA-0032");
    if (!phone) await expect(page.locator("[data-method]")).toBeVisible();
  },
  420000,
);

// Without signal the browser writes its failed calls into the console, so this stands
// outside everySize.
test("the crew is briefed without signal, and the entries go out later", async ({ page }) => {
  test.setTimeout(180000);
  const waiting = page.locator(".siteEntry");
  await page.clock.setFixedTime(clock);
  await projectSession(page, "gopal.k", () => code);
  const { id } = (await read(page, "hse/jsa?projectId=NH44-B&search=JSA-0118")).rows[0];
  await open(page, "/hse/jsa?project=NH44-B&id=" + id + "&q=brief", "Brief the crew");
  await page.context().setOffline(true);
  for (const step of await page.locator(".riskTicks button").all()) await step.click();
  for (const c of ["KRP-W-001", "KRP-W-002"]) {
    await page.getByLabel("Code on the card").fill(c);
    await button(page.locator(".hseCard"), "Briefed").click();
    await expect(page.locator(`[data-worker="${c}"]`)).toContainText("Own card");
  }
  await expect(waiting).toHaveCount(2);
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(waiting).toHaveCount(0);
  const jsa = await read(page, "hse/jsa/" + id);
  expect([jsa.signed, jsa.briefed.length]).toEqual([2, jsa.steps.length]);
});
