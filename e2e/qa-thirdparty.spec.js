import { expect } from "@playwright/test";
import { seedQaExternal } from "../seeds/demo/qaExternal.js";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { signIn } from "./frame-review.js";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The contract side of Quality on every size, on 18 Dec 2026 at 12:00: the samples of the
// outside laboratory, the agency, the contract rules, the method statements, and what the
// client's engineer sees.
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
usePersonalServer(
  ({ db, config }) => seedQaExternal(db, config),
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-109/";
async function review(page, w, name, { full = true, root = ".sitePage" } = {}) {
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, root);
  }
  if (full) await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  paper = "seeds/demo/service-after.png";
everySize(
  "Outside laboratories and the rules of the contract",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      // Both phone sizes share one server: 360 looks at every page and form, 390 and the
      // larger sizes save as well.
      decide = w !== 360,
      as = (login) => projectSession(page, login, () => code),
      row = (name) => root.locator(`[data-row="${name}"]`),
      sample = (name) => root.locator(`[data-sample="${name}"]`),
      count = (name) => root.locator(`[data-count="${name}"] strong`),
      open = async (path, heading) => {
        await page.goto("about:blank");
        await page.goto("/#/qa/" + path);
        await expect(page.locator("h1")).toHaveText(heading);
      },
      shut = async () => {
        await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
        await expect(dialog).toHaveCount(0);
      },
      act = async (name) => {
        const bar = page.locator(".phoneAction"),
          own = bar.locator(":scope > button").filter({ hasText: name });
        if (!phone) return button(root, name).first().click();
        await expect(bar).toBeVisible();
        if (!(await own.count())) await button(bar, "More").click();
        await button(bar, name).click();
      },
      file = async (shown = "service-after.png") => {
        await dialog.locator('input[type="file"]').last().setInputFiles(paper);
        await expect(dialog).toContainText(shown);
      };
    await page.clock.setFixedTime(clock);

    // ---------- the samples of both projects ----------
    await as("murali.d");
    await open("external-samples?project=all", "External lab samples");
    await expect(count("overdue")).toHaveText("1");
    await expect(count("short")).toHaveText("1");
    await expect(row("TPS-0008")).toContainText("Overdue 13 days");
    await expect(row("TPS-0008")).toContainText("With Murali D, Venkat S");
    await expect(row("TPS-0012")).toContainText("Cores of pier P6");
    await expect(row("TPS-0012")).toContainText("Expected 22 Dec");
    await expect(row("TPS-0009")).toContainText("Approved");
    await expect(root.locator('[data-share] [data-rule="NH44-B"]')).toContainText("Short 1");
    await expect(root.locator('[data-share] [data-rule="NH44-B"]')).toContainText("Pier P7, pile cap");
    await expect(root.locator('[data-share] [data-rule="LVR-A"]')).toContainText("On plan");
    await expect(root.locator('[data-witness] [data-rule="SAMPLE"]')).toContainText("4 of 8 = 50.00 %");
    await review(page, w, "samples");
    await root.locator('[data-count="overdue"]').click();
    await expect(root.locator("[data-row]")).toHaveCount(1);
    await root.locator('[data-count="overdue"]').click();
    await row("TPS-0012").click();
    await expect(sample("TPS-0012")).toContainText("S-4471");
    await expect(sample("TPS-0012")).toContainText("Sanjay M");
    await expect(sample("TPS-0012").locator("svg title", { hasText: "QR code of the sample" })).toHaveCount(1);
    await review(page, w, "sample");

    // ---------- the report of the steel, and its lot ----------
    await as("prakash.t");
    await open("external-samples?project=LVR-A", "External lab samples");
    await row("TPS-0011").click();
    await act("Enter the report");
    await dialog.getByLabel("Report number").fill("SSTL/26/1240");
    for (const [label, value] of [["0.2 % proof stress", "565.2"], ["Tensile strength", "648.9"], ["Elongation", "16.4"]])
      await dialog.getByLabel(label).fill(value);
    for (const pick of await dialog.locator('select[name^="ok-"]').all()) await pick.selectOption("yes");
    await file();
    await review(page, w, "report", { full: false });
    if (decide) {
      await button(dialog, "Save").click();
      await expect(dialog).toHaveCount(0);
      await expect(sample("TPS-0011")).toContainText("Report received");
      await expect(sample("TPS-0011")).toContainText("Sunitha K");
      await page.goto("/#/qa/test-tracker?project=LVR-A&tab=lots");
      await expect(row("LOT-0031")).toBeVisible();
      await row("LOT-0031").click();
      await expect(root.locator('[data-lotref="LOT-0031"] [data-stage="TESTED"]')).toHaveCount(2);
      await noOverflow(page);
      await as("sunitha.k");
      await open("external-samples?project=LVR-A", "External lab samples");
      await row("TPS-0011").click();
      await act("Check");
      await button(dialog, "Check").click();
      await expect(sample("TPS-0011")).toContainText("Murali D");
      await expect(sample("TPS-0011").locator('[data-stage="CHECKED"]')).toBeVisible();
    } else await shut();

    // ---------- pack and send ----------
    await as("yusuf.m");
    await open("external-samples?project=NH44-B", "External lab samples");
    await act("Pack and send");
    await dialog.getByLabel("Search tests").fill("P7");
    await dialog.locator(".contractChoices input").first().check();
    await dialog.getByLabel("What the pieces are").fill("cube samples");
    await dialog.getByLabel("Seal number").fill("S-44" + w);
    await file("Photos 1");
    await review(page, w, "pack", { full: false });
    if (decide) {
      await button(dialog, "Seal the package").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.locator("[data-sample]")).toContainText("S-44" + w);
      await act("Send");
      await dialog.getByLabel("Who takes the sample").fill("Own vehicle");
      await review(page, w, "send", { full: false });
      await button(dialog, "Send").click();
      await expect(root.locator('[data-sample] [data-stage="SENT"]').first()).toBeVisible();
    } else await shut();
    // The notice of the next site test.
    await open("external-samples?project=NH44-B", "External lab samples");
    await button(root.locator('[data-rule="FIELD_TEST"]'), "Invite to the next one").click();
    await expect(dialog).toContainText("Notice of the contract: 24 hours.");
    await review(page, w, "invite", { full: false });
    await shut();

    // ---------- the agency ----------
    await as("rajesh.v");
    await open("tpqa?project=NH44-B", "Third-party quality (TPQA)");
    // The visit that the smaller phone recorded stands on the larger one.
    if (w !== 390) await expect(root.locator("[data-agency]")).toContainText("Not engaged");
    await act("Record a visit");
    await dialog.getByLabel("Date of the visit").fill("2026-12-10");
    await dialog.getByLabel("Agency", { exact: true }).fill("Bharat Quality Auditors");
    await dialog.getByLabel("Who came").fill("K. Rao");
    await dialog.getByLabel("What they checked").fill("Pile caps and the site laboratory");
    await button(dialog, "Add a finding").click();
    await dialog.getByLabel("What the agency found").fill("Cover blocks of 40 mm in a cap of 75 mm");
    await dialog.getByLabel("Place").fill("Pier P8, pile cap");
    await dialog.getByLabel("Severity").selectOption("SERIOUS");
    await dialog.getByLabel("To put right by").fill("2026-12-15");
    await review(page, w, "visit", { full: false });
    await button(dialog, "Save").click();
    await expect(dialog).toHaveCount(0);
    await expect(root.locator("[data-agency]")).toContainText("Payment may be held");
    await expect(root.locator("[data-finding]").first()).toContainText("Payment may be held");
    await review(page, w, "tpqa");

    // ---------- the rules ----------
    await as("murali.d");
    await open("contract-rules?project=all", "Contract quality rules");
    const rules = root.locator('[data-rules="NH44-B"]');
    await expect(rules).toContainText("Schedule Q, clause 4.2");
    await expect(rules).toContainText("Approved by Venkat S");
    await expect(root.locator("[data-copies]").first()).toContainText("Hindrance register");
    await review(page, w, "rules");
    await root.locator("[data-templates] .deskToggle").click();
    const template = root.locator('[data-template="PTC-SHIVPURI"]');
    await expect(template).toContainText("10 %");
    await expect(template).toContainText("Each alternate bill");
    await expect(template).toContainText("The tender gives no number of hours");
    await noOverflow(page);
    await button(root.locator('[data-rules="LVR-A"]'), "Change the rules").click();
    await dialog.getByLabel("Start from a template").selectOption("PTC-SHIVPURI");
    await expect(dialog.getByLabel("Share, per cent").first()).toHaveValue("100");
    await dialog.getByLabel("Reason").fill("The template of the tender, for a look");
    await review(page, w, "rules-form", { full: false });
    if (w === 1280) {
      await button(dialog, "Send for approval").click();
      await expect(root.locator("[data-change]")).toContainText("With Ramesh P");
      await review(page, w, "rules-change");
    } else await shut();

    // ---------- the method statements ----------
    await as("rajesh.v");
    await open("method-statements?project=NH44-B", "Method statements");
    await expect(row("MS-0002-1")).toContainText("With the client");
    await expect(row("MS-0001-0")).toContainText("Approved");
    await review(page, w, "methods");
    await row("MS-0002-1").click();
    await expect(root.locator('[data-method="MS-0002-1"]')).toContainText("sediment measured");
    await review(page, w, "method");
    if (phone) await page.locator(".pageBack").click();
    await act("New method statement");
    await dialog.getByLabel("Activity").fill("Storm drains");
    await review(page, w, "method-form", { full: false });
    await shut();

    // ---------- Telugu and Hindi ----------
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await open("external-samples?project=NH44-B", say(language, "External lab samples"));
      await expect(root.locator("[data-row]").first()).toBeVisible();
      await expect(root.locator("[data-witness]")).toBeVisible();
      await review(page, w, "samples-" + language);
      await open("contract-rules?project=NH44-B", say(language, "Contract quality rules"));
      await expect(root.locator("[data-rules]")).toBeVisible();
      await review(page, w, "rules-" + language);
    }

    // ---------- the client's engineer ----------
    await page.goto("about:blank");
    await page.context().clearCookies();
    await signIn(page, "sanjay.m", () => code);
    await page.goto("/");
    await expect(root.locator('[data-list="tests"]')).toContainText("Signed 18 Dec");
    await expect(root.locator('[data-list="methods"]')).toContainText("Waiting for your answer");
    await root.locator('[data-method="MS-0002-1"] summary').first().click();
    await expect(root.locator('[data-method="MS-0002-1"]')).toContainText("sediment measured");
    await review(page, w, "client");
    await button(root.locator('[data-method="MS-0002-1"]'), "Approve").click();
    await review(page, w, "client-approve", { full: false });
    await shut();

    // The storekeeper has none of it.
    await page.goto("about:blank");
    await page.context().clearCookies();
    await as("naresh.p");
    for (const path of ["external-samples", "contract-rules", "tpqa/visits", "method-statements"])
      expect((await page.request.get("/api/v1/qa/" + path + "?projectId=LVR-A")).status()).toBe(403);
  },
  400000,
);
