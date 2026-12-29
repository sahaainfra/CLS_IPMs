import { expect } from "@playwright/test";
import { enggOptions } from "../src/shared/engg.js";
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
everySize("Drawings settings", async (page, w) => {
  const root = page.locator(".enggPage"),
    dialog = page.getByRole("dialog"),
    card = (key) => root.locator('[data-option="' + key + '"]'),
    level = (key, project) => card(key).locator('[data-level="' + project + '"]'),
    phone = w < 700;
  await page.clock.setFixedTime(clock);
  async function review(name, full = true) {
    for (const large of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      await noCutText(page);
      await designD(page);
    }
    if (full) await page.evaluate(() => scrollTo(0, 0));
    if (name)
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-081/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
  }
  async function open(project) {
    await page.goto("/#/engg/settings" + (project ? "?project=" + project : ""));
    await expect(page.locator("h1")).toHaveText("Drawings settings");
    await expect(root.locator("[data-option]")).toHaveCount(enggOptions.length);
  }
  // On a phone each option is one row that opens.
  async function unfold() {
    for (const bar of await root.locator(".deskToggle").all()) {
      await bar.focus();
      await page.keyboard.press("Enter");
      await expect(bar).toHaveAttribute("aria-expanded", "true");
    }
    await expect(
      root.locator('.deskToggle[aria-expanded="false"]'),
    ).toHaveCount(0);
  }
  // The Project Director sees both projects and the override of NH-44.
  await projectSession(page, "mahesh.r", () => code);
  await open();
  for (const { key, label } of enggOptions)
    await expect(card(key).locator("h2")).toContainText(label);
  const client = "engg.opt.client_approval_before_ifc";
  if (phone) {
    await expect(card(client).locator("h2")).toContainText("Off / On");
    await expect(card("engg.copy_ack_hours").locator("h2")).toContainText(
      "24 hours",
    );
    await review("settings-list");
    await unfold();
  }
  await expect(level(client, "company")).toContainText("Off");
  await expect(level(client, "LVR-A")).toContainText("Same as company");
  await expect(level(client, "LVR-A")).toContainText("Off");
  await expect(level(client, "NH44-B")).toContainText("On");
  await expect(level(client, "NH44-B")).toContainText("Own value · Venkat S");
  await expect(level("engg.opt.design_submittals", "NH44-B")).toContainText(
    "On",
  );
  await expect(level("engg.opt.proof_check", "company")).toContainText(
    "On where design submittals are on",
  );
  await expect(level("engg.tq_sla_days", "company")).toContainText(
    "Critical 2 · High 5 · Medium 7 · Low 14 days",
  );
  await review("settings");
  // A change of the company value names the projects that follow it.
  await level(client, "company").getByRole("button").click();
  await expect(
    dialog.locator("li").filter({ hasText: "Lakeview Residency" }),
  ).toContainText("Changes");
  await expect(
    dialog.locator("li").filter({ hasText: "NH-44 Bridge Package" }),
  ).toContainText("Keeps its own value");
  await review("change-company", false);
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
  await level("engg.tq_sla_days", "company").getByRole("button").click();
  await expect(dialog.getByRole("spinbutton")).toHaveCount(4);
  await review("change-days", false);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // The menu shows only the pages that are built, and no other kind of RFI.
  const nav = (
    await (await page.request.get("/api/v1/ui/navigation")).json()
  ).data;
  const group = nav.groups.find((g) => g.title === "Drawings");
  expect(group.pages.map((p) => p.path)).toContain("/engg/settings");
  expect(group.pages.filter((p) => /RFI/.test(p.name))).toEqual([]);
  // Help tells the two kinds apart.
  if (w >= 1024) await page.locator('button.nonphone[aria-label="Help"]').click();
  else {
    await page.locator(".drawerToggle").click();
    await dialog.getByRole("button", { name: "Help", exact: true }).click();
  }
  await expect(dialog).toContainText("Request for Inspection (RFI)");
  await expect(dialog).toContainText("Technical query (TQ)");
  await review("help", false);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // The Project Manager gives the project a value of its own and takes it back.
  await projectSession(page, "ramesh.p", () => code);
  await open("LVR-A");
  await expect(root.locator('[data-level="NH44-B"]')).toHaveCount(0);
  if (phone) await unfold();
  const hours = "engg.copy_ack_hours";
  await expect(level(hours, "company").getByRole("button")).toHaveCount(0);
  await level(hours, "LVR-A").getByRole("button").click();
  await dialog.getByLabel("Hours").fill("48");
  await dialog.getByLabel("Reason").fill("Two shifts at the tower");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(level(hours, "LVR-A")).toContainText("48 hours");
  await expect(level(hours, "LVR-A")).toContainText(
    "Own value · Ramesh P · 18 Dec 2026 · Two shifts at the tower",
  );
  await level(hours, "LVR-A").getByRole("button").click();
  await dialog.getByLabel("Reason").fill("The same as every project");
  await dialog.getByRole("button", { name: "Same as company" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(level(hours, "LVR-A")).toContainText("Same as company");
  await expect(level(hours, "LVR-A")).toContainText("24 hours");
  // A supervisor reads the settings in each language and changes nothing.
  await projectSession(page, "raju.b", () => code);
  for (const language of ["te", "hi", "en"]) {
    const res = await page.request.put("/api/v1/iam/me/language", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { language },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto("about:blank");
    await page.goto("/#/engg/settings?project=LVR-A");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("h1")).toHaveText(
      say(language, "Drawings settings"),
    );
    await expect(root.locator("[data-option]")).toHaveCount(enggOptions.length);
    if (phone) await unfold();
    await expect(root.locator(".enggValues button")).toHaveCount(0);
    // The priority, not the word for the critical path.
    await expect(level("engg.tq_sla_days", "LVR-A")).toContainText(
      { te: "క్రిటికల్ 2", hi: "क्रिटिकल 2", en: "Critical 2" }[language],
    );
    await review(language === "en" ? "settings-read" : "settings-" + language);
  }
  const refused = await page.request.put("/api/v1/engg/settings", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { key: hours, projectId: "LVR-A", value: 72, reason: "Not allowed" },
  });
  expect(refused.status()).toBe(403);
}, 300000);
