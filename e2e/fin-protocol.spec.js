import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedProtocol } from "../seeds/demo/protocol.js";
import { everySize } from "./cls-page-helpers";
import { button, people, reviewer, seedMoney } from "./payments-fixture";
import { usePersonalServer } from "./personal-fixture";
// The approval protocol of Accounts: the chains with their limits as the server
// gives them, a new limit that waits for its approval, and the pairs of duties
// with the written acceptance of the Director.
const clock = Date.parse("2026-12-18T08:10:00Z");
let mail;
const who = people(() => mail);
usePersonalServer(
  (server) => {
    seedMoney(server);
    seedProtocol(server.db, server.config);
  },
  () => clock,
  (m) => {
    mail = m.code ?? mail;
  },
);
everySize(
  "Approval protocol of Accounts",
  async (page, w) => {
    const root = page.locator(".protoPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      review = reviewer(page, w, "ERP-189"),
      get = (path) => page.request.get("/api/v1/fin/protocol/" + path),
      read = async (path) => (await (await get(path)).json()).data,
      open = async (q = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/settings/protocol" + (q && "?" + q));
        await expect(root.locator(".accCard").first()).toBeVisible();
      },
      paper = (code) => root.locator('[data-document="' + code + '"]');
    await page.clock.setFixedTime(clock);

    // Each chain with its people and its limits, as the server says.
    await who.as(page, "lakshmi.v");
    await open();
    const seen = await read("definitions");
    await expect(root.locator("[data-document]")).toHaveCount(seen.documents.length);
    for (const d of seen.documents)
      for (const step of d.steps) {
        const at = paper(d.code).locator('[data-step="' + step.code + '"]');
        await expect(at).toContainText(step.names.join(", "));
        if (step.limit?.abovePaise)
          await expect(at).toContainText("above " + cash(step.limit.abovePaise));
      }
    const run = paper("FIN_PAYMENT");
    await expect(run.locator('[data-step="CFO"]')).toContainText("above ₹10,00,000.00");
    await expect(run.locator('[data-step="DIR"]')).toContainText("above ₹1,00,00,000.00");
    await expect(paper("FIN_VOUCHER").locator('[data-step="CFO"]')).toContainText("above ₹5,00,000.00");
    await expect(paper("FIN_AP_DIRECT").locator('[data-step="CFO"]')).toContainText("above ₹2,00,000.00");
    await expect(paper("FIN_VOUCHER")).toContainText("Version 1, from 18 Dec 2026");
    await expect(paper("FIN_IMPREST")).toContainText("Its page comes with a later step");
    await expect(root.locator('[data-report="finance"]')).toContainText("Chief Financial Officer");
    await review("chains");

    // A new limit is a change request. A phone reads.
    const limit = root.locator('[data-limit="FIN_VOUCHER:CFO"]');
    if (phone) await expect(button(root, "Propose a change")).toHaveCount(0);
    else {
      await button(limit, "Propose a change").click();
      await dialog.getByLabel("Amount (₹)").fill("300000");
      await dialog.getByLabel("From").fill("2027-06-01");
      await dialog.getByLabel("Reason").fill("Lower limit for the new year");
      await review("limit-form", false);
      await button(dialog, "Send for approval").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.getByRole("status")).toContainText("The change waits for the Accounts Manager and the CFO");
      await expect(limit).toContainText("₹3,00,000.00 from 1 Jun 2027 waits for approval");
      // Nothing changed yet.
      await expect(limit.locator(".postMoney")).toHaveText("₹5,00,000.00");
      await expect(button(limit, "Propose a change")).toHaveCount(0);
      await review("limit-waits");
    }

    // Two duties of one person, in words.
    await button(root, "Separate duties").click();
    const person = (pair) => root.locator('[data-conflict="' + pair + '"][data-person="CLS:lakshmi.v"]');
    await expect(person("PAYMENT")).toContainText("Conflict, accepted by the Director");
    await expect(person("PAYMENT")).toContainText("Accepted by Ravi S, 18 Dec 2026");
    await expect(root.locator('[data-role="ACCMGR"] [data-duty="CONFLICT"]')).toHaveCount(2);
    await expect(root.locator('[data-role="ACC"] [data-duty="CONFLICT"]')).toHaveCount(0);
    await expect(button(root, "Accept in writing")).toHaveCount(0);
    await review("duties");

    // The Director accepts the other one in writing.
    await who.as(page, "ravi.s");
    await open("q=duties");
    if (phone) await expect(button(root, "Accept in writing")).toHaveCount(0);
    else {
      await expect(person("PERIOD")).toContainText("Waits for the written acceptance of a Director");
      await button(person("PERIOD"), "Accept in writing").click();
      await dialog.getByLabel("Reason").fill("The CFO approves every closing of a period");
      await review("accept", false);
      await button(dialog, "Accept").click();
      await expect(dialog).toHaveCount(0);
      await expect(person("PERIOD")).toContainText("The CFO approves every closing of a period");
      const now = await read("sod");
      expect(now.people.find((x) => x.pair === "PERIOD").state).toBe("ACCEPTED");
      expect(now.open).toBe(0);
    }

    // The same pages in each language.
    await who.as(page, "suresh.b");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const q of ["", "q=duties"]) {
        await open(q);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(page.locator("h1")).toHaveText(say(language, "Approval protocol of Accounts"));
        await review(language === "te" ? (q ? "telugu-duties" : "telugu-chains") : null);
      }
    }
    // A Site Engineer has neither the page nor its answers.
    await who.as(page, "kiran.j");
    for (const path of ["definitions", "sod"]) expect((await get(path)).status()).toBe(403);
  },
  300000,
);
