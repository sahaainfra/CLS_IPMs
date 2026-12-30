import { test, expect } from "@playwright/test";
import { seedHsePpe } from "../seeds/demo/hsePpe.js";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  // The scenario of PPE is not part of the standard demo.
  ({ db, config }) => seedHsePpe(db, config),
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-120/";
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
const read = async (page, path) => (await (await page.request.get("/api/v1/" + path)).json()).data;
async function language(page, value) {
  const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language: value } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await page.goto("about:blank");
}
async function open(page, path, title) {
  await page.goto("/#" + path);
  await expect(page.locator("h1")).toHaveText(title);
}
const card = async (page, text) => {
  await page.locator(".hseCard").first().getByLabel("Code on the card").fill(text);
  await button(page.locator(".hseCard").first(), "Add").click();
};
const sign = async (page, root) => {
  const pad = root.locator("canvas");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 15, { steps: 5 });
  await page.mouse.move(box.x + 170, box.y + 60, { steps: 5 });
  await page.mouse.up();
};

everySize(
  "Issue PPE",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      worker = w === 390 ? "KRP-W-011" : "KRP-W-010";
    await page.clock.setFixedTime(clock);
    await projectSession(page, "farhan.s", () => code);
    await open(page, "/hse/ppe-issue?project=NH44-B", "Issue PPE");
    await expect(page.locator("[data-term]")).toContainText("WOP-0002 · Recovered at the issue rate");
    await expect(page.locator('[data-worker="KRP-W-004"]')).toContainText("Kit complete");
    await expect(page.locator('[data-worker="KRP-W-001"]')).toContainText("Missing 5");
    await review(page, w, "issue");
    // One of the piling crew: the kit is ticked, a harness is added, a signature.
    await card(page, worker);
    await expect(dialog.locator('[data-ppe="Helmet"] input')).toBeChecked();
    await expect(dialog.locator('[data-ppe="Full-body harness"] input').first()).not.toBeChecked();
    await expect(dialog.locator('[data-ppe="Helmet"]')).toContainText("In the store");
    await expect(dialog.locator("[data-ack]")).toHaveAttribute("data-ack", "CARD");
    await review(page, w, "worker", { full: false });
    await button(dialog, "Take over").click();
    await expect(page.locator('[data-worker="' + worker + '"]')).toContainText("Gets 4");
    // One who has a helmet already: before its day only with a reason, confirmed later.
    await page.locator('[data-worker="KRP-W-005"]').click();
    await dialog.locator('[data-ppe="Helmet"] input').first().check();
    await dialog.getByLabel("Why before its day").fill("The chin strap broke");
    await dialog.getByLabel("Card of the worker").fill("KRP-W-006");
    await button(dialog, "Check").click();
    await expect(dialog.getByRole("alert")).toHaveText("This is another card");
    await review(page, w, "worker-early", { full: false });
    await button(dialog, "Take over").click();
    await page.getByRole("button", { name: /^Issue · 5$/ }).click();
    await expect(page.locator("h1")).toHaveText(/^ISS-\d+$/);
    await expect(page.locator("[data-slip]")).toContainText("Krishna Piling");
    await expect(page.locator("[data-slip]")).toContainText("Waiting for the workers");
    await button(page.locator('[data-worker="KRP-W-005"]'), "Confirm").click();
    await button(dialog, "Signature or thumb mark").click();
    await sign(page, dialog);
    await button(dialog, "Save").click();
    await expect(page.locator("[data-slip]")).toContainText("Confirmed by every worker");
    await review(page, w, "slip");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/ppe-issue?project=NH44-B", say(l, "Issue PPE"));
      await expect(page.locator('[data-worker="KRP-W-004"]')).toBeVisible();
      await review(page, w, "issue-" + l);
    }
    await language(page, "en");
  },
  300000,
);

