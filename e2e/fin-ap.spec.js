import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedPayables } from "../seeds/demo/payables.js";
import { seedPostings } from "../seeds/demo/postings.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Supplier bills of the demo: the rig of the bridge billed ten days and worked
// two, so its bill is held and Anand K is asked; the aggregate of Lakeview
// matches its order and its receipt and is approved; a new bill is entered with
// its photo.
const clock = Date.parse("2026-12-18T06:10:00Z");
let code;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => {
    seedPostings(db, config);
    seedPayables(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Supplier bills",
  async (page, w) => {
    const root = page.locator(".payPage"),
      dialog = page.getByRole("dialog"),
      wide = w >= 1100,
      phone = w < 700,
      figure = (name) => root.locator('[data-figure="' + name + '"]'),
      bill = (no) => root.locator('[data-bill="' + no + '"]').first();
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        // The bar of a phone stands over the page. Its own words are checked, and
        // those behind it, each at their place.
        const still = await page.addStyleTag({
          content: ".payPage .phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-164/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style:
              "nav[aria-label=Main],.phoneAction{position:static!important}",
          }),
        });
    }
    const as = async (user) => {
      if (sessions.has(user)) {
        await page.goto("about:blank");
        await page.context().clearCookies();
        await page.context().addCookies(sessions.get(user));
        return;
      }
      await projectSession(page, user, () => code);
      sessions.set(user, await page.context().cookies());
    };
    const read = async (path) =>
      (await (await page.request.get("/api/v1/fin/ap/" + path)).json()).data;
    const open = async (q = "") => {
      await page.goto("about:blank");
      await page.goto("/#/finance/payables" + (q && "?" + q));
      await expect(root).toBeVisible();
    };
    const list = await (async () => {
      await as("lakshmi.v");
      return read("bills?projectId=all");
    })();
    const id = (no) => list.rows.find((r) => r.invoiceNo === no).id;

    // The desk counts what the server counts.
    await open();
    const desk = await read("match-desk?projectId=all");
    for (const [name, value] of [
      ["Waiting", desk.counts.waiting],
      ["Matched", desk.counts.matched],
      ["Held", desk.counts.held],
      ["Differs", desk.counts.differs],
    ])
      await expect(figure(name).locator("dd")).toHaveText(String(value));
    const rig = desk.rows.find((r) => r.invoiceNo === "KEH/0412");
    expect(rig.word).toMatchObject({ key: "DAYS", by: 8000 });
    await expect(bill("KEH/0412")).toContainText("Days differ by 8");
    await expect(bill("KEH/0412")).toContainText(cash(rig.netPaise));
    await review("desk");

    // The rig is held: its log is beside its bill, and Anand K was asked.
    if (wide) {
      await bill("KEH/0412").getByRole("button", { name: "KEH/0412" }).click();
      const selected = root.locator('.paySelected[data-bill="KEH/0412"]');
      await expect(selected).toContainText("Days differ by 8");
      await expect(selected).toContainText("Asked Anand K");
      await expect(selected).toContainText("2.000");
      await expect(selected).toContainText("10.000");
      await expect(button(selected, "Approve")).toHaveCount(0);
      await review("desk-held");
    }
    await open("id=" + rig.id);
    await expect(root).toContainText("Days differ by 8");
    await expect(root).toContainText("Asked Anand K");
    await expect(root.locator('[data-figure="net"]')).toContainText(
      cash(rig.netPaise),
    );
    await expect(button(root, "Approve")).toHaveCount(0);
    await expect(root.locator(".proofThumb img")).toBeVisible();
    await review("bill-held");
    // The server refuses it too.
    const flow = await page.request.get(
        "/api/v1/workflow/protocol?docType=FIN_AP_BILL&docId=" + rig.id,
      ),
      refused = await page.request.post(
        "/api/v1/workflow/tasks/" + (await flow.json()).data.taskId + "/act",
        {
          headers: { "Idempotency-Key": crypto.randomUUID() },
          data: { action: "approve", comment: "" },
        },
      );
    expect(refused.status()).toBe(409);
    expect((await refused.json()).error.message).toMatch(/Days differ/);

    // The aggregate matches. Each width reads it; the widest one approves.
    const sand = await read("bills/" + id("SKA/INV/124"));
    await open("id=" + sand.id);
    await expect(root).toContainText(cash(sand.totalPaise));
    await expect(root).toContainText("ITC held: not in 2B");
    await expect(root).toContainText("PO-0398");
    await expect(root).toContainText("GRN-0002");
    if (sand.state !== "APPROVED") {
      await expect(button(root, "Approve").first()).toBeVisible();
      await review("bill-matched");
    }
    if (w >= 1280 && sand.state === "MATCHED") {
      await button(root, "Approve").first().click();
      await expect
        .poll(async () => (await read("bills/" + sand.id)).approval.taskId)
        .toBeNull();
      await as("suresh.b");
      await open("id=" + sand.id);
      await button(root, "Approve").first().click();
      await expect(root.locator(".payTitle")).toContainText("Approved");
      expect((await read("bills/" + sand.id)).state).toBe("APPROVED");
      await as("lakshmi.v");
    }

    // The list and the receipts, each figure from the server.
    await open("q=bills");
    await expect(bill("SKA/INV/118")).toContainText("Approved");
    await expect(bill("SRW/0211")).toContainText("Possible duplicate");
    await expect(bill("SRW/0211")).toContainText(cash(14280000));
    await review("bills");
    await root.getByRole("searchbox").fill("KEH");
    await page.keyboard.press("Enter");
    await expect(root.locator("[data-bill]")).toHaveCount(1);
    await open("q=grni");
    const grni = await read("grni?projectId=all");
    await expect(figure("grni")).toContainText(cash(grni.totalPaise));
    await expect(root.locator("[data-grn]")).toHaveCount(grni.rows.length);
    await review("received");

    // A bill with its photo: the second half of nothing is refused, a bill of
    // the electricity of the site goes out.
    await as("naveen.k");
    await open();
    await button(root, "Enter a bill").click();
    const choice = (at, name) =>
      at.getByRole("combobox", { name, exact: true });
    await choice(root, "Kind of bill").selectOption("DIRECT");
    await choice(root, "Supplier").selectOption("VEW");
    await root.getByLabel("Invoice number").fill("VEW/" + w);
    await root.getByLabel("Invoice date").fill("2026-12-14");
    await choice(root, "Expense head").selectOption("ELECTRICITY");
    const line = root.locator('[data-line="1"]');
    await choice(line, "Cost code").selectOption("SOH-UTIL");
    await choice(line, "Work").selectOption("LVR-A.01");
    await line.getByLabel("Taxable amount (₹)").fill(String(1000 + w));
    await choice(line, "GST").selectOption("GST18");
    await root.getByLabel("Total of the invoice (₹)").fill("1");
    await expect(root.locator("[data-off]")).toBeVisible();
    await root
      .getByLabel("Total of the invoice (₹)")
      .fill(((1000 + w) * 1.18).toFixed(2));
    await expect(root.locator("[data-off]")).toHaveCount(0);
    await root
      .locator('input[type="file"]')
      .setInputFiles("seeds/demo/challan.png");
    await expect(root.locator(".payPhotos > [role=status]")).toContainText("1");
    await review("form");
    await button(page, "Send for approval").click();
    await expect(root.locator(".payTitle")).toContainText("VEW/" + w);
    await expect(root.locator(".payTitle")).toContainText("Matched");
    await expect(root.locator(".proofThumb img")).toBeVisible();
    // The maker may take it back, and cannot approve it.
    await expect(button(root, "Withdraw")).toBeVisible();
    await expect(button(root, "Approve")).toHaveCount(0);

    // Anand K sees his question and answers it once.
    await as("anand.k");
    await open("id=" + rig.id);
    const mine = root.getByLabel("Your answer");
    await expect(mine).toBeVisible();
    await review(phone ? "answer" : null);
    if (w >= 1280) {
      await mine.fill("The rig stood idle for eight days");
      await button(root, "Send the answer").click();
      await expect(mine).toHaveCount(0);
      await expect(root).toContainText("The rig stood idle for eight days");
    }
    expect((await page.request.get("/api/v1/fin/ap/bills/" + sand.id)).status()).toBe(403);

    await as("lakshmi.v");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const q of ["", "q=bills", "q=grni", "id=" + rig.id, "id=new"]) {
        await page.goto("about:blank");
        await page.goto("/#/finance/payables" + (q && "?" + q));
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(root.locator(".accCard").first()).toBeVisible();
        if (!q)
          await expect(page.locator("h1")).toHaveText(
            say(language, "Supplier bills"),
          );
        await review(
          language === "te" && ["", "id=" + rig.id].includes(q)
            ? "telugu" + (q && "-bill")
            : null,
          !phone || !q,
        );
      }
    }
    await expect(dialog).toHaveCount(0);
    // A Site Engineer has neither the page nor its figures.
    await as("kiran.j");
    for (const path of ["match-desk", "bills", "grni"])
      expect((await page.request.get("/api/v1/fin/ap/" + path)).status()).toBe(
        403,
      );
  },
  480000,
);
