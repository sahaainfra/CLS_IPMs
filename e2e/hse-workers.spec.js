import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  () => {},
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-119/";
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
const post = async (page, path, data, method = "post") => {
  const res = await page.request[method]("/api/v1/" + path, {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data,
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()).data;
};
async function language(page, value) {
  await post(page, "iam/me/language", { language: value }, "put");
  await page.goto("about:blank");
}
async function open(page, path, title) {
  await page.goto("/#" + path);
  await expect(page.locator("h1")).toHaveText(title);
}
const read = async (page, card) => {
  await page.locator(".hseRead").getByLabel("Code on the card").fill(card);
  await button(page.locator(".hseRead"), "Check").click();
};
const answer = (page) => page.locator(".hseAnswer");

everySize(
  "Worker gate",
  async (page, w) => {
    const phone = w < 768;
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    await open(page, "/hse/gate?project=LVR-A", "Worker gate");
    const count = (key) => page.locator('[data-count="' + key + '"] dd');
    await expect(count("scanned")).toHaveText("128");
    await expect(count("refused")).toHaveText("2");
    await expect(count("cover")).toHaveText("98.44 %");
    await review(page, w, "gate");
    // Not inducted: refused, with the next time.
    await read(page, "BHV-W-131");
    await expect(answer(page)).toHaveAttribute("data-result", "REFUSED");
    await expect(answer(page)).toContainText("BHV-W-131");
    await expect(answer(page).locator('[data-reason="NO_INDUCTION"]')).toHaveText("Induction not doneNext induction 11:30");
    await review(page, w, "gate-refused");
    // The card itself: the code of the page of the worker, read by the camera.
    const { rows } = (await (await page.request.get("/api/v1/hse/workers?projectId=LVR-A&q=BHV-W-087")).json()).data;
    await open(page, "/hse/workers?project=LVR-A&id=" + rows[0].id, "BHV-W-087");
    const card = await page.locator(".hseCode svg").screenshot({ scale: "device" });
    await open(page, "/hse/gate?project=LVR-A", "Worker gate");
    await expect(count("scanned")).toHaveText("128");
    if (phone) await expect(button(page.locator(".phoneAction"), "Scan")).toBeEnabled();
    await page.locator("input[data-card]").first().setInputFiles({ name: "card.png", mimeType: "image/png", buffer: card });
    await expect(answer(page)).toHaveAttribute("data-result", "ALLOWED");
    await expect(answer(page)).toContainText("BHV-W-087");
    await expect(answer(page)).toContainText("Induction to 9 Nov 2027");
    await expect(answer(page)).toContainText("Medical: Fit");
    await review(page, w, "gate-allowed");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/gate?project=LVR-A", say(l, "Worker gate"));
      await expect(count("scanned")).toHaveText("128");
      await page.locator(".hseRead input:not([hidden])").first().fill("BHV-W-131");
      await page.locator(".hseRead form button").first().click();
      await expect(answer(page)).toContainText(say(l, "Induction not done"));
      await review(page, w, "gate-" + l);
    }
    await language(page, "en");
  },
  240000,
);