everySize(
  "PPE register",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      list = (key) => page.locator('[data-list="' + key + '"]'),
      count = (p, key) => page.locator('[data-project="' + p + '"] [data-count="' + key + '"] dd');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/ppe-register?project=all", "PPE register");
    await expect(count("LVR-A", "due")).toHaveText("14");
    await expect(count("NH44-B", "due")).toHaveText("6");
    await open(page, "/hse/ppe-register?project=LVR-A", "PPE register");
    if (w !== 390) await expect(count("LVR-A", "issued")).toHaveText("46 · ₹38,640.00");
    await review(page, w, "register", { full: w >= 768 });
    await list("due").click();
    await expect(page.locator("[data-total]")).toHaveAttribute("data-total", "14");
    await expect(page.locator("[data-piece]").first()).toContainText("Due this week");
    // A helmet that is lost: free of cost, and recovered all the same.
    await list("all").click();
    await page.getByLabel("Search PPE").fill("Helmet");
    await expect(page.locator("[data-total]")).toHaveAttribute("data-total", "10");
    const piece = page.locator("[data-piece]").filter({ hasNotText: "Lost" }).first();
    await (w < 1024 ? piece : piece.locator("button")).click();
    await review(page, w, "piece", { full: false });
    await button(dialog, "Lost").click();
    await dialog.getByLabel("Reason").fill("Fell into the shaft");
    await button(dialog, "Save").click();
    await expect(dialog.getByRole("alert")).toHaveText("Add a photo");
    await dialog.locator("input[type=file]").first().setInputFiles("seeds/demo/service-after.png");
    await expect(dialog).toContainText("service-after.png");
    await button(dialog, "Save").click();
    await expect(dialog).toHaveCount(0);
    await list("closed").click();
    await expect(page.locator("[data-piece]").first()).toContainText("Lost");
    await expect(page.locator("[data-piece]").first()).toContainText("Recoverable");
    // The kits: a size and the days are changed, a kit is added.
    await open(page, "/hse/ppe-register?project=NH44-B&q=kits", "Kits and items");
    await expect(page.locator('[data-kit="Welder"]')).toContainText("Face shield");
    await review(page, w, "kits");
    await button(page.locator('[data-item="PPE-N-VES"]'), "Change").click();
    await dialog.getByLabel("Size").fill(w === 390 ? "L" : "M");
    await review(page, w, "item", { full: false });
    await button(dialog, "Save").click();
    await expect(page.locator('[data-item="PPE-N-VES"]')).toContainText(w === 390 ? "Vest · L" : "Vest · M");
    await button(page.locator('[data-kit="Welder"]'), "Change").click();
    await review(page, w, "kit", { full: false });
    await button(dialog.locator("form"), "Close").click();
    // The supervisor reads, and changes nothing.
    await projectSession(page, "raju.b", () => code);
    await open(page, "/hse/ppe-register?project=LVR-A", "PPE register");
    await expect(count("LVR-A", "issued")).toHaveText("46");
    await expect(page.getByRole("button", { name: "Issue PPE" })).toHaveCount(0);
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/ppe-register?project=LVR-A", say(l, "PPE register"));
      await expect(page.locator("[data-piece]").first()).toBeVisible();
      await review(page, w, "register-" + l);
    }
    await language(page, "en");
  },
  300000,
);

// Without signal the browser writes its failed calls into the console, so this
// stands outside everySize.
test("a welder's kit for two workers without signal: one slip in Stores, and the recovery waits for the bill", async ({ page }) => {
  test.setTimeout(180000);
  const w = page.viewportSize().width,
    dialog = page.getByRole("dialog"),
    waiting = page.locator(".siteEntry"),
    kit = ["Helmet", "Safety shoes", "Face shield", "Apron", "Welding gloves"];
  await page.clock.setFixedTime(clock);
  await projectSession(page, "farhan.s", () => code);
  await open(page, "/hse/ppe-issue?project=NH44-B", "Issue PPE");
  await expect(page.locator('[data-worker="KRP-W-001"]')).toBeVisible();
  const before = (await read(page, "hse/ppe-register?projectId=NH44-B&list=recovery")).total;
  await page.context().setOffline(true);
  for (const c of ["KRP-W-001", "KRP-W-002"]) {
    await card(page, c);
    for (const ppe of kit) await expect(dialog.locator('[data-ppe="' + ppe + '"] input').first()).toBeChecked();
    await button(dialog, "Take over").click();
  }
  await page.getByRole("button", { name: /^Issue · 10$/ }).click();
  await expect(page.locator(".sitePage")).toContainText("Kept on this phone. The slip is made when there is signal.");
  await expect(waiting).toHaveCount(1);
  await review(page, w, "offline");
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(waiting).toHaveCount(0);
  await expect(page.locator('[data-worker="KRP-W-001"]')).toContainText("Kit complete");
  const list = await read(page, "hse/ppe-register?projectId=NH44-B&list=recovery&q=KRP-W-001");
  expect((await read(page, "hse/ppe-register?projectId=NH44-B&list=recovery")).total).toBe(before + 10);
  expect(list.rows.every((x) => x.recovery.word === "Recoverable" && x.slip === list.rows[0].slip)).toBe(true);
  // Stores has one slip of it, under its own word.
  await projectSession(page, "yadagiri.m", () => code);
  await page.goto("/#/inv/issues?project=NH44-B&id=" + list.rows[0].slipId);
  await expect(page.locator(".content")).toContainText(list.rows[0].slip);
  await expect(page.locator(".content")).toContainText("PPE to workers");
  // Subcontracts: the slip stands on the work order of Krishna Piling.
  await projectSession(page, "mounika.s", () => code);
  const res = await page.request.post("/api/v1/ctr/sub-bills/preview", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { projectId: "NH44-B", workOrderId: "WOP-0002", kind: "FINAL", lineIds: [] },
  });
  const rows = (await res.json()).data.rows.filter((x) => x.source === list.rows[0].slip);
  expect(rows.map((x) => x.name)).toEqual(Array(5).fill("PPE issued"));
  expect(rows.reduce((n, x) => n + x.amount, 0)).toBe(628000);
});
