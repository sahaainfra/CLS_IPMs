import { expect, test } from "@playwright/test";
import {
  everySize,
  bigEnough,
  noOverflow,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let db, code, session;
test.use({ actionTimeout: 12000, screenshot: "only-on-failure" });
usePersonalServer(
  ({ db: database }) => {
    db = database;
    session = null;
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => {
    code = m.code;
  },
);
everySize(
  "Subcontract revision comparison and Finance approval",
  async (page, w) => {
    const root = "/#/ctr/work-orders/WOP-0002?project=NH44-B",
      view = page.locator(".woPage");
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
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-067/" + name + "-" + w + ".png",
        fullPage: w >= 768,
      });
    }
    const button = (name) =>
      view.getByRole("button", { name, exact: true }).first();
    if (session) await page.context().addCookies(session);
    else {
      await projectSession(page, "lakshmi.v", () => code);
      session = await page.context().cookies();
    }
    await page.goto(root);
    await button("Revisions").click();
    await expect(view.locator(".woRevisions")).toContainText("Lakshmi V");
    await review("revisions");
    await button("Compare · Rev 1").click();
    await expect(view.locator(".woCompareValues").nth(1)).toContainText(
      "280.000 m",
    );
    await expect(view.locator(".woCompareValues").nth(1)).toContainText(
      "160.000 m",
    );
    await expect(view).toContainText("₹8,64,000.00");
    await expect(view.locator(".protocol")).toContainText("Approve");
    if (w < 768)
      await expect(
        view
          .locator(".phoneAction")
          .getByRole("button", { name: "Approve", exact: true }),
      ).toBeInViewport();
    await review("compare");
    if (w === 360) return;
    const total = () =>
      db
        .prepare(
          "SELECT sum(CASE WHEN kind='COMMITTED' THEN amount_paise ELSE -amount_paise END) n FROM bud_cost_entries WHERE doc_no='WOP-0002' AND wbs_code='NH44-B.03.002'",
        )
        .get().n;
    const before = total();
    await view
      .locator(".protocol")
      .getByRole("button", { name: "Approve", exact: true })
      .last()
      .click();
    await expect.poll(total).toBe(before + 86400000);
    await page.goto(root);
    await button("Revisions").click();
    await expect(view.locator(".woRevisions")).toContainText(
      "In force · Rev 1",
    );
    await review("in-force");
    await page.goto("about:blank");
    await page.context().clearCookies();
    await projectSession(page, "anand.k", () => code);
    await page.goto(root);
    await button("Measurements").click();
    const measure = view.locator(".woMeasure");
    await measure.locator("select").selectOption({ index: 1 });
    await measure.getByRole("spinbutton").fill("31");
    await measure.getByRole("button", { name: "Check", exact: true }).click();
    await expect(measure).toContainText("Within limit");
    await button("Revisions").click();
    await button("Amend").click();
    await expect(view.locator(".woAmend")).toBeVisible();
    await review("amend");
    const sheet = view.locator(".woAmend");
    await sheet
      .getByLabel("Reason", { exact: true })
      .fill("Less rock confirmed during execution");
    await sheet.getByLabel("Quantity", { exact: true }).nth(1).fill("260");
    await button("Save draft").click();
    await expect(view.locator(".woCompareValues").nth(1)).toContainText(
      "260.000 m",
    );
  },
  200000,
);

test("Refused measurement opens an amendment with the cumulative quantity", async ({
  page,
}) => {
  await projectSession(page, "pavan.r", () => code);
  await page.goto("/#/ctr/work-orders/WOP-0001?project=LVR-A");
  await page
    .locator(".woPage")
    .getByRole("button", { name: "Measurements", exact: true })
    .click();
  const measure = page.locator(".woMeasure");
  await measure.getByRole("spinbutton").fill("600");
  const response = page.waitForResponse((r) =>
    r.url().endsWith("/measurement-check"),
  );
  await measure.getByRole("button", { name: "Check", exact: true }).click();
  expect((await response).status()).toBe(422);
  await expect(measure).toContainText(
    "1604.500 + 600.000 MT would pass 2140.000 MT",
  );
  await noOverflow(page);
  await bigEnough(page);
  await noCutText(page);
  const w = page.viewportSize().width;
  await page.screenshot({
    path: "audit-reports/fresh-ui/ERP-067/measurement-" + w + ".png",
    fullPage: w >= 768,
  });
  await measure.getByRole("button", { name: "Amend", exact: true }).click();
  await expect(
    page.locator(".woAmend").getByLabel("Quantity", { exact: true }).first(),
  ).toHaveValue("2204.5");
});

everySize(
  "A blacklisted firm gets no amendment, and the page says why",
  async (page, w) => {
    const change = (state) =>
      db
        .prepare(
          "UPDATE ctr_subcontractors SET state=? WHERE id=(SELECT subcontractor_id FROM ctr_work_orders WHERE reference='WOP-0001')",
        )
        .run(state);
    await projectSession(page, "pavan.r", () => code);
    const list = page.locator(".woRevisions");
    const open = async () => {
      await page.goto("about:blank");
      await page.goto("/#/ctr/work-orders/WOP-0001?project=LVR-A");
      await page
        .locator(".woPage")
        .getByRole("button", { name: "Revisions", exact: true })
        .click();
      await expect(list).toContainText("In force");
    };
    const amend = list.getByRole("button", { name: "Amend", exact: true });
    await open();
    await expect(amend).toBeVisible();
    change("BLACKLISTED");
    try {
      await open();
      await expect(list).toContainText(
        "No amendment · Registration: Blacklisted",
      );
      await expect(amend).toHaveCount(0);
      await noOverflow(page);
      await bigEnough(page);
      await noCutText(page);
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-072A/no-amendment-" + w + ".png",
        fullPage: true,
      });
    } finally {
      change("APPROVED");
    }
  },
  90000,
);
