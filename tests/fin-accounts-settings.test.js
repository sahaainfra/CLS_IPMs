import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, key, moment, refuses, row } from "./helpers/receipts.js";
import {
  createChange,
  readChange,
  resubmitChange,
  withFinance,
} from "../src/server/modules/fin/changes.js";
import {
  getAccountSettings,
  optionRequest,
  optionValue,
} from "../src/server/modules/fin/options.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { accountOptions, accountWords } from "../src/shared/finOptions.js";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { say } from "../src/shared/words/say.js";
const now = withFinance(moment("2026-12-18T05:10Z")),
  lakshmi = "lakshmi.v",
  naveen = "naveen.k",
  suresh = "suresh.b",
  south = "36AAKCC4821M1Z3";
const read = (who, query) => getAccountSettings(now, actor(who), query),
  find = (page, name) => page.options.find((o) => o.key === name),
  value = (name, place) => optionValue(store(now, actor(lakshmi)), name, place),
  ask = (who, name, values, place = null, reason = "Agreed in the review") =>
    createChange(
      now,
      actor(who),
      optionRequest(now, actor(who), name, { values, place, reason }),
      key(),
    );
function decide(who, id, action = "approve", comment = "Checked") {
  const flow = workflow(now),
    { taskId } = flow.protocol(actor(who), { docType: "FMC_CHANGE", docId: id });
  flow.transition(actor(who), taskId, "act", { action, comment }, key());
}
// The table of the prompt: On, Off or the words of the first value.
const first = {
  "fin.opt.accounting_standard": { standard: "AS" },
  "fin.opt.revenue_method": { method: "INPUT" },
  "fin.opt.three_way_match": { on: true, quantityBp: 50, ratePaise: 0 },
  "fin.opt.fuel_efficiency_check": { on: true, toleranceBp: 1000 },
  "fin.gov.mode": {
    gstPortal: "SANDBOX",
    eInvoice: "SANDBOX",
    eWayBill: "SANDBOX",
    gstinCheck: "SANDBOX",
  },
};
const off = `msme_interest_provision interest_on_client_delay ims_actions tcs_on_sales deferred_tax tally_export mess_recovery`.split(" "),
  on = `subledger_daily_check drilldown_everywhere msme_45_days we_are_msme cash_payment_limit labour_cess_track gst_per_subcontractor cost_centre_ho
 internal_machine_hire cash_receipt_limit auto_brs emi_alerts dep_register budget_alerts inward_eway_check cc_tracking cash_flow_13_week project_life_cash_curve
 drawing_power cvr_monthly balance_confirmation anomaly_checks b2b_quantity_gate sub_labour_compliance_hold cost_to_complete gst_2b_hold escalation_ledger
 held_back_tracker insurance_register advance_tax owner_daily_cash_mail party_portal_statements tds_26as_recon eway_outward labour_registers gstr9_pack tax_audit_pack`
    .trim()
    .split(/\s+/);

