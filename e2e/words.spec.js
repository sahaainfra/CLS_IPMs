import { test, expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { languageNames, say, texts } from "../src/shared/words/say.js";

const now = "2026-12-18T06:00Z";
const messages = [];
usePersonalServer(
  undefined,
  () => Date.parse(now),
  (m) => messages.push(m),
);
test("storekeeper changes language offline without losing a count note", async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await projectSession(page, "naresh.p");
  const response = await page.request.put("/api/v1/iam/me/language", {
    data: { language: "en" },
  });
  expect(response.ok()).toBeTruthy();
  await page.goto("/#/inv/counts?project=LVR-A");
  const sheet = page.locator("dialog[open]");
  await page
    .locator(".storesPage")
    .getByRole("button", { name: "Start a count" })
    .click();
  await sheet
    .getByLabel("Store")
    .selectOption({ label: "Lakeview main store" });
  await sheet.getByRole("button", { name: "Start a count" }).click();
  const card = page.locator(".storesLines > li").first();
  const note = card.locator('input[name="note"]');
  await note.fill("Counted twice");
  const phone = page.viewportSize().width < 768;
  if (phone) await page.locator(".bottom button").last().click();
  else if (page.viewportSize().width < 1024)
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  else await page.locator('button[title="Account"]:visible').first().click();
  const sent = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/iam/me/language")) sent.push(r.method());
  });
  await page.context().setOffline(true);
  try {
    await sheet
      .getByRole("button", { name: languageNames.hi, exact: true })
      .click();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await page.screenshot({ path: test.info().outputPath("language.png") });
    await page.keyboard.press("Escape");
    await expect(
      card.getByLabel(say("hi", "Note"), { exact: true }),
    ).toHaveValue("Counted twice");
    await expect(
      card.getByRole("button", { name: say("hi", "Save"), exact: true }),
    ).toBeVisible();
    if (phone)
      await expect(page.locator(".bottom button")).toHaveText(
        ["Home", "My Work", "Chat", "My Day", "More"].map((k) => say("hi", k)),
        { useInnerText: true },
      );
    expect(sent).toEqual([]);
  } finally {
    await page.context().setOffline(false);
  }
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/v1/iam/me")).json()).data.language,
    )
    .toBe("hi");
  expect(sent).toEqual(["PUT"]);
  await expect(note).toHaveValue("Counted twice");
});

import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";

const screens = {
  "mahesh.r": {
    me: "Mahesh R",
    work: "Approvals and tasks",
    "collab/messages": "Project team",
    "work/files": "Files and photos",
    "work/revisions": "Revisions",
    calendar: "Calendar",
    "plant/home": "Machinery",
    "rmc/home": "Plant",
    "ctr/sub": "Subcontracts dashboard",
    "my-day": "My Day",
    "mis-close": "MIS close",
  },
  "sravani.t": {
    "bud/home": "Budget",
    "plan/home": "Planning",
    "proj/home": "Projects",
  },
  "naresh.p": { inv: "Stores" },
  "rajesh.b": { proc: "Procurement" },
  "lakshmi.k": { "est/home": "Estimates" },
  "swathi.g": { "pay/home": "Payroll" },
  "suresh.k": { "hr/home": "Staff and HR" },
  "gopal.r": { "mdm/home": "Item Master" },
  "admin.cls": {
    "iam/home": "Users and access",
    "admin/theme": "Colour theme",
  },
  "sridhar.v": { "core/home": "Company set-up" },
  "naveen.k": { "finance/setup": "Finance set-up" },
  "it.admin": { "admin/backups": "Backups" },
};

everySize(
  "Language across modules",
  async (page, w) => {
    for (const [user, paths] of Object.entries(screens)) {
      await projectSession(page, user, () => messages.at(-1).code);
      for (const language of ["en", "te", "hi"]) {
        await page.goto("about:blank");
        const response = await page.request.put("/api/v1/iam/me/language", {
          data: { language },
        });
        expect(response.ok()).toBeTruthy();
        for (const [path, title] of Object.entries(paths)) {
          const label = path === "inv" && w < 768 ? "Stores day" : title;
          const project = ["inv", "mis-close", "my-day"].includes(path)
            ? "LVR-A"
            : "all";
          const note = [w, language, path].join(" ");
          await test.step(note, async () => {
            await page.goto("/#/" + path + "?project=" + project);
            await expect(page.locator("html")).toHaveAttribute(
              "lang",
              language,
            );
            const content = page.locator(".content");
            const expected = path === "me" ? label : say(language, label);
            await expect(
              content
                .locator("h1,h2,.chatTitle")
                .filter({ hasText: expected })
                .first(),
              note,
            ).toBeVisible({ timeout: 15000 });
            if (path === "me")
              await expect(
                page.locator(".languagePicker").first(),
              ).toBeVisible();
            await page.evaluate(() => document.fonts.ready);
            const labels = await content
              .locator(":is(h1,h2,h3,button,legend,label,th,summary):visible")
              .evaluateAll((nodes) =>
                nodes
                  .flatMap((n) => [
                    n.innerText.trim(),
                    n.getAttribute("aria-label"),
                    n.title,
                  ])
                  .filter(Boolean),
              );
            expect(labels.length, note).toBeGreaterThan(1);
            const english = labels.filter(
              (key) => texts.has(key) && say(language, key) !== key,
            );
            expect.soft([...new Set(english)], note).toEqual([]);
            for (const comfortable of [true, false]) {
              await page
                .locator(".frame")
                .evaluate(
                  (el, value) => el.classList.toggle("comfortable", value),
                  comfortable,
                );
              await noOverflow(page);
              await bigEnough(page);
            }
            if (process.env.WORDS_SHOTS && language === "hi")
              await page.screenshot({
                path:
                  "audit-reports/fresh-ui/ERP-016/" +
                  path.replaceAll("/", "-") +
                  "-" +
                  w +
                  ".png",
              });
          });
        }
      }
    }
  },
  900000,
);
