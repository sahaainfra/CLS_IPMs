import { test, expect } from "@playwright/test";
import { siteOptions } from "../src/shared/site.js";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, workItemId;
usePersonalServer(
  ({ db }) => {
    workItemId = db
      .prepare("SELECT id FROM site_work_items WHERE reference='WI-0101'")
      .get().id;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-090/";
async function review(page, w, name, full = true) {
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ":is(.sitePage, .siteQueue)");
  }
  if (full) await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Site options",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      detail = page.locator("[data-detail]"),
      level = (id) => detail.locator('[data-level="' + id + '"]'),
      row = (key) => root.locator('[data-option="' + key + '"]'),
      tab = (name) => root.locator(".deskTabs").getByRole("button", { name });
    await page.clock.setFixedTime(clock);
    const open = async (project) => {
      await page.goto(
        "/#/site/settings" + (project ? "?project=" + project : ""),
      );
      await expect(page.locator("h1")).toHaveText("Site options");
      await expect(root.locator("[data-option]")).toHaveCount(siteOptions.length);
    };
    const pick = async (key) => {
      await row(key).click();
      await expect(detail).toHaveAttribute("data-detail", key);
    };
    const leave = async () => {
      if (!phone) return;
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    };
    // The Project Director: eleven options and the limits for entries without signal.
    await projectSession(page, "mahesh.r", () => code);
    await open();
    expect(siteOptions.filter((o) => !o.limit)).toHaveLength(11);
    for (const { key, label } of siteOptions)
      await expect(row(key)).toContainText(label);
    await expect(row("site.daily_entry_due_time")).toContainText("19:00");
    await expect(row("site.offline_max_days")).toContainText("3 days");
    // The picture of a row stands before its name, inside the row.
    const box = (part) =>
      row("site.offline_max_days").locator(part).first().boundingBox();
    expect((await box(".siteTile")).x + 32).toBeLessThan((await box("b")).x);
    await review(page, w, "options");
    await pick("site.opt.daily_measure_over_plan_pct");
    await expect(level("company")).toContainText("10 %");
    await expect(level("LVR-A")).toContainText("Same as company");
    await expect(level("NH44-B")).toContainText("Same as company");
    await review(page, w, "option", !phone);
    // What a change of the company value touches is shown before it is saved.
    await level("company").getByRole("button").click();
    await expect(dialog.locator(".siteReach li")).toHaveCount(2);
    await expect(
      dialog.locator(".siteReach li").filter({ hasText: "Lakeview" }),
    ).toContainText("Changes");
    // Without a reason nothing is saved.
    await dialog.getByLabel("Per cent").fill("15");
    await button(dialog, "Save").click();
    await expect(dialog.getByLabel("Reason")).toBeFocused();
    await review(page, w, "change", false);
    await button(dialog, "Close").last().click();
    // The menu has the group in the order of the work and only the pages that
    // are built.
    const nav = (await (await page.request.get("/api/v1/ui/navigation")).json())
      .data;
    const pages = nav.groups
      .find((g) => g.title === "Site work")
      .pages.map((p) => p.path);
    expect(pages).toContain("/site/settings");

    // The Project Manager gives the project its own value.
    await projectSession(page, "ramesh.p", () => code);
    await open("LVR-A");
    await pick("site.opt.daily_measure_over_plan_pct");
    await expect(level("company").getByRole("button")).toHaveCount(0);
    await expect(detail.locator("[data-level]")).toHaveCount(2);
    await level("LVR-A").getByRole("button").click();
    await dialog.getByLabel("Per cent").fill("15");
    await dialog.getByLabel("Reason").fill("Tower crane works at night");
    await button(dialog, "Save").click();
    if (phone) await expect(detail).toBeVisible();
    else await expect(dialog).toHaveCount(0);
    const saved =
      "Own value · Ramesh P · 18 Dec 2026 · Tower crane works at night";
    await expect(level("LVR-A")).toContainText("15 %");
    await expect(level("LVR-A")).toContainText(saved);
    await page.reload();
    await expect(row("site.opt.daily_measure_over_plan_pct")).toContainText(
      "15 %",
    );
    await pick("site.opt.daily_measure_over_plan_pct");
    await expect(level("LVR-A")).toContainText(saved);
    await expect(level("company")).toContainText("10 %");
    await review(page, w, "own-value", !phone);
    await leave();
    // A switch and a time, saved and taken back.
    await pick("site.opt.daily_measure_pm_approval");
    await level("LVR-A").getByRole("button").click();
    await dialog.getByLabel("Value").selectOption("off");
    await dialog.getByLabel("Reason").fill("First month of the tower");
    await button(dialog, "Save").click();
    await expect(level("LVR-A")).toContainText("Off");
    await expect(level("LVR-A")).toContainText("First month of the tower");
    await leave();
    await tab("Where it counts").click();
    const scope = root.locator(
      '[data-scope="site.opt.daily_measure_over_plan_pct"]',
    );
    await expect(scope).toContainText("15 %");
    await expect(scope).toContainText("Own value");
    await review(page, w, "scope");
    await tab("Changes").click();
    await expect(root.locator(".siteChanges li").first()).toContainText(
      "First month of the tower",
    );
    await expect(root.locator(".siteChanges")).toContainText("10 %");
    await review(page, w, "changes");
    await tab("Options").click();
    for (const key of [
      "site.opt.daily_measure_pm_approval",
      "site.opt.daily_measure_over_plan_pct",
    ]) {
      await pick(key);
      await level("LVR-A").getByRole("button").click();
      await dialog.getByLabel("Reason").fill("The same as every project");
      await button(dialog, "Same as company").click();
      await expect(level("LVR-A")).toContainText("Same as company");
      await leave();
    }
    // The page in Telugu and Hindi.
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await page.goto("about:blank");
      await page.goto("/#/site/settings?project=LVR-A");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(
        say(language, "Site options"),
      );
      await expect(row("site.opt.hindrance")).toContainText(
        say(language, "Hindrance register"),
      );
      if (language === "en") break;
      await review(page, w, "options-" + language);
      await pick("site.opt.hindrance");
      await review(page, w, "option-" + language, !phone);
      await level("LVR-A").getByRole("button").click();
      await review(page, w, "change-" + language, false);
      await page.keyboard.press("Escape");
      await leave();
    }
    // A Site Engineer has no such page, and the server refuses the change.
    await projectSession(page, "kiran.j", () => code);
    const refused = await page.request.put("/api/v1/site/settings", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: {
        key: "site.opt.daily_measure_pm_approval",
        projectId: "LVR-A",
        value: true,
        reason: "Not allowed",
      },
    });
    expect(refused.status()).toBe(403);
    const his = (await (await page.request.get("/api/v1/ui/navigation")).json())
      .data;
    expect(his.groups.flatMap((g) => g.pages.map((p) => p.path))).not.toContain(
      "/site/settings",
    );
  },
  300000,
);