test("every option of the step is there with its first value, its help and its words", () => {
  for (const name of off) first["fin.opt." + name] = { on: false };
  for (const name of on) first["fin.opt." + name] = { on: true };
  const page = read(lakshmi);
  // 52 of the step and three of supplier bills (ERP-164).
  // Two of manual vouchers (ERP-161).
  // Two of payroll and machinery (ERP-177).
  // One of the budget alerts (ERP-182).
  // One of retention (ERP-169).
  assert.equal(page.options.length, 61);
  for (const [name, standard] of Object.entries(first)) {
    assert.deepEqual(find(page, name)?.standard, standard, name);
    assert.deepEqual(find(page, name).value, standard, name);
  }
  // Three options live elsewhere. They are shown as they stand there.
  const elsewhere = page.options.filter((o) => o.from);
  assert.deepEqual(
    elsewhere.map((o) => [o.key, o.value, o.canChange]),
    [
      ["fin.opt.invoice_on", { moment: "CERTIFICATION" }, false],
      ["bill.opt.e_invoice", { on: false }, false],
      ["ntf.approval_alerts", { on: true }, false],
    ],
  );
  assert.equal(Object.keys(first).length + elsewhere.length, 52);
  assert.equal(accountWords.length, 32);
  for (const text of [
    ...accountOptions.flatMap((o) => [o.label, o.help]),
    ...accountWords.flat(),
  ])
    // TDS is the same word in the three languages.
    for (const lang of text === "TDS" ? [] : ["te", "hi"])
      assert.notEqual(say(lang, text), text, lang + " " + text);
  // Every option with a tax figure says who confirms it.
  for (const o of accountOptions) if (o.figure) assert.ok(o.adviser, o.key);
});
test("a direct change is refused, and so is a person without the right", async () => {
  const send = await login(naveen),
    path = "fin/settings/accounts/fin.opt.tally_export",
    before = all("SELECT * FROM fin_options").length;
  await send(path, "PUT", { values: { on: true } }, 403);
  assert.equal(all("SELECT * FROM fin_options").length, before);
  const outsider = await login("ramesh.p");
  for (const url of ["fin/settings/accounts", "fin/rules/health"])
    await outsider(url, "GET", undefined, 403);
  await outsider(path, "PUT", { values: { on: true }, reason: "I want it" }, 403);
  // The CFO reads and approves, and never makes the request.
  const cfo = await login(suresh);
  const page = await cfo("fin/settings/accounts");
  assert.ok(page.options.every((o) => !o.canChange && o.places.every((p) => !p.canChange)));
  await cfo(path, "PUT", { values: { on: true }, reason: "I want it" }, 403);
  // The new Site Accountant works at Lakeview and changes no option.
  const people = () =>
    seedAccountsPeople(db, { mode: "test", demo: true, password: "Not-Used-1!" });
  assert.ok(people() > 0);
  assert.equal(people(), 0);
  const ramya = actor("ramya.k");
  assert.deepEqual(ramya.roles.map((r) => ({ ...r })), [{ code: "SACC", projectId: "LVR-A" }]);
  refuses(() => getAccountSettings(now, ramya), 403, /access denied/);
});
test("a change goes through the protocol, keeps its reason and counts from the approval", () =>
  inside(() => {
    const name = "fin.opt.msme_interest_provision",
      c = ask(naveen, name, { on: true }, null, "The auditor asked for it");
    assert.equal(c.state, "SUBMITTED");
    assert.deepEqual(value(name), { on: false });
    // One open request for one value.
    refuses(() => ask(lakshmi, name, { on: true }), 409, /waits for approval/);
    decide(lakshmi, c.id);
    assert.deepEqual(value(name), { on: false });
    decide(suresh, c.id);
    assert.deepEqual(value(name), { on: true });
    const page = read(lakshmi),
      last = page.changes.find((x) => x.key === name);
    assert.deepEqual(
      [last.by, last.reason, last.state, last.before, last.after],
      ["Naveen K", "The auditor asked for it", "APPROVED", { on: false }, { on: true }],
    );
    assert.deepEqual(find(page, name).standard, { on: false });
    const saved = row("SELECT id FROM fin_options WHERE key=?", name);
    assert.ok(row("SELECT 1 x FROM core_audit WHERE entity='fin_options' AND record_id=?", saved.id));
    const log = row("SELECT after_json a FROM core_audit WHERE entity='fin_changes' AND record_id=? ORDER BY rowid LIMIT 1", c.id);
    assert.match(log.a, /The auditor asked for it/);
    // It touches the projects that have no value of their own.
    assert.deepEqual(
      readChange(now, actor(suresh), c.id).effect.map((e) => [e.label, e.count]),
      [["Projects", 2]],
    );
  }));
test("a project and a GST registration keep their own value until they follow the company again", () =>
  inside(() => {
    const name = "fin.opt.three_way_match",
      tight = { on: true, quantityBp: 25, ratePaise: 100 };
    const c = ask(naveen, name, tight, "NH44-B");
    assert.equal(c.title, "Match order, receipt and bill, NH44-B");
    decide(lakshmi, c.id);
    decide(suresh, c.id);
    assert.deepEqual(value(name, { projectId: "NH44-B" }), tight);
    assert.deepEqual(value(name, { projectId: "LVR-A" }), first[name]);
    assert.deepEqual(value(name), first[name]);
    const place = (code) =>
      find(read(lakshmi), name).places.find((p) => p.code === code);
    assert.equal(place("NH44-B").own, true);
    assert.equal(place("LVR-A").own, false);
    const back = ask(naveen, name, { follow: true }, "NH44-B");
    decide(lakshmi, back.id);
    decide(suresh, back.id);
    assert.equal(place("NH44-B").own, false);
    assert.deepEqual(value(name, { projectId: "NH44-B" }), first[name]);
    const ims = ask(naveen, "fin.opt.ims_actions", { on: true }, south);
    decide(lakshmi, ims.id);
    decide(suresh, ims.id);
    assert.deepEqual(value("fin.opt.ims_actions", { gstin: south }), { on: true });
    assert.deepEqual(value("fin.opt.ims_actions"), { on: false });
  }));
