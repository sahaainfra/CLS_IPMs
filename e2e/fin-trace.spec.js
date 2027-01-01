import { expect, test } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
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
// The chain of an order and of a client bill, and the money line on the page of
// a receipt and of an order.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code, ids;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => {
    seedPostings(db, config);
    const id = (table, reference) =>
      db
        .prepare("SELECT id FROM " + table + " WHERE reference=?")
        .get(reference).id;
    ids = {
      order: id("proc_orders", "PO-0398"),
      receipt: id("inv_grns", "GRN-0002"),
      bill: id("bill_bills", "LVR-A/RA-17"),
      loss: id("shut_moves", "SHM-0009"),
    };
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Where this money went",
  async (page, w) => {
    const root = page.locator(".tracePage"),
      phone = w < 700,
      bar = page.locator(".docBar"),
      step = (name) => root.locator('[data-step="' + name + '"]');
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-160/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style: "nav[aria-label=Main]{position:static!important}",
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
      (await (await page.request.get("/api/v1/fin/" + path)).json()).data;
    const open = async (path, title) => {
      await page.goto("about:blank");
      await page.goto("/#" + path);
      await expect(page.locator("h1")).toContainText(title);
    };
    await as("lakshmi.v");
    // From the page of the receipt: posted, with its journal and what is open.
    await open("/inv/grn?id=" + ids.receipt, "GRN-0002");
    const line = await read("doc-bar/INV_GRN/" + ids.receipt);
    await expect(bar).toContainText("Posted");
    await expect(bar).toContainText(line.posted.journals[0].number);
    await expect(bar).toContainText(cash(line.open[0].openPaise));
    await review("receipt", !phone);
    await bar.getByRole("button").click();
    await expect(page.locator("h1")).toHaveText("Where this money went");
    await expect(root.locator(".traceWho")).toContainText(
      "GRN-0002 · Goods receipt · Sai Krishna Aggregates · Lakeview",
    );
    await expect(step("ORDER")).toContainText("PO-0398");
    // The order opens its page, and its line opens the whole chain.
    await step("ORDER").getByRole("button").click();
    await expect(page.locator("h1")).toContainText("PO-0398");
    await expect(bar).toContainText("Not in the books");
    await bar.getByRole("button").click();
    const po = await read("trace/PROC_ORDER/" + ids.order);
    await expect(root.locator(".traceWho")).toContainText("PO-0398");
    await expect(root.locator("[data-step]")).toHaveCount(po.steps.length);
    for (const s of po.steps) {
      for (const p of s.papers.slice(0, 3)) {
        await expect(step(s.step)).toContainText(p.no);
        await expect(step(s.step)).toContainText(cash(p.amountPaise));
      }
      if (s.openPaise)
        await expect(step(s.step)).toContainText("Open " + cash(s.openPaise));
    }
    await expect(step("BANK")).toContainText("Not yet");
    for (const o of po.open)
      await expect(root.locator('[data-open="' + o.step + '"]')).toContainText(
        cash(o.openPaise),
      );
    // Every figure of the journals is the figure of the books.
    for (const j of po.journals)
      for (const l of j.lines)
        await expect(
          root.locator('[data-journal="' + j.number + '"]', {
            hasText: l.account,
          }),
        ).toContainText(cash(l.debitPaise || l.creditPaise));
    await review("order");
    // The client bill waits for its money until the day it is due.
    await open(
      "/finance/trace/BILL_CLIENT_BILL/" + ids.bill,
      "Where this money went",
    );
    await expect(step("CERTIFICATE")).toContainText("₹4,08,60,000.00");
    await expect(root.locator('[data-open="COLLECTION"]')).toContainText(
      "Open ₹4,08,60,000.00 · due 29 Dec 2026",
    );
    await review("client-bill");
    // A paper that failed says why, in words and in red.
    await as("ravi.s");
    await open("/shut/moves?id=" + ids.loss, "SHM-0009");
    await expect(bar).toContainText("Not posted: failed · No rule");
    await review("failed", !phone);
    await bar.getByRole("button").click();
    await expect(root.locator(".traceState")).toContainText("No rule");
    await review(null);
    await as("lakshmi.v");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await open(
        "/finance/trace/PROC_ORDER/" + ids.order,
        say(language, "Where this money went"),
      );
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(step("RECEIPT")).toContainText("GRN-0002");
      await review(language === "te" ? "telugu" : null);
    }
  },
  420000,
);
// The refusals stand alone: a refused call is a line in the console, which the
// test above takes as a fault. The CFO may not open an order, and nothing of it
// is shown. A Project Manager has neither the chain nor the line.
test("the chain of a paper asks for the right to the paper", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.clock.setFixedTime(clock);
  await projectSession(page, "suresh.b", () => code);
  await page.goto("/#/finance/trace/PROC_ORDER/" + ids.order);
  const root = page.locator(".tracePage");
  await expect(page.locator("h1")).toContainText("Where this money went");
  await expect(root.getByRole("alert")).toHaveText("No permission");
  await expect(root).not.toContainText("PO-0398");
  await page.goto("about:blank");
  await page.context().clearCookies();
  await projectSession(page, "ramesh.p", () => code);
  await page.goto("/#/inv/grn?id=" + ids.receipt);
  await expect(page.locator("h1")).toContainText("GRN-0002");
  await expect(page.locator(".docBar")).toHaveCount(0);
  for (const path of [
    "trace/PROC_ORDER/" + ids.order,
    "doc-bar/INV_GRN/" + ids.receipt,
    "drill?account=5",
    "audit-trail",
  ])
    expect((await page.request.get("/api/v1/fin/" + path)).status()).toBe(403);
});