// No page of Site work enters anything yet. The entry goes into the queue of the
// phone in the form in which saveEntry() writes it, and the shared queue sends it.
test("Site entries without signal", async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    // Without signal a call fails, and a second version is refused with 409.
    if (m.type() === "error" && !/net::ERR_|\b409\b/.test(m.text()))
      errors.push(m.text());
  });
  const width = page.viewportSize().width;
  for (const w of width === 390 ? [360, 390] : [width]) {
    await page.setViewportSize({
      width: w,
      height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[w],
    });
    const card = page.locator(".siteQueue"),
      call = async (body, status = 200) => {
        const res = await page.request.fetch(
          "/api/v1/site/selection" + (body ? "" : "?workItemId=" + workItemId),
          body && {
            method: "PUT",
            headers: { "Idempotency-Key": crypto.randomUUID() },
            data: { workItemId, ...body },
          },
        );
        expect(res.status()).toBe(status);
        return (await res.json()).data;
      },
      ids = (d) => d.elements.map((e) => e.id);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    const me = (await (await page.request.get("/api/v1/iam/me")).json()).data,
      owner = encodeURIComponent(
        JSON.stringify([
          me.companyId ?? me.user.companyId,
          me.userId ?? me.user.userId ?? me.user.id,
        ]),
      ),
      queue = (body, as = owner) =>
        page.evaluate(
          async ([workItemId, body, owner]) => {
            const db = await new Promise((resolve, reject) => {
              const r = indexedDB.open("cls-proof-queue", 1);
              r.onsuccess = () => resolve(r.result);
              r.onerror = () => reject(r.error);
            });
            const tx = db.transaction("pending", "readwrite");
            tx.objectStore("pending").put({
              key: crypto.randomUUID(),
              owner,
              site: {
                path: "site/selection",
                method: "PUT",
                body: { workItemId, ...body },
                photos: [],
                record: "selection/" + workItemId,
                name: "Columns C1 to C18",
                projectId: "LVR-A",
                madeAt: "2026-12-18T06:10:00.000Z",
              },
            });
            await new Promise((done) => (tx.oncomplete = done));
            db.close();
            dispatchEvent(new Event("cls-file-queue"));
          },
          [workItemId, body, as],
        );
    await page.goto("/#/my-day?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("My Day");
    await expect(card).toHaveCount(0);
    const start = await call();
    // Without signal the entry waits and the person sees it.
    await page.context().setOffline(true);
    await queue({ elements: ["C01", "C02"], version: start.version });
    await expect(card).toContainText("Waiting to send");
    await expect(card).toContainText("Columns C1 to C18");
    await expect(card.locator(".siteActs")).toHaveCount(0);
    await review(page, w, "queue-waiting");
    // With signal it goes out by itself, once.
    const sent = [];
    page.on("request", (r) => {
      if (r.method() === "PUT" && r.url().endsWith("/site/selection"))
        sent.push(r);
    });
    await page.context().setOffline(false);
    await expect(card).toHaveCount(0);
    const first = await call();
    expect([ids(first), first.version]).toEqual([
      ["C01", "C02"],
      start.version + 1,
    ]);
    expect(sent).toHaveLength(1);
    // The office changes the same record. The phone shows both versions.
    const conflict = async (elements) => {
      const now = await call();
      await page.context().setOffline(true);
      await queue({ elements, version: now.version });
      await call({ elements: ["C07"], version: now.version });
      await page.context().setOffline(false);
      await expect(card.getByRole("alert")).toContainText("another version");
      await expect(card.locator("tbody td")).toHaveText([
        elements.join(", "),
        "C07",
      ]);
    };
    await conflict(["C03", "C04"]);
    await review(page, w, "queue-two-versions");
    await button(card, "Send phone version").click();
    await expect(card).toHaveCount(0);
    expect(ids(await call())).toEqual(["C03", "C04"]);
    await conflict(["C05"]);
    await button(card, "Use server version").click();
    await expect(card).toHaveCount(0);
    expect(ids(await call())).toEqual(["C07"]);
    // Another person on the same phone does not see it and does not send it.
    await page.context().setOffline(true);
    await queue({ elements: ["C09"], version: 0 }, owner + "x");
    await page.context().setOffline(false);
    await page.reload();
    await expect(page.locator("h1")).toHaveText("My Day");
    await expect(card).toHaveCount(0);
    expect(ids(await call())).toEqual(["C07"]);
    expect(errors).toEqual([]);
  }
});
