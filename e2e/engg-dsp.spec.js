import { expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T06:30:00Z"),
  path = "/#/engg/design-submittals";
let code;
usePersonalServer(
  undefined,
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Design submittals",
  async (page, w) => {
    const root = page.locator(".dspPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 768,
      table = w >= 1080,
      row = (reference) =>
        root
          .locator(table ? ".dspTable tbody tr" : ".dspList .workRow")
          .filter({ hasText: reference }),
      tile = (stage) => root.locator('.dspPipe [data-stage="' + stage + '"]'),
      tab = (name) => root.getByRole("button", { name }),
      step = (cycle, stage) =>
        root
          .locator(".deskSection")
          .filter({ hasText: "Cycle " + cycle })
          .locator('li[data-stage="' + stage + '"]');
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        const still = await page.addStyleTag({
          content: ".dspPage>.phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-086/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style:
            "nav[aria-label=Main],.phoneAction{position:static!important}",
        }),
      });
    }
    const list = async (project = "NH44-B") => {
      await page.goto("about:blank");
      await page.goto(path + "?project=" + project);
      await expect(page.locator("h1")).toHaveText("Design submittals");
      await expect(row("DSP-0011")).toHaveCount(1);
    };
    const open = async (reference) => {
      await list();
      await row(reference).click();
      await expect(page.locator("h1")).toHaveText(reference);
    };
    const close = async () => {
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    };
    // The Document Controller: the pipeline and what is pending with whom.
    await projectSession(page, "swathi.k", () => code);
    await list();
    // The phone of 390 px comes after the one of 360 px, on the same records.
    if (w !== 390) {
      for (const [stage, count] of [
        ["FROM_DESIGNER", 1],
        ["PROOF_CHECK", 1],
        ["WITH_CLIENT", 1],
        ["IFC", 2],
      ])
        await expect(tile(stage)).toContainText(String(count));
      await expect(root.locator(".dspPipe button")).toHaveCount(phone ? 4 : 7);
      await expect(root.locator(".dspPipe")).toContainText("With client 2.5");
      await expect(row("DSP-0016")).toContainText("Authority's Engineer");
      await expect(row("DSP-0016")).toContainText("13 of 14 days");
      await expect(row("DSP-0016")).toContainText("On time");
      await expect(row("DSP-0017")).toContainText("1 of 7 days");
      await expect(row("DSP-0018")).toContainText("Held by TQ-0015");
      await expect(row("DSP-0011")).toContainText("Released by Venkat S");
      await review("list");
      if (table) {
        await expect(row("DSP-0016")).toContainText("Due on 19 Dec 2026");
        // Twelve rows of a list start high enough on a small desktop.
        expect((await row("DSP-0016").boundingBox()).y).toBeLessThan(330);
      }
      await tab("With proof consultant 1").click();
      await expect(row("DSP-")).toHaveCount(1);
      await expect(row("DSP-0017")).toHaveCount(1);
      await tab("Late 0").click();
      await expect(root).toContainText("No design submittals here");
      await tile("IFC").click();
      await expect(row("DSP-")).toHaveCount(2);
      await tile("IFC").click();
      await expect(row("DSP-")).toHaveCount(5);
    }
    // Two cycles of the abutment, each step with its letter and its comments.
    await open("DSP-0017");
    await expect(step(1, "PROOF_CHECK")).toContainText("C · Revise and resubmit");
    await expect(step(1, "PROOF_CHECK")).toContainText("TRN-0035");
    await expect(step(1, "FROM_DESIGNER")).toContainText("10 Dec 2026 · Deccan Bridge Designs");
    await expect(step(2, "FROM_DESIGNER")).toContainText("17 Dec 2026 · Deccan Bridge Designs");
    await expect(step(2, "PROOF_CHECK")).toContainText("Godavari Proof Consultants");
    await expect(step(2, "PROOF_CHECK")).toContainText("1 of 7 days");
    await expect(root.locator(".dspPlan")).toContainText("20 Dec 2026");
    await review("record");
    await step(1, "PROOF_CHECK").getByRole("button", { name: "4 of 4 comments answered" }).click();
    await expect(dialog.locator("li")).toHaveCount(4);
    await expect(dialog).toContainText("Corrected and sent again");
    await review("comments", false);
    await close();
    // The proof consultant answers with a stamped drawing.
    await root.getByRole("button", { name: "Record next stage" }).click();
    await expect(dialog).toContainText("TRN-0037 · Godavari Proof Consultants");
    await expect(dialog.getByLabel("Stamped drawing")).toHaveAttribute("required", "");
    await review("answer", false);
    await dialog.getByLabel("C · Revise and resubmit").check();
    await dialog.getByRole("button", { name: "Add a comment" }).click();
    await expect(dialog.getByLabel("Comment 1")).toBeVisible();
    await expect(dialog.getByLabel("Letter of the answer")).toBeVisible();
    await close();
    // The planned drawing is held by a query, and has no file yet.
    await open("DSP-0018");
    await expect(root).toContainText("The drawing has not come yet");
    await expect(root).toContainText("Held by TQ-0015");
    await review("planned");
    // A new one: every drawing of the demo that came has its submittal, but the
    // pile cap P7 went out before the option was on.
    await list();
    await root.getByRole("button", { name: "New submittal" }).click();
    await expect(dialog.getByLabel("Drawing")).toContainText("NH44-STR-PC-07 Rev 1");
    await expect(dialog.locator('[name="proofId"]')).not.toHaveValue("");
    await review("new", false);
    await close();
    if (w !== 360) {
      // The Authority's Engineer approves the girder scheme.
      await open("DSP-0016");
      await root.getByRole("button", { name: "Record next stage" }).click();
      await expect(dialog).toContainText("TRN-0033 · Authority's Engineer");
      await dialog.getByLabel("A · Approved", { exact: true }).check();
      await dialog.getByLabel("Answered by").fill("Er. K Murthy");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(step(1, "WITH_CLIENT")).toContainText("A · Approved");
      await expect(step(1, "CLIENT_APPROVED")).toContainText("18 Dec 2026");
      await expect(root).toContainText("Send the revision for construction");
      await expect(root.getByRole("button", { name: "Record next stage" })).toHaveCount(0);
      await review("approved");
      await list();
      await expect(tile("CLIENT_APPROVED")).toContainText("1");
      await expect(root.locator(".dspPipe")).toContainText("With client 6");
      // The proof consultant sends the abutment back with the stamp, and the
      // covering letter to the client waits for the Design Coordinator.
      await open("DSP-0017");
      await root.getByRole("button", { name: "Record next stage" }).click();
      await dialog.getByLabel("Stamped drawing").setInputFiles({
        name: "abutment-stamped.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
      });
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(step(2, "PROOF_CHECK")).toContainText("abutment-stamped.pdf");
      await expect(step(2, "VETTED")).toContainText("18 Dec 2026");
      await root.getByRole("button", { name: "Record next stage" }).click();
      await expect(dialog.getByLabel("Subject")).toHaveValue("NH44-STR-AB-01 Rev 0 for approval");
      await expect(dialog.getByLabel("Letter to")).toHaveValue("Authority's Engineer");
      await expect(dialog.getByLabel("Answer needed by")).toHaveValue("2027-01-01");
      await review("letter", false);
      await dialog.getByRole("button", { name: "Send for approval" }).click();
      await expect(dialog).toContainText("TRN-0038");
      await expect(dialog).toContainText("waits for the Design Coordinator");
      await review("letter-waits", false);
      await close();
    }
    // The Project Manager reads in each language and records nothing.
    await projectSession(page, "venkat.s", () => code);
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await page.goto("about:blank");
      await page.goto(path + "?project=NH44-B");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Design submittals"));
      await expect(row("DSP-0017")).toHaveCount(1);
      if (language !== "en") await review("list-" + language);
      await row("DSP-0017").click();
      await expect(root.locator(".dspSteps")).toHaveCount(2);
      if (language !== "en") await review("record-" + language);
    }
    await expect(root.getByRole("button", { name: "Record next stage" })).toHaveCount(0);
    // Lakeview does not follow design submittals: no menu entry and no answer.
    const paths = async (project) =>
      (await (await page.request.get("/api/v1/ui/navigation?projectId=" + project)).json()).data.paths;
    expect(await paths("NH44-B")).toContain("/engg/design-submittals");
    await projectSession(page, "ramesh.p", () => code);
    expect(await paths("LVR-A")).not.toContain("/engg/design-submittals");
    const off = await page.request.get("/api/v1/engg/design-submittals?projectId=LVR-A");
    expect(off.status()).toBe(404);
    expect((await off.json()).error.message).toContain("not enabled");
  },
  300000,
);
