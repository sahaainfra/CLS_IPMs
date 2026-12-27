import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer();
test.use({ actionTimeout: 15000 });
const root = ".finMaster";
everySize(
  "Cost heads and codes",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const m = page.locator(root);
    const open = async (path) => {
      await page.goto("/#/finance/" + path);
      await expect(m.locator("h1")).toBeVisible();
    };
    // Full navigations fetch cost usage again. Check the signed-in response
    // before asserting the rendered figures in either language.
    const loadUsage = async (navigate) => {
      const usage = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === "GET" &&
          url.pathname === "/api/v1/fin/cost-codes" &&
          url.searchParams.get("withUsage") === "true"
        );
      });
      await navigate();
      const response = await usage;
      expect(response.status()).toBe(200);
      const { defaults } = (await response.json()).data;
      expect(defaults.projects.find((p) => p.project === "LVR-A")).toMatchObject({
        lines: 28,
        onDefaults: 24,
        withoutClass: 2,
      });
      await expect(m.locator("h1")).toBeVisible();
    };
    await loadUsage(() => page.goto("/#/finance/cost-codes"));
    await expect(m.locator(".treeTop")).toHaveCount(6);
    await expect(m).toContainText("5 · Site overheads · Site overhead");
    await expect(m).toContainText("5.4 · Security · No code yet");
    await expect(m).toContainText("Default codes");
    await expect(m.locator("section").last()).toContainText(
      "24 / 28 lines on default codes",
    );
    await expect(m.locator("section").last()).toContainText(
      "16 / 18 lines on default codes",
    );
    await expect(m.locator("section").last()).toContainText("11 after BUD-0012");
    await review(page, w, "costcodes-list", root);
    // A code in a budget says where it is used and cannot be blocked.
    await open("cost-codes?id=LAB-SKL");
    await expect(m).toContainText("Used by budgets in force");
    await expect(m).toContainText("Direct cost");
    await expect(m).toContainText(/Used by \d+ budget lines? on/);
    await expect(
      page.getByRole("button", { name: "Block cost code" }).first(),
    ).toBeDisabled();
    await review(page, w, "costcodes-record", root);
    // Similar codes show while the name is typed.
    await open("cost-codes?q=new");
    await m.locator("[name=code]").fill("SUB-F" + w);
    await m.locator("[name=name]").fill("Formwork subcontract " + w);
    await expect(m.locator(".finSimilar")).toContainText("SUB-CIV");
    await m.locator("[name=head]").selectOption("4.1");
    await m.locator("[name=account]").selectOption("560001");
    await m.locator("[name=reason]").fill("Formwork to be seen apart");
    await review(page, w, "costcodes-propose", root);
    await m.getByRole("button", { name: "Send for approval" }).click();
    await expect(m.locator("h1").first()).toContainText("SUB-F" + w);
    await expect(m).toContainText("Waiting for approval");
    await open("cost-codes?q=head");
    await expect(m.locator("[name=costClass]")).toBeVisible();
    await inTelugu(page);
    await open("cost-codes");
    await loadUsage(() => page.reload());
    await expect(m).toContainText(say("te", "Overhead heads"));
    await review(page, w, "costcodes-telugu", root);
    await page.unroute("**/api/v1/auth/me");
  },
  420000,
);
