import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T12:00:00Z");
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
const pictures = "audit-reports/fresh-ui/ERP-096/";
async function review(page, w, name, full = true) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  hindrance = (reference) =>
    data.prepare("SELECT * FROM site_hindrances WHERE reference=?").get(reference),
  png = readFileSync("seeds/demo/service-after.png"),
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ language: l }),
        }),
      l,
    );
everySize(
  "Hindrances, the register and one hindrance",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      wide = w > 1023,
      ref = (n) => root.locator('[data-ref="' + n + '"]'),
      open = (n) => (wide ? ref(n).getByRole("button") : ref(n)).click(),
      back = () => (wide ? null : page.locator(".pageBack").click());
    await page.clock.setFixedTime(clock);
    await projectSession(page, "mahesh.r", () => code);
    await page.goto("/#/site/hindrances?project=all");
    await expect(page.locator("h1")).toHaveText("Hindrance register");
    // The newest stop stands first.
    await expect(root.locator("[data-ref]")).toHaveCount(3);
    await expect(root.locator("[data-ref]").first()).toContainText("HND-0007");
    await expect(ref("HND-0008")).toContainText("Lobby flooring");
    await expect(ref("HND-0008")).toContainText("Client");
    await expect(ref("HND-0008")).toContainText("Open");
    await expect(ref("HND-0008")).toContainText("9");
    await expect(ref("HND-0006")).toContainText("52");
    await expect(ref("HND-0006")).toContainText("Closed");
    // Days lost this year: NH-44 Weather 52, Subcontractor 2; Lakeview Client 9.
    const days = root.locator("[data-days]");
    await expect(days.locator('[data-project="NH44-B"] [data-cause="WEATHER"]')).toHaveText("Weather 52");
    await expect(days.locator('[data-project="NH44-B"] [data-cause="SUBCONTRACTOR"]')).toHaveText("Subcontractor 2");
    await expect(days.locator('[data-project="LVR-A"] [data-cause="CLIENT"]')).toHaveText("Client 9 (open)");
    for (const [chip, n] of [["ALL", 3], ["OPEN", 1], ["CLIENT", 1], ["SUBCONTRACTOR", 1], ["WEATHER", 1]])
      await expect(root.locator('[data-chip="' + chip + '"]')).toContainText(String(n));
    if (wide) await open("HND-0008");
    await review(page, w, "register");
    await days.locator('[data-by="work"]').click();
    await expect(days.locator('[data-work="NH44-B.04.001"]')).toContainText("52");
    await root.locator('[data-chip="WEATHER"]').click();
    await expect(root.locator("[data-ref]")).toHaveCount(1);
    await root.locator('[data-chip="ALL"]').click();
    await expect(root.locator("[data-ref]")).toHaveCount(3);
    // One hindrance: two approvers, nine days, the letter.
    await open("HND-0008");
    const lobby = root.locator('[data-hindrance="HND-0008"]');
    await expect(lobby).toContainText("9 days");
    await expect(lobby).toContainText("Ramya D, Ramesh P");
    await expect(lobby).toContainText("Lakeview Developers LLP");
    await expect(lobby.locator("[data-links]")).toContainText("No critical activity is affected");
    await expect(lobby.locator(".protocol")).toBeVisible();
    await review(page, w, "hindrance");
    await button(lobby, "Draft letter to the client").click();
    await expect(dialog).toContainText("Lakeview Developers LLP");
    await expect(dialog).toContainText("Days lost up to 18 Dec 2026: 9");
    await review(page, w, "letter", false);
    await page.keyboard.press("Escape");
    await back();
    await open("HND-0006");
    await expect(root.locator('[data-hindrance="HND-0006"] [data-links]')).toContainText("DL/00009");
    await back();
    await open("HND-0007");
    const rig = root.locator('[data-hindrance="HND-0007"]');
    await expect(rig).toContainText("WOP-0002");
    await expect(rig).toContainText("2 days");
    await expect(rig.locator("[data-links]")).toContainText("The work order has no delay terms");
    // The same days on the work order and the dashboard of the subcontractor.
    const firm = data
      .prepare("SELECT s.id FROM ctr_subcontractors s JOIN mdm_catalog p ON p.id=s.partner_id WHERE p.name='Krishna Piling'")
      .get();
    await page.goto("/#/ctr/sub-dashboard?project=NH44-B&id=" + firm.id);
    await expect(page.locator(".subOverview")).toContainText("Krishna Piling");
    // A phone shows the site records behind "Show all".
    const all = page.getByRole("button", { name: "Show all", exact: true });
    if (await all.isVisible()) await all.click();
    await expect(page.locator('[data-hindrances="caused"]').first()).toContainText("HND-0007");
    await expect(page.locator('[data-hindrances="caused"]').first()).toContainText("2");
  },
  300000,
);
everySize(
  "Hindrances, writing, approving and closing",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      form = root.locator("[data-form]"),
      bar = phone ? root.locator(".phoneAction") : form;
    await page.clock.setFixedTime(clock);
    await projectSession(page, "kiran.j", () => code);
    await page.goto("/#/site/hindrances?project=LVR-A");
    await button(root, "New hindrance").first().click();
    await expect(form).toBeVisible();
    await button(bar, "Send").click();
    await expect(form.getByRole("alert")).toHaveText("Choose whose cause it was");
    await form.locator('[data-cause="CLIENT"]').click();
    await form.getByLabel("Why did the work stop").fill("Client stopped the painting in block A");
    await form.getByLabel("Stopped at").fill("2026-12-17T08:00");
    await form.getByLabel("Place", { exact: true }).fill("Tower A");
    if (phone) await root.locator("[data-more] .deskToggle").click();
    await form.getByLabel("Work affected").selectOption({ label: "LVR-A.05 · 05 Finishes" });
    await form.getByLabel("Number", { exact: true }).fill("LTR-31");
    await button(form, "Add").click();
    const idle = form.getByLabel("Add idle labour or a machine");
    await idle.selectOption({ label: "Mason · Skilled" });
    await form.getByLabel("People").fill("4");
    await idle.selectOption({ label: "Tower crane · TC-2" });
    await review(page, w, "form");
    await button(bar, "Send").click();
    await expect(root.locator("[data-hindrance]")).toContainText("Client stopped the painting");
    const row = data.prepare("SELECT * FROM site_hindrances ORDER BY rowid DESC LIMIT 1").get(),
      at = "/#/site/hindrances?project=LVR-A&id=" + row.id,
      card = root.locator('[data-hindrance="' + row.reference + '"]');
    expect([row.state, row.cause]).toEqual(["SUBMITTED", "CLIENT"]);
    await expect(card).toContainText("Waiting approval");
    await expect(card).toContainText("LTR-31");
    for (const who of ["ramya.d", "ramesh.p"]) {
      await projectSession(page, who, () => code);
      await page.goto(at);
      await button(root, "Approve").first().click();
      if (await dialog.isVisible().catch(() => false)) await button(dialog, "Approve").click();
      await expect
        .poll(() => data.prepare("SELECT count(*) n FROM wf_tasks t JOIN wf_instances i ON i.id=t.instance_id WHERE i.doc_id=? AND t.action='approve'").get(row.id).n)
        .toBe(who === "ramya.d" ? 1 : 2);
    }
    // The Project Manager sees the money: the rate of the masons, none for the crane.
    await page.goto(at);
    await expect(card.locator("[data-idle]")).toContainText("₹7,600.00");
    await expect(card.locator("[data-idle]")).toContainText("No approved rate");
    await review(page, w, "approved");
    // The site closes it: half a day on the second day, and the days are final.
    await projectSession(page, "kiran.j", () => code);
    await page.goto(at);
    await expect(card.locator("[data-idle]")).not.toContainText("₹");
    await button(root, "Work started again").click();
    await dialog.getByLabel("When did the work start again").fill("2026-12-18T06:00");
    await review(page, w, "close", false);
    await button(dialog, "Close hindrance").click();
    await expect(card).toContainText("Closed");
    await expect(card).toContainText("1.5 days");
    expect(hindrance(row.reference).days_milli).toBe(1500);
    expect(data.prepare("SELECT amount_paise a FROM core_posting_queue WHERE event_name='site.post.hindrance_claim' AND doc_id=?").all(row.id)).toEqual([{ a: 570000 }]);
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.goto("/#/site/hindrances?project=LVR-A");
      await page.reload();
      await expect(root.locator('[data-ref="' + row.reference + '"]')).toBeVisible();
      await noOverflow(page);
      await noCutText(page);
      if (w === 390 || w === 1280)
        await page.screenshot({ path: pictures + "register-" + l + "-" + w + ".png" });
    }
    await language(page, "en");
  },
  300000,
);
test("A blocked work item becomes a hindrance on a phone without signal", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(clock);
  const root = page.locator(".sitePage"),
    form = root.locator("[data-form]"),
    bar = root.locator(".phoneAction"),
    item = data.prepare("SELECT * FROM site_work_items WHERE reference='WI-0206'").get(),
    made = () => data.prepare("SELECT * FROM site_hindrances WHERE work_item_id=?").all(item.id);
  await projectSession(page, "gopal.k", () => code);
  await page.goto("/#/site/desk?project=NH44-B&id=" + item.id);
  await button(root, "Raise hindrance").click();
  await expect(form).toContainText("WI-0206");
  // What the work item knows is there already.
  await expect(form.getByLabel("Why did the work stop")).toHaveValue("waiting for TQ-0015");
  await expect(form.getByLabel("Place", { exact: true })).toHaveValue("Pier P9");
  await form.locator('[data-cause="OTHER"]').click();
  await form.getByLabel("Stopped at").fill("2026-12-17T09:30");
  await page.context().setOffline(true);
  await form.locator("input[type=file]").first().setInputFiles({
    name: "p9.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(form).toContainText("Photos 1");
  await button(bar, "Send").click();
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  await expect(root).toContainText("Saved on this phone. It goes when there is signal.");
  await review(page, 390, "offline-waiting");
  expect(made()).toHaveLength(0);
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  await expect.poll(() => made().length).toBe(1);
  const [row] = made();
  expect([row.state, row.location, JSON.parse(row.evidence_json)[0].number]).toEqual(["SUBMITTED", "Pier P9", "TQ-0015"]);
  expect(data.prepare("SELECT count(*) n FROM core_record_files WHERE entity_type='site_hindrances' AND entity_id=?").get(row.id).n).toBe(1);
  await root.locator('[data-ref="' + row.reference + '"]').click();
  await expect(root.locator(".sitePhotos img")).toHaveCount(1);
  // The desk shows it, and offers no second one.
  await page.goto("/#/site/desk?project=NH44-B&id=" + item.id);
  await expect(root.locator('[data-hindrance="' + row.reference + '"]')).toBeVisible();
  await expect(button(root, "Raise hindrance")).toHaveCount(0);
});