everySize(
  "Workers and training",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      row = (c) => page.locator('[data-worker="' + c + '"]'),
      list = (name) => page.locator(".deskTabs").getByRole("button", { name });
    await page.clock.setFixedTime(clock);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/workers?project=LVR-A", "Workers and training");
    await expect(row("BHV-W-087")).toContainText("Allowed");
    await review(page, w, "workers", { full: false });
    await list("Expiring in 30 days").click();
    await expect(page.locator("[data-worker]")).toHaveCount(2);
    await expect(row("BHV-W-114")).toContainText("12 Dec");
    await review(page, w, "workers-expiring");
    await list("Refused today").click();
    await expect(row("BHV-W-132")).toContainText("Refused");
    await list("New today").click();
    await expect(row("BHV-W-131")).toBeVisible();
    // One worker: the certificate that is over, with its refresher.
    await list("Expiring in 30 days").click();
    // A table at a desk; rows that are buttons on a phone and a tablet.
    await (w < 1024 ? row("BHV-W-114") : button(row("BHV-W-114"), "BHV-W-114")).click();
    await expect(page.locator("h1")).toHaveText("BHV-W-114");
    const height = page.locator('[data-certificate="HEIGHT"]').first();
    await expect(height).toContainText("Expired");
    await expect(height).toContainText("20 Dec 2026");
    await review(page, w, "worker");
    // A certificate comes with its photo.
    await button(page.locator("[data-certificates]"), "Add certificate").click();
    await dialog.locator("select[name=kind]").selectOption("RIGGER");
    await dialog.getByLabel("Number").fill("RG-" + w);
    await dialog.getByLabel("Issued by").fill("Demo institute");
    await dialog.getByLabel("Issued on").fill("2026-12-01");
    await dialog.getByLabel("Valid until").fill(w === 390 ? "2028-02-01" : "2028-01-01");
    await button(dialog, "Save").click();
    await expect(dialog.getByRole("alert")).toHaveText("Add the photo of the certificate");
    await dialog.locator("input[type=file]").first().setInputFiles("seeds/demo/service-after.png");
    await expect(dialog).toContainText("service-after.png");
    await review(page, w, "certificate", { full: false });
    await button(dialog, "Save").click();
    const rigger = page.locator('[data-certificates] [data-certificate="RIGGER"]');
    await expect(rigger).toContainText("RG-" + w);
    await expect(rigger.locator("img")).toBeVisible();
    // The Project Manager reads the page, without what is not allowed and without buttons.
    const { rows } = (await (await page.request.get("/api/v1/hse/workers?projectId=LVR-A&q=CLS-W-057")).json()).data;
    await open(page, "/hse/workers?project=LVR-A&id=" + rows[0].id, "CLS-W-057");
    await expect(page.locator("[data-detail]")).toContainText("Not allowed");
    await projectSession(page, "ramesh.p", () => code);
    await open(page, "/hse/workers?project=LVR-A&id=" + rows[0].id, "CLS-W-057");
    await expect(page.locator("[data-detail]")).toContainText("Restricted");
    await expect(page.locator("[data-detail]")).not.toContainText("Not allowed");
    await expect(page.getByRole("button", { name: "Add certificate" })).toHaveCount(0);
    // Both projects: the Safety Manager sees every worker with the project.
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/workers?project=all", "Workers and training");
    await list("Expiring in 30 days").click();
    await expect(row("CLS-W-231")).toContainText("NH44-B");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/workers?project=LVR-A&q=expiring", say(l, "Workers and training"));
      await expect(row("BHV-W-114")).toBeVisible();
      await review(page, w, "workers-" + l);
    }
    await language(page, "en");
  },
  300000,
);

everySize(
  "Safety induction",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      card = "BHV-W-9" + w;
    await page.clock.setFixedTime(clock);
    await projectSession(page, "anil.r", () => code);
    await open(page, "/hse/induction?project=LVR-A", "Safety induction");
    await expect(page.locator('[data-session="11:30"]')).toContainText("Training room, main gate");
    await page.locator('[data-language="te"]').click();
    await expect(page.locator(".hseTold")).toContainText("సైరన్");
    await review(page, w, "induction");
    await button(page.locator("[data-content]"), "Change").click();
    await expect(dialog.getByLabel("Question 1", { exact: true })).toHaveValue("The siren sounds. What do you do?");
    await review(page, w, "induction-form", { full: false });
    await button(dialog.locator("form"), "Close").click();
    // A time of now: a new worker is booked by the card and answers.
    await post(page, "hse/workers", { projectId: "LVR-A", code: card, trade: "Helper" });
    const at = "10:" + String(w % 40).padStart(2, "0");
    await page.getByRole("button", { name: "Plan an induction" }).click();
    await dialog.getByLabel("Time").fill(at);
    await button(dialog, "Save").click();
    await page.locator('[data-session="' + at + '"]').first().click();
    await page.getByLabel("Code on the card").fill(card);
    await button(page.locator(".hseCard"), "Add").click();
    await page.locator('[data-worker="' + card + '"]').getByRole("button", { name: "Induct" }).click();
    await dialog.locator('[data-language="en"]').click();
    for (const text of ["Walk to the assembly point", "When its permit is active", "2 m", "Stop and tell the supervisor"])
      await dialog.getByLabel(text, { exact: true }).check();
    await expect(button(dialog, "Save")).toBeDisabled();
    const pad = dialog.locator("canvas");
    await pad.scrollIntoViewIfNeeded();
    const box = await pad.boundingBox();
    await page.mouse.move(box.x + 30, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 90, box.y + 15, { steps: 5 });
    await page.mouse.move(box.x + 170, box.y + 60, { steps: 5 });
    await page.mouse.up();
    await review(page, w, "induction-answers", { full: false });
    await button(dialog, "Save").click();
    await expect(page.locator("[data-passed]")).toContainText("Passed · 100 %");
    await expect(page.locator('[data-worker="' + card + '"]')).toContainText("18 Dec 2027");
    await review(page, w, "induction-session");
    // The gate lets in now.
    expect((await post(page, "hse/gate/scan", { projectId: "LVR-A", code: card })).result).toBe("ALLOWED");
  },
  240000,
);

