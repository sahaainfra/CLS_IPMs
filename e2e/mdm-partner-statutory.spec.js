import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
import { people } from "./payments-fixture";
const clock = Date.parse("2026-12-18T12:30:00Z"),
  waiting = "PCR-0009";
let code,
  // A person signs in again some minutes later.
  now = clock;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  () => {},
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
// A change of a bank account asks each approver for the one-time code.
const authenticators = people(() => code),
  kept = new Map(),
  time = { now: () => now, pass: (ms) => (now += ms) };
// The two phone sizes work on one server: each has its own partner.
const partners = {
  360: ["SKA", "DEMOS0360A"],
  390: ["SRW", "DEMOS0390A"],
  768: ["SKA", "DEMOS0768A"],
  1280: ["SRW", "DEMOS1280A"],
};
everySize(
  "Partner tax details, bank accounts and their approval",
  async (page, w) => {
    const root = page.locator(".notePage"),
      dialog = page.getByRole("dialog"),
      [partner, pan] = partners[w],
      account = "00000412" + String(w).padStart(4, "0"),
      last4 = account.slice(-4),
      open = async (who, path) => {
        now += 300000;
        // Who has an authenticator would be asked for it at the next sign-in.
        if (kept.has(who)) {
          await page.goto("about:blank");
          await page.context().clearCookies();
          await page.context().addCookies(kept.get(who));
        } else await projectSession(page, who, () => code);
        await page.goto("/#" + path);
        await page.reload();
      },
      record = (key, tab = "", project = "LVR-A") =>
        "/admin/partners/statutory?project=" +
        project +
        "&id=" +
        key +
        (tab && "&tab=" + tab),
      press = (name) => root.getByRole("button", { name, exact: true });
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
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
        path: "audit-reports/fresh-ui/ERP-380/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    // The purchase desk reads the register.
    await open("sunil.t", "/admin/partners/statutory?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Partner tax and bank");
    await expect(root).toContainText("Sri Balaji Tiles");
    await expect(root.locator(".workRow").first()).toBeVisible();
    await review("list");
    if (w > 700)
      for (const [name, ext] of [
        ["Excel", "xlsx"],
        ["PDF", "pdf"],
      ]) {
        const pending = page.waitForEvent("download", { timeout: 60000 });
        await press(name).click();
        const file = await pending;
        expect(file.suggestedFilename()).toMatch(
          new RegExp("^partner-statutory-.*\\." + ext + "$"),
        );
        expect(await file.failure()).toBeNull();
      }
    await root.getByRole("button", { name: /^Expiring/ }).click();
    await expect(root.locator(".workRow")).toHaveCount(1);
    await expect(root.locator(".workRow")).toContainText("Expiring");
    // A certificate that ends in twenty days.
    await root.locator(".workRow").click();
    await expect(page.locator("h1")).toHaveText("Tax details");
    await expect(root).toContainText("DEMO-LDC-014");
    await expect(root).toContainText("Ends in 20 days");
    await expect(root).toContainText("₹20,00,000.00");
    await expect(root).toContainText("Confirm with tax adviser");
    await review("tax");
    // The tax details of a partner that has none yet.
    await page.goto("/#" + record(partner));
    await expect(root).toContainText("Missing");
    await press("Change").click();
    await dialog.getByLabel("PAN", { exact: false }).first().fill(pan);
    if (!(await dialog.getByLabel("GSTIN", { exact: false }).count()))
      await dialog.getByRole("button", { name: "Add a GSTIN" }).click();
    await dialog
      .getByLabel("GSTIN", { exact: false })
      .first()
      .fill("36DEMOX0001A1Z1");
    await dialog.getByLabel("Reason of the change").fill("Papers of the firm");
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      "The PAN inside the GSTIN is not the PAN of the partner",
    );
    await dialog
      .getByLabel("GSTIN", { exact: false })
      .first()
      .fill("36" + pan + "1Z1");
    await review("tax-form", false);
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await expect(page.locator("h1")).toHaveText("Partner changes");
    await expect(root.locator(".partnerCompare")).toContainText(pan);
    await expect(root.locator(".protocol")).toContainText("Accounts Manager");
    const change = page.url().match(/id=([\w-]+)/)[1];
    // The maker does not approve it.
    await expect(
      root.locator(".protocol").getByRole("button", { name: "Approve" }),
    ).toHaveCount(0);
    await open(
      "lakshmi.v",
      "/admin/partners/changes?project=LVR-A&id=" + change,
    );
    await root
      .locator(".protocol")
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect(root.locator(".noteWho")).toContainText("Approved");
    // The bank account, typed twice, with the cheque.
    await open("sunil.t", record(partner, "bank"));
    await expect(page.locator("h1")).toHaveText("Bank details");
    await press("New account").click();
    await dialog.getByLabel("Account holder").fill("Demo Firm " + w);
    await dialog.getByLabel("Type of account").selectOption("CURRENT");
    await dialog.getByLabel("Account number", { exact: true }).fill(account);
    await dialog.getByLabel("Account number again").fill(account);
    await dialog.getByLabel("IFSC").fill("HDFC0DEMO01");
    await expect(dialog).toContainText("Bank and branch from the IFSC master");
    await dialog
      .locator("input[type=file]")
      .last()
      .setInputFiles({
        name: "cheque.jpg",
        mimeType: "image/jpeg",
        buffer: await sitePhoto(),
      });
    await expect(dialog.locator(".partnerPick")).toContainText(/\.(jpg|webp)/);
    await dialog.getByLabel("Reason of the change").fill("First account");
    await review("bank-form", false);
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await expect(root.locator(".noteBand")).toContainText("Ending " + last4);
    const second = page.url().match(/id=([\w-]+)/)[1],
      hidden = async (path) => {
        const res = await page.request.get("/api/v1/mdm/" + path);
        expect(await res.text()).not.toContain(account);
        return res;
      };
    await expect(page.locator("body")).not.toContainText(account);
    expect((await hidden("partner-changes/" + second)).status()).toBe(200);
    expect(
      (await hidden("partner-changes/" + second + "/number")).status(),
    ).toBe(403);
    // Accounts compares the name and approves, then the Finance Head.
    const answer = async (who) => {
      const given = await authenticators.code(page, who, time);
      kept.set(who, await page.context().cookies());
      await root
        .locator(".protocol")
        .getByRole("button", { name: "Approve", exact: true })
        .click();
      await dialog.getByLabel("Authenticator code").fill(given);
      await dialog.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(dialog).toHaveCount(0);
    };
    await open(
      "lakshmi.v",
      "/admin/partners/changes?project=LVR-A&id=" + second,
    );
    await root.getByLabel("Name that the bank has").fill("demo firm " + w);
    await root.getByRole("button", { name: "Compare the names" }).click();
    await expect(root).toContainText("Name matches");
    await answer("lakshmi.v");
    await expect(root.locator(".protocol")).toContainText("Finance Head");
    await open(
      "suresh.b",
      "/admin/partners/changes?project=LVR-A&id=" + second,
    );
    await answer("suresh.b");
    await expect(root.locator(".noteWho")).toContainText("Approved");
    await page.goto("/#" + record(partner, "bank"));
    await expect(root).toContainText(
      "New bank account, no payment before the cooling days end",
    );
    await expect(root).toContainText("25 Dec 2026");
    await press("Show the full number").click();
    await expect(root.locator(".partnerNumber strong")).toHaveText(
      account.replace(/(\d{4})(?=\d)/g, "$1 "),
    );
    await press("Hide the number").click();
    await expect(root.locator(".partnerNumber strong")).toHaveCount(0);
    await review("bank-new");
    // The bank change of the demo: old and new beside each other.
    await open("lakshmi.v", record("PILING", "bank", "NH44-B"));
    await expect(root.locator(".noteBand")).toContainText("Ending 0045");
    await review("bank");
    await press("Compare").click();
    await expect(root.locator(".noteBand")).toContainText(waiting);
    await expect(root.locator(".partnerCompare")).toContainText("0045");
    await expect(root.locator(".partnerCompare")).toContainText("0472");
    await review("change");
    await page.goto("/#" + record("PILING", "changes", "NH44-B"));
    await expect(root.locator(".workRow")).toContainText(waiting);
    await review("partner-changes");
    await page.goto("/#/admin/partners/changes?project=NH44-B");
    await expect(root.locator(".workRow").first()).toBeVisible();
    await review("changes");
    // The options of the company.
    await page.goto("/#/admin/partners/settings?project=LVR-A");
    const days = root.locator('[data-option="fin.pay.cooling_days"]');
    await expect(days).toContainText("7 days");
    await days.getByRole("button", { name: "Change" }).click();
    await dialog.getByLabel("Days").fill("10");
    await dialog.getByLabel("Reason").fill("Longer wait for new accounts");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(days).toContainText("10 days");
    await review("options");
    await days.getByRole("button", { name: "Change" }).click();
    await dialog.getByLabel("Days").fill("7");
    await dialog.getByLabel("Reason").fill("Back to seven days");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(days).toContainText("7 days");
    // The first page of the partner leads to the others.
    await page.goto("/#" + record("PILING", "", "NH44-B"));
    await root.getByRole("button", { name: "Details", exact: true }).click();
    await expect(page.locator(".mdmBook article")).toContainText("Statutory");
    await noOverflow(page);
    await bigEnough(page);
    // The same pages in Telugu.
    await inTelugu(page);
    await page.goto("/#" + record("PILING", "", "NH44-B"));
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Tax details"));
    await review("tax-te");
    await page.goto("/#" + record("PILING", "bank", "NH44-B"));
    await expect(page.locator("h1")).toHaveText(say("te", "Bank details"));
    await review("bank-te");
    await page.goto("/#/admin/partners/statutory?project=LVR-A");
    await expect(page.locator("h1")).toHaveText(
      say("te", "Partner tax and bank"),
    );
    await expect(root.locator(".workRow").first()).toBeVisible();
    await review("list-te");
    // The next width starts in English again.
    await page.unroute("**/api/v1/auth/me");
  },
  420000,
);
