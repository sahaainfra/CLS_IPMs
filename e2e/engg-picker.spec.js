import { test, expect } from "@playwright/test";
import { approveRevision } from "../tests/helpers/issueDrawing.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { withEngg } from "../src/server/modules/engg/index.js";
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
let code, server;
test.use({
  actionTimeout: 20000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  (d) => {
    seedDashboard(d);
    server = d;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize("Drawing picker, file and use log", async (page, w) => {
  const root = page.locator(".jmsPage"),
    dialog = page.getByRole("dialog").last();
  // The phone project runs two widths on one server: Rev D came in the first run.
  const old = w === 390 ? "D" : "C",
    next = w === 390 ? "E" : "D",
    slab = "LVR-STR-TB-112 Rev " + old;
  await page.clock.setFixedTime(clock);
  async function review(name, full = true) {
    for (const large of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      const still = await page.addStyleTag({
        content: ".jmsPage .phoneAction{position:static!important}",
      });
      await noCutText(page);
      await still.evaluate((e) => e.remove());
      await designD(page);
    }
    if (full) await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-084/" + name + "-" + w + ".png",
      ...(full && {
        fullPage: true,
        style:
          "nav[aria-label=Main],.jmsPage .phoneAction{position:static!important}",
      }),
    });
  }
  // ---------- a measurement line is the first form with the picker ----------
  await projectSession(page, "kiran.j", () => code);
  await page.goto("/#/ctr/measurements/new?project=LVR-A");
  await root
    .getByRole("combobox", { name: "Work order", exact: true })
    .selectOption({ label: "WOP-0001 · Bhavani Constructions" });
  const line = root.locator(".jmsCard").filter({ hasText: "Placing, vibrating" }),
    chips = line.locator(".drawChips > li");
  await expect(line.locator(".drawField")).toHaveCount(0);
  await line.getByRole("button", { name: "+ Add row" }).click();
  // Without an activity both drawings of the WBS code are there.
  await expect(chips).toHaveCount(2);
  await expect(chips.first()).toContainText(slab);
  await expect(chips.first()).toContainText("From WBS LVR-A.03.004");
  await expect(chips.nth(1)).toContainText("LVR-STR-TB-208 Rev B");
  // The slab of level 12: its own drawing, not the columns.
  await line
    .getByRole("combobox", { name: "Activity" })
    .selectOption({ label: "Slab 12 casting · Tower B" });
  await root.getByLabel("Location", { exact: true }).fill("Slab 12");
  await expect(chips).toHaveCount(1);
  await review("form");
  // ---------- the sheet ----------
  await line.getByRole("button", { name: "Pick drawings" }).click();
  const rows = dialog.locator(".drawRows > li"),
    row = (number) => dialog.locator('.drawRows > li[data-drawing="' + number + '"]');
  await expect(rows.first()).toContainText(slab);
  await expect(rows.nth(1)).toContainText("LVR-STR-TB-208 Rev B");
  await expect(dialog).toContainText("Drawings of WBS LVR-A.03.004");
  await expect(dialog).toContainText("Other drawings of the project");
  // Not issued for construction, or not approved: never offered.
  await expect(row("LVR-ARC-TB-401")).toHaveCount(0);
  await expect(row("LVR-STR-TB-305")).toContainText(/Rev [B]/);
  await expect(row("LVR-STR-TB-112").getByRole("button").last()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await review("pick", false);
  await dialog.getByRole("searchbox").fill("columns");
  await expect(rows).toHaveCount(1);
  await row("LVR-STR-TB-208").getByRole("button", { name: /^Pick/ }).click();
  await review("search", false);
  // ---------- the file ----------
  await row("LVR-STR-TB-208").getByRole("button", { name: /^Open/ }).click();
  const viewer = page.locator("dialog[open]").last();
  await expect(viewer.locator("h2")).toHaveText("LVR-STR-TB-208 Rev B");
  await expect(viewer).toContainText("Tower B columns C1 to C24, levels 12 to 15");
  await expect(viewer).toContainText("In use");
  const link = viewer.getByRole("link", { name: "Open the file" }),
    file = await page.request.get(await link.getAttribute("href"));
  expect(file.headers()["content-type"]).toBe("application/pdf");
  expect(file.headers()["content-disposition"]).toContain("inline");
  await review("file", false);
  await viewer.getByRole("button", { name: "Close" }).click();
  await dialog.getByRole("button", { name: "Use drawings: 2" }).click();
  await expect(chips).toHaveCount(2);
  // ---------- off with a reason, and back ----------
  await chips
    .filter({ hasText: "LVR-STR-TB-112" })
    .getByRole("button", { name: /^Remove/ })
    .click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(dialog.getByLabel("Reason")).toBeFocused();
  await dialog.getByLabel("Reason").fill("Only the column heads are measured");
  await review("reason", false);
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(chips).toHaveCount(1);
  await expect(line).toContainText("Removed: Only the column heads are measured");
  await line.getByRole("button", { name: "Pick drawings" }).click();
  await row("LVR-STR-TB-112").getByRole("button", { name: /^Pick/ }).click();
  await dialog.getByRole("button", { name: "Use drawings: 2" }).click();
  await expect(chips).toHaveCount(2);
  await expect(line).not.toContainText("Removed:");
  // The columns were picked by hand: they go without a reason.
  await chips
    .filter({ hasText: "LVR-STR-TB-208" })
    .getByRole("button", { name: /^Remove/ })
    .click();
  await expect(chips).toHaveCount(1);
  // ---------- without signal ----------
  await page.context().setOffline(true);
  await line.getByRole("button", { name: "Pick drawings" }).click();
  await expect(dialog).toContainText("Without signal: the drawings that you opened on this phone");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("LVR-STR-TB-208 Rev B");
  await expect(rows.first()).toContainText("Checked 18 Dec 2026, 12:00 pm");
  await rows.first().getByRole("button", { name: /^Open/ }).click();
  await expect(viewer).toContainText("Kept on this phone. Checked 18 Dec 2026, 12:00 pm");
  await review("offline", false);
  await viewer.getByRole("button", { name: "Close" }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  // Meanwhile a newer revision is said to be in force. The chip says so before
  // the person uses the old one.
  await page.route("**/drawing-refs/state?*", async (route) => {
    const res = await route.fetch(),
      { data } = await res.json();
    await route.fulfill({
      json: {
        data: data.map((x) => ({
          ...x,
          statusWord: "Superseded",
          supersededAt: "2026-12-18T05:00:00.000Z",
          supersededBy: "X",
          inForce: "X",
        })),
      },
    });
  });
  await page.context().setOffline(false);
  await expect(chips.first()).toContainText(
    "Superseded by Rev X on 18 Dec 2026 · It cannot be saved",
  );
  await expect(chips.first().getByRole("button", { name: "Pick Rev X" })).toBeVisible();
  await review("superseded");
  await page.unroute("**/drawing-refs/state?*");
  // ---------- saved: the sheet, then a real new revision ----------
  for (const [label, value] of Object.entries({
    Description: "Slab",
    Length: "10",
    Breadth: "5",
    Depth: "0.2",
  }))
    await line.locator("fieldset").first().getByLabel(label).fill(value);
  await root.getByRole("button", { name: "Save", exact: true }).click();
  await expect(root).toContainText("Show working");
  await expect(root.locator(".drawChips > li")).toHaveCount(1);
  const id = new URLSearchParams(page.url().split("?")[1]).get("id"),
    deps = withEngg({ ...server });
  await expect(root.locator(".drawChips")).toContainText(slab);
  approveRevision(deps, "LVR-STR-TB-112", next)();
  await page.reload();
  await expect(root.locator(".drawChips")).toContainText(
    "Measured on Rev " + old + "; Rev " + next + " now in force",
  );
  await review("measured-on-old");
  // On the paper, with a code that opens the file.
  await root.getByRole("button", { name: "Print", exact: true }).click();
  await expect(dialog.locator(".paperPages")).toContainText("Drawing references");
  await expect(dialog.locator(".paperPages")).toContainText("superseded on");
  await page.keyboard.press("Escape");
  // ---------- the log ----------
  await projectSession(page, "ramesh.p", () => code);
  const log = page.locator(".enggPage");
  await page.goto("/#/engg/uses?project=LVR-A");
  await expect(page.locator("h1")).toHaveText("Drawing use log");
  await expect(log.locator("tbody tr").first()).toBeVisible();
  await review("log");
  await log.getByRole("button", { name: /^Refused/ }).click();
  const refused = log.locator('tr[data-drawing="LVR-STR-TB-112 B"]');
  await expect(refused).toContainText("Raju B");
  await expect(refused).toContainText("15 Dec 2026");
  await expect(refused).toContainText("Refused");
  await expect(refused).toContainText("superseded by Rev C (2 Dec 2026)");
  await review("log-refused");
  await log.getByRole("button", { name: /^Superseded since/ }).click();
  const late = log.locator('tr[data-drawing="LVR-STR-TB-112 ' + old + '"]').first();
  await expect(late).toContainText("Superseded on 18 Dec 2026 by Rev " + next);
  const download = page.waitForEvent("download");
  await log.getByRole("button", { name: "Excel" }).click();
  expect((await download).suggestedFilename()).toBe("drawing-use-log.xlsx");
  await late.getByRole("button").click();
  await expect(root).toContainText("Show working");
  expect(page.url()).toContain(id);
  // ---------- the page of one revision ----------
  await page.goBack();
  await log.getByRole("button", { name: /^Superseded since/ }).click();
  await late.getByRole("link").click();
  await expect(page.locator("h1")).toHaveText(slab);
  await expect(log).toContainText("Superseded by Rev " + next + " on 18 Dec 2026");
  await expect(log.locator(".enggUsed")).toContainText("JMS-");
  await review("drawing");
  for (const language of ["te", "hi", "en"]) {
    await page.request.put("/api/v1/iam/me/language", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { language },
    });
    await page.goto("about:blank");
    await page.goto("/#/engg/uses?project=LVR-A");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("h1")).toHaveText(say(language, "Drawing use log"));
    await expect(log.locator("tbody tr").first()).toBeVisible();
    if (language !== "en") await review("log-" + language);
  }
  // A Site Engineer has no log, also when the address is typed.
  await projectSession(page, "kiran.j", () => code);
  expect((await page.request.get("/api/v1/engg/uses?projectId=LVR-A")).status()).toBe(403);
}, 420000);