everySize(
  "Toolbox talks",
  async (page, w) => {
    const dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    await open(page, "/hse/toolbox?project=LVR-A", "Toolbox talks");
    await expect(page.locator('[data-talk="TBT-0418"]')).toContainText("Present 118");
    await expect(page.locator('[data-source="INC-0063"]')).toContainText("From an incident of yesterday");
    await expect(page.locator("[data-absent]")).toBeVisible();
    await review(page, w, "toolbox");
    // The talk of a crew: the topic of yesterday, two cards, a photo.
    await page.locator('[data-source="OBS-0451"]').getByRole("button", { name: "Take this" }).click();
    for (const c of ["CLS-W-050", "CLS-W-051"]) {
      await dialog.getByLabel("Code on the card").fill(c);
      await button(dialog, "Add").click();
    }
    await expect(dialog.locator("[data-present]")).toHaveAttribute("data-present", "2");
    await dialog.getByLabel("Crew").fill("Slab 14");
    await dialog.locator(".sitePhotoPick input[type=file]").setInputFiles("seeds/demo/service-after.png");
    await expect(dialog.locator(".sitePhotoPick")).toContainText("Photos 1");
    await review(page, w, "talk-form", { full: false });
    await button(dialog, "Save").click();
    // It opens at once with its number.
    await expect(page.locator("h1")).toHaveText(/TBT-04(19|2\d)/);
    await expect(page.locator("[data-detail]")).toContainText("OBS-0451");
    await expect(page.locator("[data-detail]")).toContainText("Slab 14");
    await expect(page.locator("[data-detail] img")).toBeVisible();
    await review(page, w, "talk");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/toolbox?project=LVR-A", say(l, "Toolbox talks"));
      await expect(page.locator('[data-talk="TBT-0418"]')).toBeVisible();
      await review(page, w, "toolbox-" + l);
    }
    await language(page, "en");
  },
  240000,
);

everySize(
  "Labour documents",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      paper = (key) => page.locator('[data-paper="' + key + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/labour-documents?project=all", "Labour documents");
    await expect(page.locator("[data-project]")).toHaveCount(2);
    await open(page, "/hse/labour-documents?project=NH44-B", "Labour documents");
    await expect(paper("LABOUR_LICENCE")).toContainText("31 Dec 2026");
    await expect(paper("LABOUR_LICENCE")).toContainText("10 Dec 2026");
    await expect(paper("LABOUR_LICENCE")).toContainText("Ends soon");
    await expect(page.locator("[data-paper]")).toHaveCount(6);
    await expect(page.locator("[data-held]")).toContainText("does not hold the bill");
    await review(page, w, "labour");
    // The insurance is renewed and goes to the client again.
    await button(paper("CONTRACTORS_ALL_RISK"), "Renew").click();
    await expect(dialog).toContainText("The new document replaces this one");
    await dialog.getByLabel("Number").fill("CAR-" + w);
    await dialog.getByLabel("Valid until").fill("2028-06-30");
    await review(page, w, "labour-form", { full: false });
    await button(dialog, "Save").click();
    await expect(paper("CONTRACTORS_ALL_RISK")).toContainText("Not submitted");
    await button(paper("CONTRACTORS_ALL_RISK"), "Mark submitted").click();
    await button(dialog, "Save").click();
    await expect(paper("CONTRACTORS_ALL_RISK")).toContainText("18 Dec 2026");
    await expect(paper("CONTRACTORS_ALL_RISK")).toContainText("Naveen T");
    // The Safety Engineer reads and changes nothing.
    await projectSession(page, "farhan.s", () => code);
    await open(page, "/hse/labour-documents?project=NH44-B", "Labour documents");
    await expect(paper("EPFO")).toContainText("Valid");
    await expect(page.locator("[data-project] .siteButtons")).toHaveCount(0);
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/labour-documents?project=NH44-B", say(l, "Labour documents"));
      await expect(paper("LABOUR_LICENCE")).toBeVisible();
      await review(page, w, "labour-" + l);
    }
    await language(page, "en");
  },
  240000,
);

