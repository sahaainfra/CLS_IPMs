import { test, expect } from "@playwright/test";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
const start = Date.parse("2026-12-18T06:30:00Z");
let code,
  now = start;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
  permissions: ["geolocation"],
  geolocation: { latitude: 17.448, longitude: 78.391 },
});
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
  },
  () => now,
  (m) => {
    code = m.code;
  },
);
test("A draft written without signal, and changed on the server meanwhile", async ({
  page,
}) => {
  test.setTimeout(420000);
  const errors = [],
    refused = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) refused.push([r.status(), r.request().method()]);
  });
  const width = page.viewportSize().width;
  for (const w of width === 390 ? [360, 390] : [width]) {
    await page.setViewportSize({
      width: w,
      height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[w],
    });
    errors.length = refused.length = 0;
    const root = page.locator(".jmsPage"),
      card = root.locator(".phoneDraft"),
      button = (name, place = root) =>
        place.getByRole("button", { name, exact: true });
    now += 300000;
    await page.clock.setFixedTime(now);
    async function review(name) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        const still = await page.addStyleTag({
          content: ".notePage>.phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-080/" + name + "-" + w + ".png",
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      });
    }
    const call = async (method, path, data) => {
      const res = await page.request[method]("/api/v1/" + path, {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        ...(data && { data }),
      });
      expect(res.ok(), path + " " + (await res.text())).toBe(true);
      return (await res.json()).data;
    };
    await projectSession(page, "kiran.j", () => code);

    // 1. A sheet is changed on this phone and, before it is sent, on the web.
    const book = await call("get", "ctr/measurements?projectId=LVR-A&entry=1"),
      order = book.orders.find((o) => o.reference === "WOP-0001"),
      concrete = order.items.find((i) => i.kind === "dimensions");
    const body = (length, place) => ({
      projectId: "LVR-A",
      workOrderId: order.id,
      revision: order.revision,
      book: "MB-LVR-80",
      location: book.sites[0] + " · " + place,
      drawing: "S14",
      drawingRevision: "C",
      from: "2026-12-18",
      to: "2026-12-18",
      lines: [
        {
          itemId: concrete.id,
          activityId: concrete.activities[0].id,
          rows: [
            {
              number: 1,
              description: "Slab",
              length,
              breadth: 5,
              depth: 0.2,
            },
          ],
        },
      ],
    });
    const sheet = await call("post", "ctr/measurements", body(10, "Slab 14"));
    await page.goto("/#/ctr/measurements?project=LVR-A&id=" + sheet.id);
    await button("Edit").click();
    await root.getByLabel("Length").first().fill("20");
    await expect(root).toContainText("20.000 m³");
    const web = await call("patch", "ctr/measurements/" + sheet.id, {
      ...body(12, "Slab 15"),
      version: sheet.version,
    });
    await page.context().setOffline(true);
    await button("Save").click();
    await expect(root).toContainText("Draft queued on this device");
    await expect(card).toHaveCount(0);
    await page.context().setOffline(false);
    await page.goto("/#/ctr/measurements?project=LVR-A");
    await expect(card).toContainText("Compare before sending");
    for (const text of [
      "On phone",
      "On server",
      "20.000 m³",
      "12.000 m³",
      "Slab 14",
      "Slab 15",
    ])
      await expect(card).toContainText(text);
    await review("sheet-both");
    await button("Send phone version", card).click();
    await expect(card).toHaveCount(0);
    const kept = await call("get", "ctr/measurements/" + sheet.id);
    expect(kept.lines[0].quantity_milli).toBe(20000);
    expect(kept.version).toBeGreaterThan(web.version);

    // 2. A debit note with its photo waits, and goes to the server once.
    const posts = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/v1/ctr/debit-notes"))
        posts.push(r);
    });
    await page.goto("/#/ctr/debit-notes/new?project=LVR-A");
    await root.getByLabel("Work order").selectOption({ index: 1 });
    await button("Our labour").click();
    await root.getByLabel("Gang").fill("Helpers");
    await root.getByLabel("People", { exact: true }).fill("4");
    await root.getByLabel("Days", { exact: true }).fill("1.5");
    await root.getByLabel("Rate per person per day ₹").fill("750");
    await root.getByLabel("What happened").fill("Cleared waste at slab " + w);
    await page.context().setOffline(true);
    const taken = now;
    await root.locator("input[capture]").setInputFiles({
      name: "waste.jpg",
      mimeType: "image/jpeg",
      buffer: await sitePhoto(),
    });
    await expect(root).toContainText("Photos · 1");
    await button("Save draft").click();
    await expect(root).toContainText("Draft queued on this device");
    expect(posts).toHaveLength(0);
    now += 7200000;
    await page.clock.setFixedTime(now);
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/ctr/debit-notes") &&
        r.request().method() === "POST",
    );
    await page.context().setOffline(false);
    const { data: made } = await (await saved).json();
    await page.goto("/#/ctr/debit-notes/" + made.id + "?project=LVR-A");
    await expect(root).toContainText("Cleared waste at slab " + w);
    await expect(card).toHaveCount(0);
    expect(posts).toHaveLength(1);
    const note = await call("get", "ctr/debit-notes/" + made.id);
    expect(note.photos).toHaveLength(1);
    expect(Date.parse(note.photos[0].takenAt)).toBe(taken);

    // 3. This time the version of the server stays.
    await button("Edit").click();
    await root.getByLabel("People", { exact: true }).fill("6");
    await call("patch", "ctr/debit-notes/" + made.id, {
      version: note.version,
      workOrderId: note.workOrderId,
      kind: note.kind,
      day: note.day,
      words: note.words,
      costCode: note.costCode?.code ?? null,
      wbs: note.wbs,
      working: {
        gang: "Helpers",
        people: 5,
        daysMilli: 1500,
        ratePaise: 75000,
      },
    });
    await page.context().setOffline(true);
    await button("Save draft").click();
    await expect(root).toContainText("Draft queued on this device");
    await page.context().setOffline(false);
    await page.goto("/#/ctr/debit-notes?project=LVR-A");
    await expect(card).toContainText("Compare before sending");
    await expect(
      card.locator("[data-differs]").filter({ hasText: "People" }),
    ).toContainText("65");
    await review("note-both");
    await button("Use server version", card).click();
    await expect(card).toHaveCount(0);
    expect((await call("get", "ctr/debit-notes/" + made.id)).input.people).toBe(
      5,
    );
    // The server refused the sheet and the note once each, and nothing else.
    expect(refused).toEqual([
      [409, "PATCH"],
      [409, "PATCH"],
    ]);
    expect(errors).toEqual(
      Array(2).fill(
        "Failed to load resource: the server responded with a status of 409 (Conflict)",
      ),
    );
  }
});
