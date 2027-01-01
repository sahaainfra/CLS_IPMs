import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { everySize } from "./cls-page-helpers";
import { button, people, reviewer, seedMoney } from "./payments-fixture";
import { usePersonalServer } from "./personal-fixture";
// The payment run of the demo for 19 Dec: proposed by priority, its held bills
// outside the total, approved on the phone with a one-time code, released by a
// third person, and the bank file that only the release gives.
const start = Date.parse("2026-12-18T06:40:00Z");
let passed = 0,
  mail;
const clock = { now: () => start + passed, pass: (ms) => (passed += ms) },
  who = people(() => mail);
usePersonalServer(seedMoney, clock.now, (m) => {
  mail = m.code ?? mail;
});
everySize(
  "Payment run",
  async (page, w) => {
    const root = page.locator(".prunPage"),
      dialog = page.getByRole("dialog"),
      wide = w >= 900,
      review = reviewer(page, w),
      read = async (path) =>
        (await (await page.request.get("/api/v1/fin/payments/" + path)).json()).data,
      open = async (q = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/payment-runs" + (q && "?" + q));
        await expect(root).toBeVisible();
      },
      line = (no) => root.locator('[data-line="' + no + '"]').first();
    await page.clock.setFixedTime(clock.now());

    // The list says what the server says.
    await who.as(page, "lakshmi.v");
    await open();
    const list = await read("runs?projectId=all"),
      [run, paid] = ["PRP/26-27/0002", "PRP/26-27/0001"].map((no) =>
        list.rows.find((r) => r.number === no),
      );
    await expect(root.locator('[data-run="' + run.number + '"]')).toContainText(cash(run.totalPaise));
    await expect(root.locator('[data-figure="Released this month"] dd')).toHaveText(cash(list.totals.releasedPaise));
    await review("runs");

    // One run: the priorities in order, the total of its lines, the held apart.
    await open("id=" + run.id);
    const r = await read("proposals/" + run.id);
    await expect(root.locator('[data-figure="total"]').first()).toHaveText(cash(r.totalPaise));
    expect(r.totalPaise).toBe(r.lines.reduce((n, l) => n + l.paidPaise, 0));
    expect(r.lines.map((l) => l.priority)).toEqual(["CRITICAL", "DUE", "DUE"]);
    await expect(line("DTT/PD/26")).toContainText("₹9,00,000.00");
    await expect(line("DTT/PD/26")).toContainText("Part, steel for slab 14");
    await expect(root.locator('[data-held="KP/MOB/1"]')).toContainText("Held: bank change");
    await expect(root.locator('[data-held="KEH/0412"]')).toContainText("Days differ by 8");
    // On a phone the second width finds the run released: nothing is left out then.
    if (r.state === "SUBMITTED")
      await expect(root.locator('[data-late="GCA/FR/41"]')).toContainText("Godavari Cement Agencies");
    if (wide) await expect(root.locator('[data-figure="Not proposed"] dd')).toHaveText("1");
    await review("run");

    // Suresh B approves with the code of his authenticator.
    await who.as(page, "suresh.b");
    await open("id=" + run.id);
    if (r.state === "SUBMITTED") {
      await review("approve", false);
      const code = await who.code(page, "suresh.b", clock);
      await button(page, "Approve with code").click();
      await dialog.getByLabel("One-time code").fill("000000");
      await button(dialog, "Approve").click();
      await expect(dialog.getByRole("alert")).toHaveText("The code is not right");
      await review("code", false);
      await dialog.getByLabel("One-time code").fill(code);
      await button(dialog, "Approve").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.locator(".payTitle")).toContainText("Approved, to release");
      // Who approved does not release.
      await expect(button(page, "Release")).toHaveCount(0);
      const refused = await page.request.post("/api/v1/fin/payments/proposals/" + run.id + "/release", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { code: await who.code(page, "suresh.b", clock) },
      });
      expect(refused.status()).toBe(403);
      // Lakshmi V checked it. She releases, as the third person.
      await who.as(page, "lakshmi.v");
      await open("id=" + run.id);
      const own = await who.code(page, "lakshmi.v", clock);
      await button(page, "Release").click();
      await dialog.getByLabel("One-time code").fill(own);
      await review("release", false);
      await button(dialog, "Release").click();
      await expect(dialog).toHaveCount(0);
    } else await who.as(page, "lakshmi.v");
    await open("id=" + run.id);
    await expect(root.locator(".payTitle")).toContainText("Released");
    await expect(line("SVT/CT/112")).toContainText("Paid");
    await expect(root.getByRole("link", { name: "Bank file" })).toBeVisible();
    const file = await page.request.get("/api/v1/fin/payments/proposals/" + run.id + "/bank-file"),
      text = await file.text();
    expect(file.status()).toBe(200);
    expect(text.trim().split("\n").length).toBe(r.lines.length + 1);
    expect(text).toContain("000000118802");
    expect(await page.content()).not.toContain("000000118802");
    await review("released");

    // The paid run gives its advice and its voucher.
    await open("id=" + paid.id);
    await expect(line("SBT/077")).toContainText("DEMOUTR0000118");
    await button(line("SBT/077"), "Advice").click();
    await expect(dialog.locator("svg, canvas").first()).toBeVisible();
    await page.keyboard.press("Escape");

    // A Site Engineer gets nothing of it from the server.
    await who.as(page, "kiran.j");
    for (const path of ["runs", "proposals/" + run.id, "proposals/" + run.id + "/bank-file"])
      expect((await page.request.get("/api/v1/fin/payments/" + path)).status()).toBe(403);

    await who.as(page, "lakshmi.v");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const q of ["", "id=" + run.id]) {
        await open(q);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(root.locator(".accCard").first()).toBeVisible();
        if (!q)
          await expect(page.locator("h1")).toHaveText(say(language, "Payments"));
        await review(language === "te" ? "telugu" + (q && "-run") : null, !!q);
      }
    }
  },
  600000,
  // The wrong code is refused.
  ["Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)"],
);
