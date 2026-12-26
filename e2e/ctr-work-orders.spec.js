import { expect, test } from "@playwright/test";
import sharp from "sharp";
import {
  everySize,
  bigEnough,
  noOverflow,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let database, code;
const sessions = new Map();
test.use({ actionTimeout: 10000, screenshot: "only-on-failure" });
usePersonalServer(
  ({ db }) => {
    database = db;
    sessions.clear();
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => {
    code = m.code;
  },
);
everySize(
  "Subcontract work orders",
  async (page, w) => {
    const view = page.locator(".woPage"),
      button = (label) =>
        view.getByRole("button", { name: label, exact: true }).first();
    async function as(user) {
      await page.goto("about:blank");
      await page.context().clearCookies();
      if (sessions.has(user))
        await page.context().addCookies(sessions.get(user));
      else {
        await projectSession(page, user, () => code);
        sessions.set(user, await page.context().cookies());
      }
    }
    const root = "/#/ctr/work-orders";
    const url = (name, p = "NH44-B") => root + "/" + name + "?project=" + p;
    async function review(name) {
      for (const comfortable of [true, false]) {
        await page
          .locator(".frame")
          .evaluate(
            (e, b) => e.classList.toggle("comfortable", b),
            comfortable,
          );
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
      }
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-066/" + name + "-" + w + ".png",
          fullPage: w >= 768,
        });
    }
    await as("pavan.r");
    await page.goto(root + "?project=LVR-A");
    await expect(view).toContainText("WOP-0001");
    await review("orders");
    await view.getByRole("button", { name: /Drafts/ }).click();
    await view.locator(".woRow").filter({ hasText: "WO-0006" }).click();
    await expect(view).toContainText("Not in the approved budget");
    await expect(button("Start a revision")).toBeVisible();
    await expect(button("Submit for approval")).toBeDisabled();
    await review("blocked");
    await button("Mapping").click();
    await expect(view).toContainText("Not in client BOQ");
    await review("");
    if (w >= 768) {
      await page.goto(url("new", "LVR-A"));
      await expect(view).toContainText("Client BOQ");
      await review("new");
      await page.goto(url("WO-0006", "LVR-A"));
      await button("Edit draft").click();
      await expect(button("Save draft")).toBeVisible();
      await button("Save draft").click();
      await expect(button("Start a revision")).toBeVisible();
    }
    await as("mahesh.r");
    await page.goto(url("WO-0005"));
    await expect(view).toContainText("₹82,80,000.00");
    await expect(view.locator(".protocol")).toContainText("Approve");
    await review("approval");
    if (w === 360) return;
    const sum = () =>
      database
        .prepare(
          "SELECT coalesce(sum(amount_paise),0) n FROM bud_cost_entries WHERE wbs_code='NH44-B.05.003' AND kind='COMMITTED'",
        )
        .get().n;
    const before = sum();
    await view
      .locator(".protocol")
      .getByRole("button", { name: "Approve", exact: true })
      .last()
      .click();
    await expect.poll(sum).toBe(before + 828000000);
    await as("anand.k");
    await page.goto(url("WO-0005"));
    await button("Issue").click();
    await expect(view).toContainText("Record acceptance");
    const photo = await sharp({
      create: { width: 640, height: 480, channels: 3, background: "#f0eee9" },
    })
      .png()
      .toBuffer();
    await view
      .getByLabel("Signed copy photo")
      .setInputFiles({
        name: "signed.png",
        mimeType: "image/png",
        buffer: photo,
      });
    await expect(
      view.locator(".woFlow [data-step=APPROVED]").last(),
    ).toContainText("Accepted");
    await expect(view).not.toContainText("Record acceptance");
    await review("accepted");
    expect(sum()).toBe(before + 828000000);
  },
  200000,
);
