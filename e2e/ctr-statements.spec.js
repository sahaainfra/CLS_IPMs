import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { say } from "../src/shared/words/say.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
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
let now = Date.parse("2026-12-18T12:30:00Z"),
  code,
  letter,
  answerCode;
const reason = "Two days of the crane were ours";
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
  acceptDownloads: true,
});
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
  },
  () => now,
  (m) => {
    if (m.kind === "balance-confirmation") letter = m.link;
    else if (m.kind === "balance-confirmation-code") answerCode = m.code;
    else code = m.code ?? code;
  },
);
everySize(
  "Statements of a subcontractor and the confirmation of the balance",
  async (page, w) => {
    const root = page.locator(".notePage"),
      tab = (name) =>
        root.getByRole("button", { name, exact: true }).first().click(),
      press = (name) =>
        (w < 768 ? page.locator(".phoneAction") : root)
          .getByRole("button", { name, exact: true })
          .click(),
      open = async (who, path) => {
        now += 300000;
        await page.clock.setFixedTime(now);
        await projectSession(page, who, () => code);
        await page.goto("/#" + path);
        await page.reload();
      };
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
        path: "audit-reports/fresh-ui/ERP-078/" + name + "-" + w + ".png",
        fullPage: true,
        style:
          "nav[aria-label=Main]{position:static!important}.stmPage{max-height:none!important}",
      });
    }
    const choose = async (name, kind = "account") => {
      await expect(root.locator('[data-kind="' + kind + '"]')).toBeVisible();
      const firm = root.locator('select[name="firm"]'),
        head = root
          .locator(".noteCard")
          .first()
          .locator("button[aria-expanded]");
      if ((await head.getAttribute("aria-expanded")) === "false")
        await head.click();
      await firm.selectOption({ label: name });
    };
    // The statement as the Quantity Surveyor sees it: read, print, no sending.
    await open("mounika.s", "/ctr/statements?project=NH44-B");
    await expect(page.locator("h1")).toHaveText("Subcontractor statements");
    await choose("Krishna Piling");
    const account = root.locator('[data-kind="account"]');
    await expect(account).toContainText(
      "Before the ERP: certified ₹1,09,41,700.00",
    );
    await expect(account).toContainText("Not posted yet");
    await expect(account).toContainText("SDN-0001");
    await expect(account).toContainText("Taken on SRA-0002");
    await expect(account).toContainText(
      w < 768 ? "Credit ₹13,92,636.00" : "Gross ₹11,80,200.00",
    );
    await expect(account).toContainText("₹11,44,200.00");
    await expect(root).toContainText("₹6,06,095.00");
    await expect(root).toContainText("₹2,43,210.00");
    await expect(
      page.getByRole("button", { name: /^Send (balance )?confirmation$/ }),
    ).toHaveCount(0);
    await review("account");
    await tab("Work order and budget");
    await expect(root.locator('[data-kind="workorder"]')).toBeVisible();
    await expect(root).toContainText("Close to budget");
    await expect(root).toContainText("95.17 %");
    await expect(root).toContainText("₹7,82,000.00");
    await review("work-order");
    for (const [name, kind, words] of [
      ["Retention", "retention", "Before the ERP"],
      ["Advances", "advance", "Taken back from bills"],
      ["Recoveries", "recoveries", "SDN-0001"],
      ["TDS", "tds", "₹23,604.00"],
      ["GST", "gst", "₹11,80,200.00"],
      ["Material", "material", null],
    ]) {
      await tab(name);
      const table = root.locator('[data-kind="' + kind + '"]');
      await expect(table).toBeVisible();
      if (words) await expect(table).toContainText(words);
      await review(kind);
    }
    // Another project tells nothing.
    const denied = await page.request.get(
      "/api/v1/ctr/statements/account?projectId=LVR-A",
    );
    expect(denied.status()).toBe(403);
    // Bill-wise of both projects, in Excel and PDF.
    await open("lakshmi.v", "/ctr/statements?project=all");
    await tab("Bill-wise");
    await choose("All subcontractors", "billwise");
    const bills = root.locator('[data-kind="billwise"]');
    await expect(bills).toContainText("SRA-0001");
    await expect(bills).toContainText("SRA-0002");
    await expect(bills).toContainText("₹14,17,564.49");
    await review("bill-wise");
    const excel = page.waitForEvent("download");
    await root.getByRole("button", { name: "Excel", exact: true }).click();
    const book = await excel;
    expect(book.suggestedFilename()).toMatch(/^statement-billwise-.*\.xlsx$/);
    expect(
      readFileSync(await book.path())
        .subarray(0, 2)
        .toString(),
    ).toBe("PK");
    await press("PDF");
    const sheet = page.getByRole("dialog");
    await expect(
      sheet.locator(".paperPreview, svg, img").first(),
    ).toBeVisible();
    const paper = page.waitForEvent("download");
    await sheet.getByRole("button", { name: /Download/ }).click();
    expect(
      readFileSync(await (await paper).path())
        .subarray(0, 4)
        .toString(),
    ).toBe("%PDF");
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-078/print-" + w + ".png",
    });
    await sheet.getByRole("button", { name: "Close" }).first().click();
    // Finance makes the letter from the account, and sends it.
    await page.goto("/#/ctr/statements?project=NH44-B");
    await page.reload();
    await choose("Krishna Piling");
    await expect(account).toContainText("₹11,44,200.00");
    await press(w < 768 ? "Send confirmation" : "Send balance confirmation");
    await expect(page.locator("h1")).toHaveText("Balance confirmation");
    await expect(root).toContainText("SBC-");
    await expect(root).toContainText("Not sent yet");
    letter = "";
    await press("Send to the subcontractor");
    await expect(root).toContainText("Sent, no answer yet");
    expect(letter).toMatch(/\/#statement\?[a-f0-9]{64}$/);
    await review("letter-sent");
    const record = page.url();
    // The subcontractor opens the link without a login.
    const guest = await page
        .context()
        .browser()
        .newContext({
          baseURL: new URL(record).origin,
          viewport: page.viewportSize(),
          timezoneId: "Asia/Kolkata",
        }),
      phone = await guest.newPage();
    await phone.clock.setFixedTime(now);
    await phone.goto("/" + letter.slice(letter.indexOf("#")));
    const answer = phone.locator(".answerPage");
    await expect(answer).toContainText("₹11,44,200.00");
    await expect(answer).toContainText(say("te", "Balance confirmation"));
    // Why we hold a payment stays with us.
    await expect(answer).not.toContainText(/bank change/i);
    const shot = async (name) => {
      await noOverflow(phone);
      await bigEnough(phone);
      await noCutText(phone);
      await phone.screenshot({
        path: "audit-reports/fresh-ui/ERP-078/" + name + "-" + w + ".png",
        fullPage: true,
      });
    };
    await shot("answer-te");
    await answer.getByRole("button", { name: "English" }).click();
    await answer.getByRole("button", { name: "Not agreed" }).click();
    await answer.getByLabel("Your figure").fill("1180200");
    await answer.getByLabel("What is different").fill(reason);
    await answer.getByRole("button", { name: "Get the code" }).click();
    const box = answer.getByLabel(/^Code sent to/);
    await expect(box).toBeVisible();
    await box.fill(answerCode === "000000" ? "000001" : "000000");
    await answer.getByRole("button", { name: "Send the answer" }).click();
    await expect(answer.getByRole("alert")).toHaveText("Check the code");
    await box.fill(answerCode);
    await shot("answer");
    await answer.getByRole("button", { name: "Send the answer" }).click();
    await expect(answer).toContainText("Thank you. We have your answer.");
    await shot("answered");
    await guest.close();
    // The difference is ours to explain.
    await page.goto(record);
    await page.reload();
    await expect(root).toContainText("Not agreed");
    await expect(root).toContainText("₹11,80,200.00");
    await expect(root).toContainText("₹36,000.00");
    await expect(root).toContainText(reason);
    await expect(root.locator(".subTrail")).not.toContainText("did not load");
    await expect(root.locator(".subTrail")).toContainText("Lakshmi V");
    await review("letter-not-agreed");
    await root.getByRole("button", { name: "Close the note" }).click();
    await page
      .getByRole("dialog")
      .getByLabel("What you found")
      .fill("The debit note SDN-0001 explains the difference");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close the note" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(root).toContainText("SDN-0001 explains the difference");
    await page.goto("/#/ctr/balance-confirmations?project=NH44-B");
    await expect(page.locator("h1")).toHaveText("Balance confirmations");
    await expect(root).toContainText("31 Dec 2026");
    await expect(root.locator(".noteTable tbody tr").first()).toContainText(
      "Krishna Piling",
    );
    await review("letters");
    await inTelugu(page);
    await page.goto("/#/ctr/statements?project=NH44-B");
    await page.reload();
    await expect(page.locator("h1")).toHaveText(
      say("te", "Subcontractor statements"),
    );
    await expect(root.locator('[data-kind="account"]')).toBeVisible();
    await review("account-te");
    // The next width starts in English again.
    await page.unroute("**/api/v1/auth/me");
  },
  420000,
);
