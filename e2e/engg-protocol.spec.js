import { expect } from "@playwright/test";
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
let code, data;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-087/",
  paper = "LVR-STR-TB-305 Rev C";
async function review(page, w, name) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    scrollTo(0, 0);
  });
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    const still = await page.addStyleTag({
      content: ".phoneAction{position:static!important}",
    });
    await noCutText(page);
    await still.evaluate((e) => e.remove());
    await designD(page);
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame .bottom,.phoneAction{position:static!important}",
  });
}
everySize(
  "Drawings approvals: sent back with a remark, sent again, cycle 2",
  async (page, w) => {
    const root = page.locator(".enggPage"),
      phone = w < 768,
      split = w >= 1080,
      row = root.locator(`[data-paper="${paper}"]`),
      bar = phone ? page.locator(".phoneAction") : root,
      button = (name, place = root) => place.getByRole("button", { name, exact: true }),
      visit = async (path) => {
        await page.goto("about:blank");
        await page.goto("/#" + path);
      },
      revision = data
        .prepare(
          "SELECT r.id,r.state FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-305' AND r.revision='C'",
        )
        .get(),
      cycle = data.prepare("SELECT cycle FROM wf_instances WHERE doc_id=? AND doc_type='ENGG_DRAWING_IFC'").get(revision.id).cycle;
    await page.clock.setFixedTime(clock);
    await projectSession(page, "arvind.s", () => code);
    await visit("/engg/approvals?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Drawings approvals");
    await expect(row).toContainText("Waiting with Arvind S");
    await expect(row).toContainText("Document control check");
    if (cycle === 1) await expect(row).toContainText("Overdue");
    await review(page, w, "list");
    await row.click();
    const protocol = root.locator(".protocol");
    await expect(protocol).toContainText("Swathi K");
    await expect(protocol).toContainText("Checked");
    await expect(protocol).toContainText("Number, title, revision and file are there");
    await expect(protocol).toContainText("The option is switched off");
    if (!split) await expect(page.locator("h1")).toHaveText(paper);
    await review(page, w, "paper");
    // A send-back asks for a remark that says something.
    await button("Send back", bar).first().click();
    const ask = page.locator("dialog[open]");
    await ask.locator("textarea").fill("Too short");
    await expect(ask.locator("button.primary")).toBeDisabled();
    await ask.locator("textarea").fill("Show the lap of the core wall bars at grid C");
    await page.screenshot({ path: pictures + "send-back-" + w + ".png" });
    await ask.locator("button.primary").click();
    await expect(protocol).toContainText("Show the lap of the core wall bars at grid C");
    // The Document Controller has it and sends it again.
    await projectSession(page, "swathi.k", () => code);
    await visit("/engg/approvals?project=LVR-A");
    await expect(row).toContainText("Sent back");
    await expect(row).toContainText("Show the lap of the core wall bars at grid C");
    await row.click();
    await button("Send again", bar).first().click();
    await expect(protocol).toContainText("Cycle " + (cycle + 1));
    await visit("/engg/drawing?project=LVR-A&id=" + revision.id + "&tab=Approvals");
    await expect(page.locator("h1")).toHaveText("LVR-STR-TB-305");
    await expect(root.locator(".protocol")).toContainText("Cycle " + (cycle + 1));
    const history = root.locator('[data-card="history"]');
    await expect(history).toContainText("Revision recorded");
    await expect(history).toContainText("Sent back");
    await expect(history).toContainText("Show the lap of the core wall bars at grid C");
    await review(page, w, "drawing-approvals");
    // An issued revision is withdrawn only after two people agree.
    if (w === 390 || w === 1280) {
      const number = w === 390 ? "LVR-STR-TB-208" : "LVR-MEP-TB-610",
        id = data.prepare("SELECT id FROM engg_drawings WHERE drawing_no=?").get(number).id;
      await visit("/engg/drawing?project=LVR-A&id=" + id);
      await expect(page.locator("h1")).toHaveText(number);
      if (!(await button("Withdraw Rev B").isVisible()))
        await page.locator(".pageHeader").getByRole("button", { name: /^More/ }).click();
      await page.getByRole("button", { name: "Withdraw Rev B", exact: true }).click();
      const form = page.getByRole("dialog");
      await expect(form).toContainText("It stays in use until");
      await form.getByLabel("Reason").fill("The openings of floors 11 to 14 are wrong");
      await page.screenshot({ path: pictures + "withdraw-" + w + ".png" });
      await button("Withdraw", form).click();
      await expect(root.locator(".protocol").first()).toContainText("Arvind S");
      await expect(history).toContainText("Withdrawal asked for");
      await review(page, w, "withdrawal");
      await button("Drawing", root).click();
      await expect(root.locator('[data-card="now"]')).toContainText("In use");
    }
    // The Site Engineer sees nothing of a revision that is not released.
    await projectSession(page, "kiran.j", () => code);
    const answer = await page.request.get("/api/v1/engg/approvals?projectId=LVR-A");
    expect(JSON.stringify(await answer.json())).not.toContain("TB-305 Rev C");
    expect((await page.request.get("/api/v1/engg/approvals?projectId=NH44-B")).status()).toBe(403);
    if (w !== 360) return;
    // The words in Telugu and Hindi.
    await projectSession(page, "arvind.s", () => code);
    for (const l of ["te", "hi"]) {
      await visit("/engg/approvals?project=LVR-A");
      await page.evaluate(
        (language) =>
          fetch("/api/v1/iam/me/language", {
            method: "PUT",
            headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
            body: JSON.stringify({ language }),
          }),
        l,
      );
      await page.reload();
      await expect(row).toBeVisible();
      await review(page, w, "list-" + l);
      await row.click();
      await expect(protocol).toBeVisible();
      await review(page, w, "paper-" + l);
    }
    await page.evaluate(() =>
      fetch("/api/v1/iam/me/language", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ language: "en" }),
      }),
    );
  },
  300000,
);
