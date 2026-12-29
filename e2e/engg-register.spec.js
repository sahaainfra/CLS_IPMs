import { expect, test } from "@playwright/test";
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
test.use({ timezoneId: "Asia/Kolkata", screenshot: "only-on-failure" });
usePersonalServer(
  undefined,
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize("Drawing register", async (page, w) => {
  const root = page.locator(".enggPage"),
    dialog = page.getByRole("dialog"),
    phone = w < 700,
    wide = w >= 1080,
    button = (name, place = root) => place.getByRole("button", { name, exact: true }),
    chip = (name) =>
      root.locator(".regChips").getByRole("button", { name: new RegExp("^" + name + " ") }),
    row = (number) => root.locator(".regRow").filter({ hasText: number }),
    revision = (name, place = root) => place.locator(`[data-revision="${name}"]`);
  await page.clock.setFixedTime(clock);
  async function review(name, full = true) {
    for (const large of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      const still = await page.addStyleTag({
        content: ".enggPage>.phoneAction{position:static!important}",
      });
      await noCutText(page);
      await still.evaluate((e) => e.remove());
      await designD(page);
    }
    await page.evaluate(() => scrollTo(0, 0));
    if (name)
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-083/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style:
            "nav[aria-label=Main],.enggPage>.phoneAction{position:static!important}",
        }),
      });
  }
  // More actions of the heading stand behind one button.
  async function action(name) {
    if (await button(name).first().isVisible()) return button(name).first().click();
    await page.locator(".pageHeader").getByRole("button", { name: "More", exact: true }).click();
    await button(name, dialog).click();
  }
  const post = (path, data) =>
    page.request.post("/api/v1/" + path, {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data,
    });
  async function register(project = "LVR-A") {
    await page.goto("/#/engg/drawings?project=" + project);
    await expect(page.locator("h1")).toHaveText("Drawing register");
    await expect(root.locator(".regRow").first()).toBeVisible();
  }
  async function drawing(id, project = "LVR-A", more = "") {
    await page.goto("/#/engg/drawing?id=" + id + "&project=" + project + more);
    await expect(root.locator("[data-card=now], .protocol").first()).toBeVisible();
  }

  // ---------- the register and its five words ----------
  await projectSession(page, "arvind.s", () => code);
  await register();
  await expect(root.locator(".regRow")).toHaveCount(6);
  for (const [name, n] of [
    ["All", 6],
    ["In use", 5],
    ["Waiting", 1],
    ["With client", 1],
    ["Not usable", 1],
    ["Superseded", 3],
  ])
    await expect(chip(name)).toContainText(String(n));
  await expect(row("LVR-STR-TB-112")).toContainText("Rev C · IFC");
  await expect(row("LVR-STR-TB-112")).toContainText("In use");
  await expect(row("LVR-STR-TB-305")).toContainText("Rev B · IFC");
  await expect(row("LVR-STR-TB-305")).toContainText("Rev C: Waiting for approval · Arvind S");
  await expect(row("LVR-ARC-TB-401")).toContainText("With client");
  if (phone) {
    // Five whole rows on the first screen of a small phone.
    const box = await root.locator(".regRow").nth(3).boundingBox();
    expect(box.y + box.height).toBeLessThan(page.viewportSize().height);
  }
  await row("LVR-STR-TB-112").click();
  if (wide) {
    const panel = root.locator(".regPanel");
    await expect(panel.locator("h2").first()).toHaveText("LVR-STR-TB-112");
    await expect(revision("B", panel).locator(".enggBand")).toContainText(
      "SUPERSEDED, DO NOT USE · replaced by Rev C on 2 Dec 2026",
    );
    await expect(panel.getByRole("link", { name: "Open Rev C" })).toBeVisible();
    await review("register");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button("Excel").click(),
    ]);
    expect(file.suggestedFilename()).toBe("engg-drawing-register-2026-12-18.xlsx");
    await button("Open drawing", panel).click();
  }
  await expect(page.locator("h1")).toHaveText("LVR-STR-TB-112");
  await page.goBack();
  if (!wide) await review("register");
  await chip("Superseded").click();
  await expect(root.locator(".regRow")).toHaveCount(3);
  await chip("All").click();
  await root.getByRole("searchbox").fill("lobby");
  await expect(root.locator(".regRow")).toHaveCount(1);
  await root.getByRole("searchbox").fill("no such drawing");
  await expect(root).toContainText("No drawings here");

  // ---------- one drawing ----------
  await drawing("LVR-STR-TB-112");
  await expect(root.locator("[data-card=now]")).toContainText("In use since 2 Dec 2026");
  await expect(revision("C")).toContainText("In use");
  await expect(revision("B").locator(".enggBand")).toContainText(
    "SUPERSEDED, DO NOT USE · replaced by Rev C on 2 Dec 2026",
  );
  await expect(revision("C").locator(".enggBand")).toHaveCount(0);
  await expect(root.locator("[data-card=copies]")).toContainText("2 of 2");
  await review("drawing");
  const open = async (name) =>
    page.request.get(await revision(name).getByRole("link").getAttribute("href"));
  const now = await open("C"),
    old = await open("B");
  expect(now.headers()["content-type"]).toContain("application/pdf");
  expect(now.headers()["content-disposition"]).toMatch(/^inline/);
  expect((await old.body()).equals(await now.body())).toBe(false);
  await action("Compare");
  await expect(dialog.locator("thead")).toContainText("Rev BRev C");
  await expect(dialog).toContainText("14 Oct 2026");
  await review("compare", false);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await button("Details").click();
  await expect(root.locator("[data-card=facts]")).toContainText("Sai Structural Consultants");
  await expect(root.locator("[data-card=releases]")).toContainText("Ramesh P");
  await review("details");
  await button("Where used").click();
  await expect(root.locator("[data-card=used]")).toContainText(
    "No open record names this drawing.",
  );
  await review("");
  // The link of the old revision says that a newer one is in use.
  const { data: d } = await (
    await page.request.get("/api/v1/engg/drawings/LVR-STR-TB-112")
  ).json();
  await drawing(d.revisions[1].id);
  await expect(root.locator(".enggNotice")).toContainText(
    "This link is for Rev B. Rev C is in use now.",
  );
  await expect(revision("B")).toHaveAttribute("data-asked", "true");
  await review("old-link");
  // The approval of the revision that waits.
  await drawing("LVR-STR-TB-305", "LVR-A", "&tab=Approvals");
  if (w !== 360) {
    await expect(root.locator(".protocol")).toContainText("Arvind S");
    await review("approval");
  }
  await drawing("NH44-STR-PS-04", "NH44-B");
  await expect(root.locator("[data-card=copies]")).toContainText("Site Engineer");
  await expect(root.locator("[data-element]")).toHaveCount(6);
  await review("drawing-copies");

  // ---------- the Document Controller ----------
  await projectSession(page, "swathi.k", () => code);
  if (w !== 360) {
    await register();
    await action("New drawing");
    await dialog.getByLabel("Drawing number").fill("LVR-STR-TB-700");
    await dialog.getByLabel("Title", { exact: true }).fill("Tower B water tank");
    await dialog.getByLabel("WBS codes, with a comma between them").fill("LVR-A.04.002");
    await review("new-drawing", false);
    await button("Save", dialog).click();
    await expect(page.locator("h1")).toHaveText("LVR-STR-TB-700");
    await expect(root).toContainText("No revision yet");
    await action("New revision");
    await dialog.getByLabel("Revision", { exact: true }).fill("A");
    await dialog.getByLabel("File of the drawing").setInputFiles({
      name: "tank.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await review("new-revision", false);
    await button("Save", dialog).click();
    await expect(dialog).toHaveCount(0);
    await expect(revision("A")).toContainText("Not usable");
    await expect(root.locator(".regPicture img")).toBeVisible();
    await action("Add elements");
    await dialog
      .getByLabel("One element on each line: code, name, WBS code")
      .fill("WT-1, Tank wall 1, LVR-A.04.002\nWT-2");
    await review("add-elements", false);
    await button("Save", dialog).click();
    await expect(dialog).toHaveCount(0);
    await button("Submit for approval").click();
    await expect(revision("A")).toContainText("Waiting for approval");
  }
  if (!phone) {
    await register();
    await button("Import").click();
    await expect(page.locator("h1")).toHaveText("Import drawings");
    await root.getByLabel("Excel or CSV file").setInputFiles({
      name: "register.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Drawing number,Title,Discipline,Revision,Status,Issued on,WBS codes\n" +
          'LVR-STR-TB-801,Tower B ramp,STR,0,IFC,02/11/2026,"LVR-A.04.002, LVR-A.03.004"\n' +
          "LVR-STR-TB-802,Tower B parapet,STR,0,IFC,02/11/2026,LVR-A.99.999\n",
      ),
    });
    await expect(root).toContainText("1 ready to import");
    await expect(root).toContainText("Check the WBS code");
    await review("import");
    await button("Import").click();
    await expect(page.locator("h1")).toHaveText("Drawing register");
    await expect(row("LVR-STR-TB-801")).toContainText("In use");
  }

  // ---------- the release of the Project Manager ----------
  const { data: core } = await (
      await page.request.get("/api/v1/engg/drawings/LVR-STR-TB-305")
    ).json(),
    next = core.revisions[0];
  async function approve(login) {
    await projectSession(page, login, () => code);
    const { data: p } = await (
      await page.request.get(
        "/api/v1/workflow/protocol?docType=ENGG_DRAWING_IFC&docId=" + next.id,
      )
    ).json();
    expect((await post("workflow/tasks/" + p.taskId + "/act", { action: "approve" })).ok()).toBeTruthy();
  }
  if (w !== 360) {
    await approve("arvind.s");
    await approve("ramesh.p");
    await projectSession(page, "kiran.j", () => code);
    await drawing("LVR-STR-TB-305");
    await expect(root.locator(".enggNotice")).toContainText(
      "A newer revision is approved and waiting for the PM's release",
    );
    await expect(root.locator("[data-revision]")).toHaveCount(1);
    await review("waits-for-release");
    await projectSession(page, "ramesh.p", () => code);
    await drawing("LVR-STR-TB-305");
    await expect(revision("C")).toContainText("Approved, waiting for release");
    await button("Release to site").click();
    await dialog.getByLabel("Only some WBS codes").check();
    await expect(dialog).toContainText("Other WBS codes, with a comma between them");
    await dialog.getByLabel("The whole project").check();
    await dialog.getByLabel("Note").fill("For the core walls from level 12");
    await expect(dialog).toContainText("Rev B is superseded at once");
    await review("release", false);
    await button("Release", dialog).click();
    await expect(dialog).toHaveCount(0);
    await expect(revision("C")).toContainText("In use");
    await expect(revision("B").locator(".enggBand")).toBeVisible();
  }

  // ---------- the drawings of the site ----------
  await projectSession(page, "raju.b", () => code);
  await page.goto("/#/engg/site?project=LVR-A");
  const site = root.locator("[data-drawing]");
  await expect(site.first()).toBeVisible();
  // The import of the wider screens brought one more.
  await expect(site).toHaveCount(phone ? 5 : 6);
  await expect(root).not.toContainText(/superseded/i);
  await expect(root).not.toContainText("LVR-ARC-TB-401");
  await review("site");
  expect((await page.request.get("/api/v1/engg/site-drawings?projectId=NH44-B")).status()).toBe(403);
  await projectSession(page, "mahender.g", () => code);
  await page.goto("/#/engg/site?project=NH44-B");
  await expect(site).toHaveCount(4);
  const shafts = root.locator('[data-drawing="NH44-STR-PS-04"]');
  await expect(root.locator('[data-drawing="NH44-STR-PC-08"]')).toContainText("only for NH44-B.03.002");
  await expect(shafts).toContainText("Late");
  await review("site-copy");
  // The small phone comes first and leaves everything as it was.
  if (w !== 360) {
    await button("Acknowledge", shafts).click();
    await expect(shafts).toContainText("Acknowledged");
    await expect(button("Acknowledge", shafts)).toHaveCount(0);
  }

  // ---------- the other languages ----------
  for (const language of ["te", "hi", "en"]) {
    const res = await page.request.put("/api/v1/iam/me/language", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { language },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto("about:blank");
    await page.goto("/#/engg/drawing?id=NH44-STR-PS-04&project=NH44-B");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(revision("1").locator(".enggBand")).toContainText(
      say(language, "SUPERSEDED, DO NOT USE"),
    );
    await review(language === "en" ? "" : "drawing-" + language);
    await page.goto("/#/engg/site?project=NH44-B");
    await expect(site).toHaveCount(4);
    await review(language === "en" ? "" : "site-" + language);
  }
}, 540000);
