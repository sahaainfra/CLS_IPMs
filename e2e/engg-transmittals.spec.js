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
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
usePersonalServer(
  undefined,
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Transmittals, copies and technical queries",
  async (page, w) => {
    const root = page.locator(".movePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 768,
      table = w >= 1080,
      button = (name, place = root) => place.getByRole("button", { name, exact: true }),
      row = (text) =>
        root
          .locator(table ? ".moveTable tbody tr" : ".dspList .workRow")
          .filter({ hasText: text }),
      tile = (key) => root.locator('[data-tile="' + key + '"]'),
      card = (name) => root.locator('[data-card="' + name + '"]');
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        const still = await page.addStyleTag({
          content: ".movePage>.phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-085/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: ".frame .bottom,.phoneAction{position:static!important}",
        }),
      });
    }
    const visit = async (path, title, project = "NH44-B") => {
      await page.goto("about:blank");
      await page.goto("/#" + path + (path.includes("?") ? "&" : "?") + "project=" + project);
      await expect(page.locator("h1")).toHaveText(title);
      await expect(root.locator(".enggCard").first()).toBeVisible();
    };
    // A step of a record that stands behind "More" on a small screen.
    const act = async (name) => {
      if (await button(name).first().isVisible()) return button(name).first().click();
      await root
        .getByRole("button", { name: "More", exact: true })
        .filter({ visible: true })
        .click();
      await button(name, dialog).click();
    };
    const close = async () => {
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    };
    // ---------- the Document Controller: what waits ----------
    await projectSession(page, "swathi.k", () => code);
    await visit("/engg/transmittals", "Transmittals and copies");
    if (w !== 390) {
      await expect(tile("WAITING")).toContainText("2");
      await expect(tile("LATE")).toContainText("1");
      await expect(row("TRN-0033").first()).toContainText("Waiting");
      await expect(row("TRN-0033").first()).toContainText("19 Dec 2026");
      await expect(row("TRN-0032").first()).toContainText(table ? "B Approved with comments" : "B With comments");
      await review("list");
      if (table) {
        await expect(row("TRN-0032")).toContainText("Add 2 bars at the starter lap");
        expect((await row("TRN-0033").boundingBox()).y).toBeLessThan(330);
      }
      await tile("LATE").click();
      await expect(row("")).toHaveCount(1);
      await expect(row("Mahender G")).toContainText("Late");
      await review("copies");
      await button("Drafts 0").click();
      await expect(root).toContainText("No transmittals here");
      await visit("/engg/transmittals", "Transmittals and copies");
      await row("TRN-0032").first().click();
      await expect(page.locator("h1")).toHaveText("TRN-0032");
      await expect(card("items")).toContainText("Add 2 bars at the starter lap");
      await expect(card("history")).toContainText("Answer B on NH44-STR-PS-04 Rev 2");
      await review("letter");
      // A new letter for the abutment, ready for the Design Coordinator.
      await visit("/engg/transmittals", "Transmittals and copies");
      await button("New transmittal").click();
      await expect(dialog.getByLabel("Name")).toHaveValue("Authority's Engineer");
      await dialog.getByLabel("Subject", { exact: true }).fill("Abutment Rev 0 for approval");
      await dialog.getByLabel(/NH44-STR-AB-01 Rev 0/).check();
      await expect(dialog).toContainText("Left empty: 7 days after it is sent");
      await review("new-letter", false);
      await dialog.getByLabel("Purpose").selectOption("CONSTRUCTION");
      await expect(button("Send on release", dialog)).toBeVisible();
      await dialog.getByLabel("Search name").fill("mahender");
      await dialog.getByLabel(/^Mahender G/).check();
      await dialog.getByLabel("Place of the copy of Mahender G").fill("Site office");
      await review("letter-on-release", false);
      await dialog.getByLabel("Purpose").selectOption("APPROVAL");
      await button("Save draft", dialog).click();
      await expect(page.locator("h1")).toHaveText(/^TRN-00\d\d$/);
      await expect(root).toContainText("Draft");
      await act("Withdraw");
      await dialog.getByLabel("Reason", { exact: true }).fill("The proof check comes first");
      await button("Withdraw", dialog).click();
      await expect(root).toContainText("Withdrawn: The proof check comes first");
    }
    if (w !== 360) {
      // The client answers the girder scheme.
      await visit("/engg/transmittals", "Transmittals and copies");
      await row("TRN-0033").first().click();
      await expect(page.locator("h1")).toHaveText("TRN-0033");
      await act("Record answer");
      await dialog.getByLabel("C · Revise and resubmit").check();
      await dialog.getByLabel("Comments", { exact: true }).fill("Show the anchor bolts");
      await review("answer", false);
      await button("Save", dialog).click();
      await expect(dialog).toHaveCount(0);
      await expect(card("items")).toContainText("C Revise and resubmit");
      await expect(card("items")).toContainText("Show the anchor bolts");
      await review("answered");
      const work = await (await page.request.get("/api/v1/ui/home?projectId=NH44-B")).json();
      expect(JSON.stringify(work)).toContain("NH44-STR-GR-11 Rev 0 · Sent back by the client");
    }
    // ---------- the holder of the late copy ----------
    await projectSession(page, "mahender.g", () => code);
    if (w !== 390) {
      const paths = await (await page.request.get("/api/v1/engg/transmittals?projectId=NH44-B&size=100")).json();
      // The girder scheme is not released: the site does not see its letter.
      expect(JSON.stringify(paths)).not.toContain("TRN-0033");
    }
    await visit("/engg/transmittals", "Transmittals and copies");
    await expect(tile("LATE")).toContainText("1");
    await tile("LATE").click();
    await row("NH44-STR-PS-04").click();
    await expect(page.locator("h1")).toHaveText("Controlled copy");
    await expect(root).toContainText("NH44-STR-PS-04 Rev 2");
    await expect(root).toContainText("Pier shafts P5 to P10 · replaces Rev 1");
    await expect(root.getByRole("link", { name: "Open drawing" })).toBeVisible();
    await expect(button("Acknowledge")).toBeVisible();
    await review("copy");
    if (w !== 360) {
      await root.locator("input[type=file]").setInputFiles("seeds/demo/service-after.png");
      await expect(root.locator(".threadFile")).toBeVisible();
      await button("Acknowledge").click();
      await expect(root).toContainText("Acknowledged");
      await expect(root).toContainText(phone ? "on the phone" : "on the web");
      await expect(root.locator(".threadLinks img")).toBeVisible();
      await expect(button("Acknowledge")).toHaveCount(0);
      await review("copy-acknowledged");
      await visit("/engg/transmittals", "Transmittals and copies");
      await expect(tile("LATE")).toContainText("0");
    }
    // ---------- a question from the site ----------
    await projectSession(page, "gopal.k", () => code);
    await visit("/engg/rfis", "Technical queries (TQ)");
    await expect(row("TQ-0015")).toContainText("With designer");
    await expect(row("TQ-0015")).toContainText("22 Dec 2026");
    await review("queries");
    await row("TQ-0015").click();
    await expect(page.locator("h1")).toHaveText("TQ-0015");
    await expect(root.locator('[data-drawing="NH44-STR-PC-08"]')).toBeVisible();
    // A comment that calls the Design Coordinator.
    await card("thread").getByLabel("Comment", { exact: true }).fill("Photo of the starters follows");
    await card("thread").getByLabel("Call a person").selectOption({ label: "Arvind S · Design Coordinator" });
    await expect(card("thread").getByLabel("Comment", { exact: true })).toHaveValue(/@Arvind S/);
    await button("Send", card("thread")).click();
    await expect(card("thread").locator("li")).toHaveCount(w === 390 ? 2 : 1);
    await expect(card("thread")).toContainText("Site Engineer");
    await review("query");
    await visit("/engg/rfis", "Technical queries (TQ)");
    await button("Raise query").click();
    await expect(page.locator("h1")).toHaveText("Raise a technical query");
    await root.getByLabel("Question", { exact: true }).fill("Is the lap of the P8 starter bars 50d?");
    await root.getByLabel("Proposed solution").fill("Use 50d as for pier P7");
    await root.getByLabel("Place", { exact: true }).fill("Pier P8");
    await root.getByLabel("Priority").selectOption("HIGH");
    await button("Yes").click();
    await button("Pick drawings").click();
    await dialog.getByRole("button", { name: "Pick NH44-STR-PS-04 Rev 2" }).click();
    await dialog.getByRole("button", { name: /^Use drawings/ }).click();
    await expect(root.locator('[data-drawing="NH44-STR-PS-04"]')).toBeVisible();
    await review("raise");
    await root.getByLabel("WBS code").selectOption("NH44-B.04.001");
    await expect(root.getByLabel("Activity").locator("option")).not.toHaveCount(1);
    await root.getByLabel("Activity").selectOption("NH44-B.04.001-P8");
    await button("Send query").click();
    await expect(page.locator("h1")).toHaveText(/^TQ-00\d\d$/);
    await expect(root).toContainText("With Design Coordinator");
    await expect(root.locator('[data-drawing="NH44-STR-PS-04"]')).toBeVisible();
    await expect(card("history")).toContainText("Question raised");
    // ---------- the look-ahead of the planner ----------
    await projectSession(page, "prasad.n", () => code);
    await page.goto("about:blank");
    await page.goto("/#/plan/lookahead?project=NH44-B");
    const held = page.locator(".planQueries");
    await expect(held).toContainText("Pier P9");
    await expect(held).toContainText("TQ-0015 · With designer · Deccan Bridge Designs");
    for (const large of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
    }
    await held.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "audit-reports/fresh-ui/ERP-085/look-ahead-" + w + ".png" });
    // ---------- each language ----------
    await projectSession(page, "arvind.s", () => code);
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await page.goto("about:blank");
      await page.goto("/#/engg/rfis?project=NH44-B");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Technical queries (TQ)"));
      await expect(row("TQ-0015")).toHaveCount(1);
      if (language !== "en") {
        await review("queries-" + language);
        await row("TQ-0015").click();
        await expect(card("thread").locator("li").first()).toBeVisible();
        await review("query-" + language);
        await page.goto("about:blank");
        await page.goto("/#/engg/transmittals?project=NH44-B");
        await expect(row("TRN-0032").first()).toBeVisible();
        await review("list-" + language);
      }
    }
    // The Design Coordinator was called, and has read it.
    await row("TQ-0015").click();
    await expect(card("thread")).toContainText("You were called to this record");
    await button("I have read it").click();
    await expect(card("thread")).not.toContainText("You were called to this record");
  },
  300000,
);
