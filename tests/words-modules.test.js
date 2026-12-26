import test from "node:test";
import assert from "node:assert/strict";
import { say, languages, texts } from "../src/shared/words/say.js";
import { homeText } from "../src/client/modules/ui/home/labels.js";
import { translate } from "../src/client/modules/workflow/labels.js";
import { words } from "../src/client/modules/files/labels.js";
import { approvalText } from "../src/shared/i18n/locales/te/approvals.js";
import { chatText } from "../src/client/platform/messages/labels.js";
import { registrationText } from "../src/shared/i18n/registration.js";
import { dashboardText } from "../src/shared/i18n/subDashboard.js";
import { calendarText } from "../src/client/modules/calendar/labels.js";
import { themeNames } from "../src/shared/themes.js";
test("workspace uses the status meaning and preserves English names", () => {
  for (const lang of languages) {
    assert.equal(homeText(lang)("Open"), say(lang, "Open|status"));
    assert.equal(homeText(lang)("ui.home.chart"), say(lang, "Work by project"));
    assert.equal(homeText(lang)("My Day"), say(lang, "My Day"));
  }
});
test("workflow, files and messages resolve shared labels and values", () => {
  for (const lang of languages) {
    assert.equal(translate(lang)("limit"), say(lang, "Amount limit"));
    assert.equal(words(lang)("files"), say(lang, "Files and photos"));
    assert.equal(chatText(lang)("Covered by"), say(lang, "Covered by"));
    assert.equal(
      approvalText(lang)("below ₹1,234"),
      say(lang, "below {amount}", { amount: "₹1,234" }),
    );
    assert.match(
      approvalText(lang)("Ramesh P on leave: with Ravi S as cover"),
      /Ramesh P.*Ravi S/,
    );
  }
});
test("calendar, colour themes and subcontract labels in all three languages", () => {
  for (const lang of languages) {
    for (const [name, label] of [
      [calendarText, "State holiday lists"],
      [registrationText, "Hindu undivided family"],
      [dashboardText, "Rating breakdown"],
    ]) {
      assert.ok(texts.has(label));
      assert.equal(name(lang)(label), say(lang, label));
      if (lang !== "en") assert.notEqual(name(lang)(label), label);
    }
    assert.equal(themeNames.blue[lang], say(lang, "Light blue"));
  }
});
import { setupText } from "../src/client/modules/core/home/labels.js";
import { numberingLabels } from "../src/client/modules/core/numberingLabels.js";
import { signatureText } from "../src/shared/i18n/locales/te/signatures.js";
test("setup, numbering and paper verification use the selected language", () => {
  for (const lang of languages) {
    assert.equal(setupText(lang)("Open"), say(lang, "Open|button"));
    assert.equal(
      signatureText(lang)("My signature"),
      say(lang, "My signature"),
    );
    for (const [id, key] of Object.entries(numberingLabels.en)) {
      assert.ok(texts.has(key), key);
      assert.equal(numberingLabels[lang][id], say(lang, key));
    }
  }
});
import { hrText } from "../src/client/modules/hr/home/labels.js";
test("HR uses open status and translates the staff count", () => {
  for (const lang of languages) {
    assert.equal(hrText(lang)("Open"), say(lang, "Open|status"));
    assert.match(hrText(lang)("Active · {count} staff", { count: 15 }), /15/);
    assert.ok(texts.has("Worker documents"));
    assert.equal(
      hrText(lang)("Worker documents"),
      say(lang, "Worker documents"),
    );
  }
});
import { payText } from "../src/client/modules/pay/reportLabels.js";
test("payroll and payslip headings resolve in every language", () => {
  for (const lang of languages) {
    for (const key of [
      "Payroll costs",
      "Payslip",
      "Deductions",
      "Gross pay",
      "Net pay",
      "Not yet",
    ]) {
      assert.ok(texts.has(key), key);
      assert.equal(payText(lang)(key), say(lang, key));
      if (lang !== "en") assert.notEqual(payText(lang)(key), key);
    }
  }
});
import { rateText } from "../src/client/modules/mdm/rateText.js";
test("master data preserves component keys, tax codes and example input", () => {
  for (const lang of languages) {
    assert.equal(rateText(lang)("pfWage"), say(lang, "PF wage"));
    assert.equal(rateText(lang)("SGST"), "SGST");
    assert.equal(
      rateText(lang)("Grade||33,43,53|required"),
      "Grade||33,43,53|required",
    );
    assert.equal(
      rateText(lang)("Supplier register"),
      say(lang, "Supplier register"),
    );
  }
});
import { estText, rateTabs } from "../src/client/modules/est/labels.js";
test("estimate tabs, comparisons and tax choices use shared words", () => {
  for (const lang of languages) {
    for (const key of [
      ...Object.values(rateTabs),
      "CREDIT",
      "LOAD",
      "Estimate reports",
    ]) {
      assert.ok(texts.has(key), key);
      assert.equal(estText(lang)(key), say(lang, key));
    }
  }
});
import budget from "../src/shared/words/text/bud.json" with { type: "json" };
test("budget forms and approval messages resolve in every language", () => {
  for (const lang of languages) {
    for (const key of Object.keys(budget)) {
      assert.ok(texts.has(key), key);
      assert.ok(say(lang, key), key);
    }
  }
});
import { projectText } from "../src/client/modules/proj/labels.js";
import { projectPages } from "../src/shared/projectPages.js";
test("project routes preserve permissions and share all page headings", () => {
  for (const page of projectPages) {
    assert.match(page.permission, /^proj\./);
    assert.ok(texts.has(page.label), page.label);
    for (const lang of ["te", "hi"]) {
      assert.equal(page[lang], projectText(lang)(page.label));
      if (page.label === "BOQ") assert.equal(page[lang], "BOQ");
      else assert.notEqual(page[lang], page.label);
    }
  }
});
import { translate as opsText } from "../src/client/modules/ops/labels.js";
test("backup dashboard keeps project codes and resolves access keys", () => {
  for (const lang of languages) {
    assert.equal(opsText(lang)("account"), say(lang, "New account"));
    assert.equal(
      opsText(lang)("weekly_day"),
      say(lang, "Weekday (0 is Sunday)"),
    );
    assert.match(
      say(lang, "Monthly project backup missing · {projects}", {
        projects: "LVR-A, NH44-B",
      }),
      /LVR-A, NH44-B$/,
    );
  }
});
import { planText, stateText } from "../src/client/modules/plan/text.js";
test("planning distinguishes status from action and preserves interpolated values", () => {
  for (const lang of languages) {
    const t = planText(lang);
    assert.equal(stateText(t, "Open"), say(lang, "Open|status"));
    assert.equal(t("Open"), say(lang, "Open|button"));
    assert.equal(
      t("9 days late"),
      say(lang, "{count} days late", { count: 9 }),
    );
    assert.match(t("Waiting with Ramesh P"), /Ramesh P/);
    assert.match(t("Rev 13 (LVR-A)"), /13.*LVR-A/);
    assert.equal(t("Ramesh P"), "Ramesh P");
  }
});
import { rmcText } from "../src/client/modules/rmc/labels.js";
import { pages as rmcPages } from "../src/shared/rmcPages.js";
test("batching plant routes share headings without changing units", () => {
  for (const lang of ["te", "hi"]) {
    for (const p of rmcPages) {
      assert.ok(texts.has(p.label), p.label);
      assert.equal(rmcText(lang)(p.label), p[lang]);
    }
    for (const unit of ["m³", "m³/h", "kg", "kWh"])
      assert.equal(rmcText(lang)(unit), unit);
  }
});
import { billText } from "../src/client/modules/plant/billLabels.js";
import { visitText } from "../src/client/modules/plant/visitLabels.js";
import { fleetPages } from "../src/shared/fleet.js";
import { operations } from "../src/shared/plantPages.js";
test("fleet shifts distinguish daylight and keep machine units", () => {
  for (const lang of ["te", "hi"]) {
    for (const p of [...fleetPages, ...operations]) {
      assert.ok(texts.has(p.label), p.label);
      assert.equal(billText(lang)(p.label), p[lang]);
    }
    assert.equal(visitText(lang)("Day"), say(lang, "Day|daylight"));
    for (const unit of ["km", "L/h", "L"])
      assert.equal(billText(lang)(unit), unit);
  }
});
import { procText } from "../src/client/modules/proc/words.js";
test("procurement keeps vendor names and separates warning from blocked totals", () => {
  for (const lang of languages) {
    const t = procText(lang);
    assert.equal(
      t("Vendor on hold: ABC Ltd"),
      say(lang, "Vendor on hold: {name}", { name: "ABC Ltd" }),
    );
    const line = " · ₹2,700 left in LVR-A";
    assert.notEqual(
      t("Over budget: blocked" + line),
      t("Over budget: warning" + line),
    );
    assert.match(t("Over budget: allowed" + line), /₹2,700/);
    assert.match(t("Over budget: allowed" + line), /LVR-A/);
  }
});
import { subText } from "../src/client/modules/ctr/words.js";
test("subcontract disputes and certificates preserve the amounts and names", () => {
  for (const lang of languages) {
    const t = subText(lang);
    assert.equal(
      t("ABC disputes ₹234 for WO-123"),
      say(lang, "{name} disputes {amount} for {item}", {
        name: "ABC",
        amount: "₹234",
        item: "WO-123",
      }),
    );
    assert.equal(t("Certified"), say(lang, "Certified|client"));
  }
});
import { finText } from "../src/client/modules/fin/words.js";
test("finance reasons preserve account codes, values and dates", () => {
  for (const lang of languages) {
    const t = finText(lang);
    assert.equal(t("1 waiting"), "1 " + say(lang, "waiting"));
    assert.equal(t("6 heads"), "6 " + say(lang, "heads"));
    assert.equal(t("Open"), say(lang, "Open|status"));
    assert.match(
      t("Blocked: Project is required on 560007, 560008 starts on 2026-12-18"),
      lang === "en" ? /560007.*560008.*2026-12-18/ : /560007.*560008.*18.*2026/,
    );
    const used = t("Used by 2 budget lines on LVR-A and 3 on NH44-B");
    for (const value of ["2", "3", "LVR-A", "NH44-B"])
      assert.ok(used.includes(value));
  }
});
import { storesText } from "../src/client/modules/inv/words.js";
test("stores formats counts and purchase plans without replacing identifiers", () => {
  for (const lang of languages) {
    const t = storesText(lang);
    assert.equal(t("2 days"), say(lang, "{count} days", { count: 2 }));
    assert.equal(t("1 day"), say(lang, "{count} days", { count: 1 }));
    assert.equal(
      t("On purchase plan PP-67, order by 2026-12-18"),
      say(lang, "On purchase plan {plan}, order by {date}", {
        plan: "PP-67",
        date: "2026-12-18",
      }),
    );
    assert.equal(t("Blind count"), say(lang, "Blind count"));
  }
});

import {displayError, serverWording} from "../src/shared/words/serverWording.js";
test("server messages keep references and separate values from translated instructions",()=>{
  const message="Only 12.500 kg in stock at Open";
  const wording=serverWording(message);
  assert.deepEqual(wording,{key:"Only {quantity} in stock at {store}",values:{quantity:"12.500 kg",store:"Open"}});
  for(const lang of ["hi","te"]){
    const line=displayError({message,wording},lang);
    assert.match(line,/12\.500 kg/);
    assert.match(line,/Open/);
    assert.notEqual(line,message);
    assert.equal(displayError({message:"Review possible duplicates"},lang),say(lang,"Review possible duplicates"));
    assert.equal(displayError({message:"Free text · 123"},lang),"Free text · 123");
  }
  assert.equal(displayError({message,wording},"en"),message);
  assert.deepEqual(serverWording("Rev in force of F1 starts on 2026-12-02. Choose a later day")?.values,{code:"F1",date:"2026-12-02"});
  assert.equal(serverWording("Rev in force of F1 starts on 2026-12-02! Choose a later day"),undefined);
});
