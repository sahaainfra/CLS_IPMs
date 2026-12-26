import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { makeReduction } from "../src/server/modules/inv/reductions.js";
import { identity } from "../src/server/platform/authz/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { withMdm } from "../src/server/modules/mdm/service.js";
const now = "2026-12-18T06:00Z",
  root = ".storesPage",
  codes = [],
  code = () => codes.at(-1);
let deps;
usePersonalServer(
  ({ db, config, clock }) => {
    deps = withMdm(withBudget(withInv({ db, config, clock })));
  },
  () => Date.parse(now),
  (m) => codes.push(m.code),
);
const shoot = (page, w) => (name) =>
  page.screenshot({
    path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame{position:relative}.frame .bottom{position:absolute}",
  });
// The month-end run on a test date. The sizes of one project share a server, so
// the second one finds the papers of the first.
everySize(
  "Stock ageing, the monthly run and its approvals",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      sheet = page.locator("dialog[open]"),
      row = (name) => p.locator(".treeRow").filter({ hasText: name }),
      first = w !== 390,
      open = async (who, path, sent) => {
        await projectSession(page, who, sent);
        await page.goto("/#" + path);
        await page.reload();
      };
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await open("mahesh.r", "/inv/ageing");
    await expect(p.locator("h1")).toHaveText("Stock ageing");
    await expect(p.locator(".storesAges li")).toHaveCount(4);
    await expect(p.locator(".storesAges")).toContainText("₹49,200.00");
    await expect(row("Shuttering plywood 12 mm")).toContainText("Slow-moving");
    await expect(row("GI pipe 50 mm")).toContainText("Non-moving");
    await expect(p.locator(".storesRules")).toContainText(
      "Slow-moving: 90 days, 1 % a month · Non-moving: 365 days, 2 % a month · Not below 10 %",
    );
    if (first && w >= 1024) {
      for (const [name, words] of [
        [
          "Shuttering plywood 12 mm",
          ["140.000 no.", "120 days", "₹2,59,000.00", "₹0.00", "₹2,590.00"],
        ],
        [
          "GI pipe 50 mm",
          [
            "120.000 m",
            "564 days",
            "₹49,200.00",
            "₹9,840.00",
            "₹39,360.00",
            "₹984.00",
          ],
        ],
      ])
        for (const x of words) await expect(row(name)).toContainText(x);
    }
    await review(page, w, "", root);
    await shot("ageing");
    await row("GI pipe 50 mm").getByRole("button").click();
    await expect(sheet).toContainText("2 Jun 2025");
    await expect(sheet).toContainText("₹49,200.00");
    if (first) await expect(sheet).toContainText("₹984.00 (2 %)");
    await review(page, w, "", root);
    await shot("ageing-item");
    await open("naresh.p", "/inv/ageing?project=LVR-A");
    await row("Shuttering plywood 12 mm").getByRole("button").click();
    for (const name of ["Return to vendor", "Sell as scrap", "Write off"])
      await expect(sheet.getByRole("button", { name })).toBeVisible();
    await sheet.getByRole("button", { name: "Find a site" }).click();
    await expect(sheet).toContainText("Free 140.000 no.");
    await expect(sheet).toContainText("NH44-B");
    await review(page, w, "", root);
    await shot("ageing-site");
    if (first)
      for (const project of ["LVR-A", "NH44-B"])
        makeReduction(deps, "CLS", project);
    await open("ramesh.p", "/inv/value-reductions?project=LVR-A");
    await expect(row("VRD-")).toHaveCount(1);
    await review(page, w, "", root);
    await shot("reductions");
    await row("VRD-").getByRole("button").click();
    await expect(p.locator(".storesLines")).toContainText("₹2,56,410.00");
    await expect(p).toContainText(
      "Slow-moving: 1 % a month on cost, not below 10 %",
    );
    const paper = page.url().split("#")[1];
    if (first) {
      await expect(p.locator(".storesBand")).toContainText(
        "Waiting with Ramesh P",
      );
      await review(page, w, "", root);
      await shot("reduction");
      await p.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(p.locator(".storesBand")).toContainText(
        "Waiting with Lakshmi V",
      );
      await open("lakshmi.v", paper, code);
      await p.getByRole("button", { name: "Approve", exact: true }).click();
    }
    await expect(p.locator(".storesBand")).toContainText(
      "Posted on 18 Dec 2026",
    );
    await expect(p.locator(".storesBand")).toContainText(
      "Waiting for Finance posting rules",
    );
    await review(page, w, "", root);
    await shot("reduction-posted");
    // The other project's paper is approved by its own people.
    if (first) {
      const paper44 = deps.db
        .prepare(
          "SELECT id FROM inv_value_reductions WHERE project_id='NH44-B'",
        )
        .get().id;
      for (const who of ["CLS:venkat.s", "CLS:lakshmi.v"]) {
        const flow = workflow(deps),
          actor = identity(
            deps.db,
            deps.db.prepare("SELECT * FROM iam_users WHERE id=?").get(who),
          ),
          { taskId } = flow.protocol(actor, {
            docType: "INV_VALUE_REDUCTION",
            docId: paper44,
          });
        flow.transition(
          actor,
          taskId,
          "act",
          { action: "approve" },
          "e2e-" + who,
        );
      }
    }
    // The stock stays at cost, only its value now is less.
    await open("mahesh.r", "/inv/ageing");
    await row("Shuttering plywood 12 mm").getByRole("button").click();
    for (const x of ["₹2,59,000.00", "₹2,590.00", "₹2,56,410.00"])
      await expect(sheet).toContainText(x);
    await page.keyboard.press("Escape");
    await row("GI pipe 50 mm").getByRole("button").click();
    for (const x of ["₹49,200.00", "₹10,824.00", "₹38,376.00"])
      await expect(sheet).toContainText(x);
    await inTelugu(page);
    await page.goto("/#/inv/ageing");
    await page.reload();
    await expect(p.locator("h1")).toHaveText(say("te", "Stock ageing"));
    await review(page, w, "", root);
    await shot("ageing-te");
  },
  150000,
);
everySize(
  "Finance asks for another rule, others only read it",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      sheet = page.locator("dialog[open]");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "ramesh.p");
    await page.goto("/#/inv/ageing?project=LVR-A");
    await page.reload();
    await expect(p.locator(".storesRules")).toContainText("Defaults offered");
    await expect(
      p.locator(".storesRules").getByRole("button", { name: "Change" }),
    ).toHaveCount(0);
    // One code by mail for each server.
    if (w === 390) return;
    await projectSession(page, "lakshmi.v", code);
    await page.goto("/#/inv/ageing");
    await page.reload();
    await p
      .locator(".storesRules")
      .getByRole("button", { name: "Change" })
      .click();
    await sheet.getByLabel("Item category").selectOption({ label: "Steel" });
    await sheet.getByLabel("Lowest value").fill("100");
    await sheet.getByLabel("Reason").fill("It keeps its scrap value");
    await review(page, w, "", root);
    await shot("ageing-rule");
    await sheet.getByRole("button", { name: "Send for approval" }).click();
    await expect(p.locator(".storesRules")).toContainText(
      "Waiting for approval",
    );
    await expect(p.locator(".storesRules li")).toHaveCount(1);
  },
  90000,
);