test("a supervisor has no labour documents, and a reader of the gate reads no card", async ({ page }) => {
  await projectSession(page, "raju.b", () => code);
  const paths = (await (await page.request.get("/api/v1/ui/navigation")).json()).data.groups.flatMap((g) => g.pages.map((p) => p.path));
  for (const p of ["/hse/workers", "/hse/gate", "/hse/induction", "/hse/toolbox"]) expect(paths).toContain(p);
  expect(paths).not.toContain("/hse/labour-documents");
  await projectSession(page, "ramesh.p", () => code);
  await open(page, "/hse/gate?project=LVR-A", "Worker gate");
  await expect(page.locator('[data-count="scanned"] dd')).not.toBeEmpty();
  await expect(page.locator(".hseRead")).toHaveCount(0);
});

// Without signal the browser writes its failed calls into the console, so this
// stands outside everySize.
test("the gate and a talk without signal: the phone answers, and sends when it can", async ({ page }) => {
  test.setTimeout(180000);
  const w = page.viewportSize().width,
    dialog = page.getByRole("dialog"),
    signal = async (on) => {
      await page.context().setOffline(!on);
      if (on) await page.evaluate(() => window.dispatchEvent(new Event("online")));
    },
    waiting = page.locator(".siteEntry");
  await page.clock.setFixedTime(clock);
  await projectSession(page, "raju.b", () => code);
  const list = page.waitForResponse((r) => r.url().includes("/hse/gate/list") && r.ok());
  await open(page, "/hse/gate?project=LVR-A", "Worker gate");
  await expect(page.locator('[data-count="scanned"] dd')).toHaveText("128");
  await (await list).finished();
  await signal(false);
  await read(page, "BHV-W-132");
  await expect(answer(page)).toHaveAttribute("data-result", "REFUSED");
  await expect(answer(page)).toContainText("Answer of this phone, from the list of 10:40");
  await read(page, "BHV-W-087");
  await expect(answer(page)).toHaveAttribute("data-result", "ALLOWED");
  await expect(waiting).toHaveCount(2);
  await review(page, w, "gate-offline");
  await signal(true);
  await expect(waiting).toHaveCount(0);
  await expect(page.locator('[data-last] [data-worker="BHV-W-132"]').first()).toContainText("Refused");
  await expect(page.locator('[data-count="scanned"] dd')).toHaveText("128");
  // The talk.
  await open(page, "/hse/toolbox?project=LVR-A", "Toolbox talks");
  const topic = page.locator('[data-source="OBS-0451"]');
  await expect(topic).toBeVisible();
  await signal(false);
  await topic.getByRole("button", { name: "Take this" }).click();
  await dialog.getByLabel("Code on the card").fill("CLS-W-052");
  await button(dialog, "Add").click();
  await dialog.locator(".sitePhotoPick input[type=file]").setInputFiles("seeds/demo/service-after.png");
  await expect(dialog.locator(".sitePhotoPick")).toContainText("Photos 1");
  await button(dialog, "Save").click();
  await expect(page.locator(".sitePage")).toContainText("Kept on this phone. It goes out when there is signal.");
  await expect(waiting).toHaveCount(1);
  await signal(true);
  await expect(waiting).toHaveCount(0);
  const made = page.locator("[data-talk]").filter({ hasText: "Present 1" }).filter({ hasNotText: "TBT-0418" }).first();
  await expect(made).toContainText("OBS-0451");
  await expect(page.locator('[data-absent] [data-worker="CLS-W-052"]')).toHaveCount(0);
});
