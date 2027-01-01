import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { reviewAlerts, seedAlerts } from "./alerts-fixture";
import { everySize } from "./cls-page-helpers";
import { button, people } from "./payments-fixture";
import { usePersonalServer } from "./personal-fixture";
// The card of a final approval in the group of the project and of a department, what
// a person without the right sees, and the approval of the paper behind the card.
const now = Date.parse("2026-12-18T13:30:00Z");
let mail;
const who = people(() => mail);
usePersonalServer(
  seedAlerts,
  () => now,
  (m) => {
    mail = m.code ?? mail;
  },
);
everySize(
  "Approval alerts in the group chats",
  async (page, w) => {
    const chat = page.locator(".conversation"),
      root = page.locator(".apPage"),
      dialog = page.getByRole("dialog"),
      review = reviewAlerts(page, w),
      card = (no) => chat.locator('.apCard[data-paper="' + no + '"]').first(),
      read = async (path) => (await (await page.request.get("/api/v1/" + path)).json()).data,
      open = async (path) => {
        await page.goto("about:blank");
        await page.goto("/#" + path);
      },
      group = async (title) => (await read("msg/conversations")).find((g) => (g.title ?? g.project) === title);
    await page.clock.setFixedTime(now);

    // The Project Manager reads the order in the group of Lakeview, with its amount.
    await who.as(page, "ramesh.p");
    await open("/collab/messages?project=LVR-A");
    await expect(card("PO-0412")).toContainText("Approved");
    const own = await group("LVR-A"),
      { messages } = await read("msg/conversations/" + own.id + "/messages"),
      order = messages.flatMap((m) => m.cards ?? []).find((c) => c.docNo === "PO-0412");
    await expect(card("PO-0412")).toContainText(cash(order.amountPaise));
    await expect(card("PO-0412").locator(".apLevels li")).toHaveCount(order.levels.length);
    // The payment is closed to him: its kind, and nothing else.
    const closed = chat.locator(".apCard[data-closed]").filter({ hasText: "Payment run" }).first();
    await expect(closed).toContainText("No access");
    await expect(closed).not.toContainText("₹");
    await expect(chat.locator(".deskDetail")).toContainText("Approval alerts: On");
    await card("PO-0412").scrollIntoViewIfNeeded();
    await review("chat-project", false);

    // The choice of the alerts hides the cards of this person only.
    const alerts = async () => {
      const direct = chat.getByRole("button", { name: "Approval alerts", exact: true });
      if (!(await direct.isVisible())) await button(chat, "More").click();
      await page.getByRole("button", { name: "Approval alerts", exact: true }).last().click();
    };
    await alerts();
    await dialog.getByLabel("Muted below an amount").check();
    await dialog.getByLabel("Amount in rupees").fill(String(order.amountPaise / 100 + 1));
    await review("alert-choice", false);
    await button(dialog, "Save").click();
    await expect(card("PO-0412")).toHaveCount(0);
    await alerts();
    await dialog.getByLabel("On", { exact: true }).check();
    await button(dialog, "Save").click();
    await expect(card("PO-0412")).toBeVisible();

    // Open leads to the approval of the order, and back.
    await button(card("PO-0412"), "Open").click();
    await expect(page).toHaveURL(/#\/approvals\/PROC_RELEASE\//);
    await expect(root.getByRole("heading", { level: 1 })).toHaveText("PO-0412");
    await expect(root.locator('[data-fact="Amount"]')).toContainText(cash(order.amountPaise));
    await expect(root.locator(".apTimeline li[data-act=approve]")).toHaveCount(order.levels.length);
    for (const label of ["Indent", "Comparison of quotes", "Budget line"])
      await expect(root.locator('[data-node="' + label + '"]').first()).toBeVisible();
    await expect(root.locator('[data-group="Stores"]')).toBeVisible();
    await expect(root.locator('[data-group="Stores"] button')).toHaveCount(0);
    await review("approval-order");
    await root.locator('[data-node="Comparison of quotes"] button').click();
    await expect(root.getByRole("heading", { level: 1 })).toContainText("CS-");
    await page.goBack();
    await expect(root.getByRole("heading", { level: 1 })).toHaveText("PO-0412");

    // The storekeeper is told of an order that the storekeeper may not open.
    await who.as(page, "naresh.p");
    const stores = await group("Stores"),
      address = (await read("msg/conversations/" + stores.id + "/messages")).messages;
    expect(JSON.stringify(address)).not.toContain("PO-0412");
    await open("/collab/messages?project=LVR-A&q=" + stores.id);
    await expect(chat.locator(".apCard[data-closed]").first()).toContainText("Purchase order");
    await expect(chat.locator(".composer")).toHaveCount(0);
    await review("chat-stores", false);
    await open("/approvals/PROC_RELEASE/" + order.docId + "?project=LVR-A");
    await expect(root).toBeVisible();
    await expect(root).not.toContainText("PO-0412");
    await expect(root.locator(".apChain")).toHaveCount(0);

    // Accounts sees the released run with its amount, its bills and its journal.
    await who.as(page, "naveen.k");
    const accounts = await group("Accounts");
    await open("/collab/messages?project=LVR-A&q=" + accounts.id);
    const run = card("PRP/26-27/0001");
    await expect(run).toContainText("Released");
    await expect(run).toContainText("₹48,000.00");
    await run.scrollIntoViewIfNeeded();
    await review("chat-accounts", false);
    await button(run, "Open").click();
    for (const label of ["Supplier bill", "Payment", "Journal"])
      await expect(root.locator('[data-node="' + label + '"]').first()).toBeVisible();
    await review("approval-payment");

    // Two days of a collected message: one message with the cards of the evening.
    await who.as(page, "ramesh.p");
    await open("/collab/messages?project=LVR-A");
    const digest = chat.locator('[data-kind="DIGEST"]').last();
    await expect(digest).toContainText("Approvals together");
    await digest.scrollIntoViewIfNeeded();
    await review("chat-digest", false);
  },
  300000,
);