test("what an option cannot hold is refused", () =>
  inside(() => {
    const no = (name, values, place, status, text) =>
      refuses(() => ask(naveen, name, values, place), status, text);
    no("fin.opt.unknown", { on: true }, null, 422, /Choose an option/);
    no("fin.opt.tally_export", { on: "yes" }, null, 422, /On or Off/);
    no("fin.opt.tally_export", { on: true, rate: 5 }, null, 422, /./);
    no("fin.opt.tally_export", { on: false }, null, 422, /Nothing changes/);
    no("fin.opt.tally_export", { on: true }, "LVR-A", 422, /no value of its own/);
    no("fin.opt.cvr_monthly", { on: false }, south, 422, /no value of its own/);
    no("fin.opt.cvr_monthly", { on: false }, "NO-SUCH", 422, /no value of its own/);
    no("fin.opt.ims_actions", { on: true }, "29AAAAA0000A1Z5", 422, /no value of its own/);
    no("fin.opt.revenue_method", { method: "GUESS" }, null, 422, /list/);
    no("fin.opt.three_way_match", { quantityBp: 10001 }, null, 422, /0 to 100/);
    no("bill.opt.e_invoice", { on: true }, null, 422, /its own page/);
    no("fin.gov.mode", { gstPortal: "LIVE" }, south, 422, /Live opens/);
    // The general way in holds the same rules, and an option has no first day.
    refuses(
      () =>
        createChange(
          now,
          actor(naveen),
          {
            reason: "Later",
            effectiveFrom: "2027-01-01",
            items: [{ kind: "ACCOUNTS_OPTION", key: "fin.opt.tally_export", values: { on: true } }],
          },
          key(),
        ),
      422,
      /counts from its approval/,
    );
  }));
test("a person of one project changes that project only", () =>
  inside(() => {
    db.prepare("DELETE FROM iam_assignments WHERE user_id='CLS:naveen.k' AND project_id IS NOT 'NH44-B'").run();
    const page = read(naveen);
    assert.deepEqual(page.projects.map((p) => p.code), ["NH44-B"]);
    assert.ok(page.options.every((o) => !o.canChange));
    refuses(() => read(naveen, { projectId: "LVR-A" }), 403, /Project access denied/);
    refuses(() => ask(naveen, "fin.opt.cvr_monthly", { on: false }), 403, /Project access denied/);
    refuses(() => ask(naveen, "fin.opt.cvr_monthly", { on: false }, "LVR-A"), 403, /Project access denied/);
    // The general way in does not go round it.
    refuses(
      () =>
        createChange(
          now,
          actor(naveen),
          {
            projectId: "NH44-B",
            reason: "Another project",
            items: [{ kind: "ACCOUNTS_OPTION", key: "fin.opt.cvr_monthly · LVR-A", values: { follow: false, on: false } }],
          },
          key(),
        ),
      403,
      /Project access denied/,
    );
    assert.equal(ask(naveen, "fin.opt.cvr_monthly", { on: false }, "NH44-B").state, "SUBMITTED");
  }));
test("a request sent back is corrected with another value", () =>
  inside(() => {
    const name = "fin.opt.fuel_efficiency_check",
      c = ask(naveen, name, { toleranceBp: 2000 });
    decide(lakshmi, c.id, "return", "Too wide");
    resubmitChange(
      now,
      actor(naveen),
      c.id,
      {
        reason: "A smaller tolerance",
        items: [{ kind: "ACCOUNTS_OPTION", key: name, values: { on: true, toleranceBp: 1200 } }],
      },
      key(),
    );
    decide(lakshmi, c.id);
    decide(suresh, c.id);
    assert.deepEqual(value(name), { on: true, toleranceBp: 1200 });
  }));
// Rates and limits of tax come from the dated masters. A number with a per cent
// sign or a rate beside a tax word in the code of Accounts fails here.
test("no tax figure stands in the code of Accounts", () => {
  const tax = /\b(tds|tcs|gst|cgst|sgst|igst|cess|msme|income[- ]tax|surcharge)\b/i,
    figure = /\b\d+(\.\d+)?\s?%|\b(rate|percent|bp|milli|limit|threshold|paise)\w*\s*[:=]\s*\d+(?!\d*\s*[&|])/i,
    bad = (text) =>
      text
        .split("\n")
        .filter((line) => tax.test(line.replaceAll("_", " ")) && figure.test(line));
  // The scan itself finds what it must find.
  assert.equal(bad("const tdsRate = 0;\nconst tds = 2 % \nx = { gst: 1, rate: 18 }").length, 2);
  const folder = new URL("../src/server/modules/fin/", import.meta.url),
    shared = new URL("../src/shared/finOptions.js", import.meta.url);
  for (const file of readdirSync(folder, { recursive: true }).filter((f) => f.endsWith(".js")))
    assert.deepEqual(bad(readFileSync(new URL(file, folder), "utf8")), [], file);
  assert.deepEqual(bad(readFileSync(shared, "utf8")), []);
});
