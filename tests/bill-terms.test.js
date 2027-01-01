import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { epcContract, testProject } from "./helpers/epcContract.js";
import { seedBillRows } from "../seeds/demo/bill.js";
import { controls, ownFields, promptPages } from "../src/shared/billTerms.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { putTerms } from "../src/server/modules/bill/contractTerms.js";
import { checklist } from "../src/server/modules/bill/checklist.js";
import { contractRules } from "../src/server/modules/bill/options.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { nitClauses, nitPoints } from "../src/server/modules/bill/nitTemplate.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const today = "2026-12-18T05:10:00Z",
  lake = "LVR-A",
  bridge = "NH44-B",
  template = "GOV_EPC_2024",
  deps = withBill({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  contractId = (project) =>
    one("SELECT id FROM proj_contracts WHERE project_id=? AND deleted_at IS NULL", project).id,
  rules = (project) => {
    const g = billScope(deps, actor("harish.n"), project, "bill.home.view", "ff.bill.p2212");
    return { g, ...contractRules(g) };
  },
  act = (who, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: "BILL_TERMS", docId });
    return flow.transition(actor(who), taskId, "act", body, crypto.randomUUID());
  },
  forced = (project) =>
    one(
      "SELECT * FROM bill_contract_terms WHERE contract_id=? AND state='APPROVED' AND deleted_at IS NULL",
      contractId(project),
    );
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const at = (project, more = "") => "bill/terms?contractId=" + contractId(project) + more,
  row = (terms, key) => terms.cards.flatMap((c) => c.rows).find((r) => r.key === key);
test.before(() => {
  advance(Date.parse(today) - clock());
  epcContract({ ...base, clock });
});

test("the demo contracts read their terms from Step 11, and the page says so", async () => {
  const harish = await as("harish.n"),
    { contracts, terms } = await harish(at(lake));
  assert.deepEqual(
    contracts.map((c) => c.projectId),
    [lake, bridge, testProject],
  );
  const shows = (t, key) => {
    const r = row(t, key);
    return [r.value, r.source, r.switch];
  };
  assert.deepEqual(shows(terms, "retentionBp"), [500, "PROJECT", undefined]);
  assert.deepEqual(shows(terms, "minimumPaise"), [500000000, "PROJECT", undefined]);
  assert.deepEqual(shows(terms, "tdsBp"), [200, "PROJECT", true]);
  assert.deepEqual(shows(terms, "cessBp"), [100, "PROJECT", true]);
  assert.deepEqual(shows(terms, "gstTdsBp"), [null, "PROJECT", false]);
  assert.deepEqual(shows(terms, "certifyingChain"), [
    [{ step: "CERTIFIED", by: "Spectrum Consultants (PMC)", word: "certifies" }],
    "HERE",
    undefined,
  ]);
  // Nothing stands in the contract: the company's option counts, and is named.
  assert.deepEqual(shows(terms, "certificationDays"), [15, "SETTINGS", undefined]);
  // Every value of Step 11 is the one of its own record, at its own version.
  const contract = one("SELECT * FROM proj_contracts WHERE id=?", contractId(lake));
  assert.equal(row(terms, "retentionBp").value, contract.retention_bp);
  assert.equal(row(terms, "paymentDays").value, contract.payment_days);
  assert.equal(row(terms, "paymentDays").version, contract.version);
  assert.equal(row(terms, "deviationBp").value, contract.deviation_bp);
  const nh = (await harish(at(bridge))).terms;
  assert.deepEqual(shows(nh, "gstTdsBp"), [200, "PROJECT", true]);
  assert.deepEqual(
    row(nh, "certifyingChain").value.map((r) => r.by + " " + r.word),
    ["AE recommends", "PIU approves"],
  );
  assert.equal(row(nh, "securedBp").value, null);
  // The bills that went out follow the version as signed.
  assert.ok(terms.version.bills.includes("LVR-A/RA-18"));
  assert.ok(!terms.version.bills.includes("LVR-A/RA-19"), "a draft follows no version yet");
  // The clauses of Step 11, each with its control and the prompt that builds it.
  for (const project of [lake, bridge]) {
    const { clauses } = await harish("bill/term-clauses?contractId=" + contractId(project));
    assert.equal(clauses.source, "PROJECT");
    assert.ok(clauses.rows.length >= 12);
    for (const c of clauses.rows) assert.ok(controls[c.control.key] && c.prompts.length, c.title);
    const said = Object.fromEntries(clauses.rows.map((c) => [c.title, c.state]));
    assert.equal(said.Retention, "BUILT_IN");
    assert.equal(said["Secured advance"], project === lake ? "BUILT_IN" : "NOT_IN_CONTRACT");
    // Lakeview withholds no milestone money, NH-44 does.
    assert.equal(said["Milestone terms"], project === lake ? "NOT_IN_CONTRACT" : "BUILT_IN");
  }
});

test("a term that Step 11 holds is refused here when it differs", async () => {
  const harish = await as("harish.n"),
    send = (changes, status, more = {}) =>
      harish("bill/terms", "PUT", { contractId: contractId(testProject), note: "First terms of the contract", changes, ...more }, status),
    before = all("SELECT id FROM bill_contract_terms").length;
  await send({ deviationBp: 2500 }, 422);
  await send({ consumption: null }, 422);
  await send({ minimumPaise: 800000001 }, 422);
  await send({ nothing: 1 }, 422);
  // One part only is the whole contract, so its minimum belongs to Step 11 too.
  const part = one("SELECT id FROM proj_payment_parts WHERE project_id=?", bridge);
  const res = await harish(
    "bill/terms",
    "PUT",
    { contractId: contractId(bridge), newVersion: true, note: "Another minimum", changes: { partMinimum: [{ partId: part.id, paise: 1 }] } },
    422,
  );
  assert.equal(res, undefined);
  assert.equal(all("SELECT id FROM bill_contract_terms").length, before, "a refused call saves nothing");
  assert.throws(
    () =>
      withPut("harish.n", { contractId: contractId(testProject), note: "First terms", changes: { retentionBp: 1000 } }),
    { status: 422, message: "Change it in the contract terms of the project, Step 11" },
  );
  // The checks of the values that stand here.
  for (const changes of [
    { cutOffDay: 32 },
    { certificationDays: 0 },
    { certificationDays: 1.5 },
    { sacCode: "1234" },
    { stagePartClaim: "yes" },
    { registersRule: "SOMETIMES" },
    { checkShare: { JE: 100 } },
    { certifyingChain: [{ by: "AE", word: "signs" }] },
    { certifyingChain: [{ by: "", word: "approves" }] },
    { certifyingChain: [{ by: "AE", word: "approves", partId: part.id }] },
    { priceComponents: [{ name: "Steel", bp: 6000 }, { name: "Cement", bp: 4001 }] },
    { priceComponents: [{ name: "Steel", bp: 60 }, { name: "steel", bp: 40 }] },
  ])
    await send(changes, 422);
  assert.equal(all("SELECT id FROM bill_contract_terms").length, before);
});
function withPut(who, body) {
  return putTerms(deps, { actor: actor(who), body }, crypto.randomUUID());
}

test("the NIT template shows first, then loads into the test contract", async () => {
  const harish = await as("harish.n"),
    id = contractId(testProject),
    parts = Object.fromEntries(
      all("SELECT id,name FROM proj_payment_parts WHERE project_id=? ORDER BY ordinal", testProject).map((p) => [
        p.name === "Civil works" ? "MAJOR" : "MINOR",
        p.id,
      ]),
    ),
    load = (more, status) =>
      harish("bill/terms/load-template", "POST", { contractId: id, template, parts, ...more }, status),
    count = () => all("SELECT id FROM bill_contract_terms WHERE contract_id=?", id).length;
  const { plan, id: none } = await load({});
  assert.equal(none, undefined);
  assert.equal(count(), 0, "the first call only shows");
  assert.equal(plan.clauses.length, 17);
  assert.ok(plan.terms.every((t) => t.state === "FILL"));
  // The figures of the NIT that Step 11 holds stand in this contract already,
  // but for the ones that Step 11 says otherwise.
  assert.deepEqual(
    plan.project.filter((t) => t.state !== "SAME").map((t) => t.key),
    [],
  );
  await load({ template: "OTHER" }, 422);
  await load({ parts: { MAJOR: parts.MAJOR, MINOR: parts.MAJOR } }, 422);
  // Without the parts the minimum of each part cannot be filled.
  const bare = await load({ parts: {} });
  assert.equal(bare.plan.terms.find((t) => t.key === "partMinimum").state, "NEEDS_PARTS");
  const loaded = await load({ confirm: true });
  assert.ok(loaded.id);
  await load({ confirm: true }, 409);
  const { terms } = await harish(at(testProject));
  assert.equal(terms.version.state, "DRAFT");
  const value = (key) => row(terms, key).value;
  assert.deepEqual(
    value("partMinimum").map((r) => [r.part, r.paise]),
    [
      ["Civil works", 800000000],
      ["E&M works", 300000000],
    ],
  );
  assert.deepEqual(
    value("priceComponents").map((r) => [r.name, r.bp]),
    [
      ["Cement", 1000],
      ["Labour", 2500],
      ["Other materials", 3000],
      ["Diesel", 0],
      ["Steel", 3500],
    ],
  );
  assert.equal(value("priceComponents").reduce((n, r) => n + r.bp, 0), 10000);
  assert.equal(value("registersRule"), "ALTERNATE");
  assert.equal(value("labourDocuments"), true);
  assert.equal(value("stagePartClaim"), true);
  assert.equal(value("mobilisationBp"), null);
  assert.equal(value("securedBp"), null);
  assert.equal(value("certifyingChain").length, 2);
  const { clauses } = await harish("bill/term-clauses?contractId=" + id),
    find = (name) => clauses.rows.find((c) => [c.no, c.title].includes(name));
  assert.equal(clauses.source, "HERE");
  assert.deepEqual(
    clauses.rows.map((c) => [c.no, c.title, c.rule]),
    nitClauses.map((c) => [c.no, c.title, c.rule]),
  );
  // No title is made up: a clause that the NIT gives by number has none.
  for (const c of clauses.rows) {
    assert.equal(c.title === null, /^Clause/.test(c.no));
    assert.ok(controls[c.control.key], c.no);
    assert.ok(c.prompts.length && c.prompts.every((p) => /^ERP-\d{3}$/.test(p.serial)));
    assert.ok(c.evidence);
  }
  assert.equal(find("Clause 7A").state, "BUILT_IN");
  assert.equal(find("Clause 7A").control.kind, "GATE");
  assert.equal(find("Mobilisation and secured advance").state, "NOT_IN_CONTRACT");
  assert.equal(find("Clause 10B(ii), 10B(iii)").state, "NOT_IN_CONTRACT");
  // The open questions are points of Step 11, not terms.
  const saved = JSON.parse(one("SELECT terms FROM proj_contracts WHERE id=?", id).terms);
  assert.deepEqual(
    saved["Points to raise"],
    nitPoints.map((item) => ({ item, Status: "Open" })),
  );
  assert.equal(saved["Secured advance"], "Not in contract");
  assert.equal(
    one(
      "SELECT count(*) n FROM proj_clauses WHERE project_id=? AND title='Points to raise' AND deleted_at IS NULL",
      testProject,
    ).n,
    1,
  );
  // A title from the contract text is entered once.
  const first = find("Clause 7A").id,
    titled = (title, status) =>
      harish("bill/terms", "PUT", { contractId: id, titles: [{ id: first, title }] }, status);
  await titled("Labour licence and registrations");
  await titled("Another title", 409);
});

test("a version goes through the protocol, and a version in force never changes", async () => {
  const harish = await as("harish.n"),
    id = contractId(testProject),
    { terms } = await harish(at(testProject)),
    draft = terms.version;
  // Nothing of a draft counts yet.
  assert.equal(rules(testProject).terms.labourDocuments, false);
  await harish("bill/terms", "PUT", { contractId: id, rowVersion: draft.rowVersion - 1, changes: { cutOffDay: 25 } }, 409);
  const sent = await harish("bill/terms", "PUT", { contractId: id, changes: { cutOffDay: 25, certificationDays: 21 }, submit: true });
  assert.equal(sent.version.state, "SUBMITTED");
  await harish("bill/terms", "PUT", { contractId: id, changes: { cutOffDay: 20 } }, 409);
  await harish("bill/terms/load-template", "POST", { contractId: id, template }, 409);
  assert.throws(() => act("harish.n", draft.id), { status: 403 });
  assert.throws(() => act("mahesh.r", draft.id), { status: 403 });
  // No bill yet: the Project Manager decides alone.
  assert.equal(act("venkat.s", draft.id).status, "APPROVED");
  const now = rules(testProject);
  assert.equal(now.terms.labourDocuments, true);
  assert.equal(now.terms.certificationDays, 21);
  assert.equal(now.opt("stage_part_claim"), true);
  // The gate of clause 7 follows the part of the bill.
  const [civil, em] = all("SELECT id FROM proj_payment_parts WHERE project_id=? ORDER BY ordinal", testProject),
    word = (part, paise) =>
      checklist(now.g, now, { gross_paise: paise, billing_part_id: part, bill_kind_detail: "STAGE" })
        .find((l) => l.key === "MIN_INTERIM_BILL").word;
  assert.equal(word(civil.id, 799999999), "MISSING");
  assert.equal(word(civil.id, 800000000), "DONE");
  assert.equal(word(em.id, 299999999), "MISSING");
  assert.equal(word(em.id, 300000000), "DONE");
  assert.equal(word(null, 799999999), "MISSING");
  // Clause 7A stops a bill until the documents are with the client.
  assert.equal(
    checklist(now.g, now, { gross_paise: 1, billing_part_id: null, bill_kind_detail: "RA" })
      .find((l) => l.key === "LABOUR_DOCUMENTS").word,
    "MISSING",
  );
  await harish("bill/terms", "PUT", { contractId: id, note: "A later cut-off day", changes: { cutOffDay: 20 } }, 409);
  assert.equal(forced(testProject).cut_off_day, 25);
});

test("a term that a bill followed changes only with a new version, and two people decide", async () => {
  const harish = await as("harish.n"),
    id = contractId(lake),
    put = (body, status) => harish("bill/terms", "PUT", { contractId: id, ...body }, status),
    signed = forced(lake),
    bill = one("SELECT * FROM bill_bills WHERE reference='LVR-A/RA-18'");
  assert.equal(bill.terms_id, signed.id);
  assert.throws(
    () => withPut("harish.n", { contractId: id, note: "Client letter 14", changes: { certificationDays: 21 } }),
    { status: 409, message: /^Bill LVR-A\/RA-\d+ follows these terms\. A change needs a new version$/ },
  );
  await put({ newVersion: true, changes: { certificationDays: 21 } }, 422);
  const key = crypto.randomUUID(),
    body = { contractId: id, newVersion: true, note: "Client letter 14 of 10 Dec 2026", changes: { certificationDays: 21 } },
    draft = await harish("bill/terms", "PUT", body, 200, key),
    again = await harish("bill/terms", "PUT", body, 200, key);
  assert.deepEqual(again, draft, "the same request is one version");
  assert.equal(draft.version.number, 2);
  // The new version keeps what did not change, and says which version each value came with.
  assert.equal(row(draft, "certificationDays").version, 1);
  assert.equal(row(draft, "certificationDays").before, null);
  assert.equal(row(draft, "certifyingChain").version, 0);
  assert.equal(draft.values.registersRule, "ALTERNATE");
  assert.equal(rules(lake).terms.certificationDays, null);
  // Not the same words again.
  await put({ changes: { certificationDays: null }, submit: true }, 422);
  await put({ changes: { certificationDays: 21 }, submit: true });
  assert.equal(act("ramesh.p", draft.version.id).status, "SUBMITTED");
  const back = act("mahesh.r", draft.version.id, { action: "return", comment: "Name the clause" });
  assert.equal(back.status, "RETURNED");
  await put({ drop: true }, 409);
  await put({ note: "Clause 7 of the contract, client letter 14", submit: true });
  act("ramesh.p", draft.version.id);
  assert.equal(act("mahesh.r", draft.version.id).status, "APPROVED");
  assert.equal(forced(lake).id, draft.version.id);
  assert.equal(one("SELECT state FROM bill_contract_terms WHERE id=?", signed.id).state, "SUPERSEDED");
  assert.equal(rules(lake).terms.certificationDays, 21);
  // The bill that went out keeps its version and its figures.
  assert.deepEqual(one("SELECT * FROM bill_bills WHERE id=?", bill.id), bill);
  const old = (await harish(at(lake, "&id=" + signed.id))).terms;
  assert.equal(old.version.number, 1);
  assert.equal(row(old, "certificationDays").source, "SETTINGS");
  assert.ok(
    one("SELECT count(*) n FROM core_audit WHERE record_id=? AND entity='bill_contract_terms'", draft.version.id).n >= 4,
  );
});

test("the template keeps what a bill followed", async () => {
  const harish = await as("harish.n"),
    { plan } = await harish("bill/terms/load-template", "POST", { contractId: contractId(bridge), template }),
    state = Object.fromEntries(plan.terms.map((t) => [t.key, t.state]));
  // NH-44 has a chain and says that a stage is claimed only in full.
  assert.equal(state.certifyingChain, "KEPT");
  assert.equal(state.stagePartClaim, "KEPT");
  assert.equal(state.registersRule, "FILL");
  assert.equal(state.partMinimum, "NEEDS_PARTS");
  const differs = plan.project.filter((t) => t.state === "DIFFERS").map((t) => t.key);
  assert.ok(differs.includes("deviationBp") && differs.includes("performanceGuaranteeBp"));
  const loaded = await harish("bill/terms/load-template", "POST", { contractId: contractId(bridge), template, confirm: true }),
    { terms } = await harish(at(bridge, "&id=" + loaded.id));
  assert.deepEqual(row(terms, "certifyingChain").value.map((r) => r.by), ["AE", "PIU"]);
  assert.equal(row(terms, "stagePartClaim").value, false);
  assert.equal(row(terms, "deviationBp").value, 1000);
  // A draft can be dropped, and the version in force stays as it was.
  const { version } = await harish("bill/terms", "PUT", { contractId: contractId(bridge), drop: true });
  assert.equal(version.state, "APPROVED");
  assert.equal(version.number, 1);
  await harish("bill/terms", "PUT", { contractId: contractId(bridge), drop: true }, 409);
});

test("the Project Manager's own change goes to the Project Director, and a paper taken back can go again", async () => {
  const venkat = await as("venkat.s"),
    id = contractId(testProject),
    first = await venkat("bill/terms", "PUT", {
      contractId: id, newVersion: true, note: "Cut-off as in the minutes", changes: { cutOffDay: 31 }, submit: true,
    });
  const protocol = workflow(deps).protocol(actor("venkat.s"), { docType: "BILL_TERMS", docId: first.version.id });
  assert.equal(protocol.canWithdraw, true);
  workflow(deps).transition(actor("venkat.s"), protocol.instanceId, "withdraw", {}, crypto.randomUUID());
  const { terms } = await venkat(at(testProject));
  assert.equal(terms.version.state, "APPROVED");
  const next = terms.versions[0];
  assert.deepEqual([next.state, next.number], ["DRAFT", first.version.number]);
  await venkat("bill/terms", "PUT", { contractId: id, submit: true });
  assert.equal(act("mahesh.r", next.id).status, "APPROVED");
  assert.equal(forced(testProject).cut_off_day, 31);
  assert.equal(
    all("SELECT id FROM bill_term_clauses WHERE terms_id=? AND deleted_at IS NULL", next.id).length,
    17,
    "the clauses go with the version",
  );
});

test("the clauses of a draft can be changed, added and taken out", async () => {
  const harish = await as("harish.n"),
    id = contractId(testProject),
    body = { contractId: id, newVersion: true, note: "Clauses after the pre-bid answers" },
    { clauses } = await harish("bill/term-clauses?contractId=" + id),
    seven = clauses.rows.find((c) => c.no === "Clause 7");
  await harish("bill/terms", "PUT", { ...body, clauses: [{ no: "Clause 9", rule: "Something", control: "OTHER" }] }, 422);
  await harish("bill/terms", "PUT", { ...body, clauses: [{ no: "", title: "", rule: "Something", control: "BY_HAND" }] }, 422);
  // A row of the version in force is not a row of the new one.
  await harish("bill/terms", "PUT", { ...body, clauses: [{ id: seven.id, remove: true }] }, 422);
  const draft = await harish("bill/terms", "PUT", {
      ...body,
      clauses: [{ no: "Clause 9", title: "Payment of the final bill", rule: "Final bill within three months of completion", control: "BY_HAND" }],
    }),
    rowsOf = async () =>
      (await harish("bill/term-clauses?contractId=" + id + "&id=" + draft.version.id)).clauses.rows,
    added = (await rowsOf()).at(-1);
  assert.deepEqual([added.no, added.state, added.control.kind], ["Clause 9", "MANUAL_CHECK", "MANUAL"]);
  await harish("bill/terms", "PUT", { contractId: id, clauses: [{ id: added.id, remove: true }] });
  assert.equal((await rowsOf()).length, 17);
  await harish("bill/terms", "PUT", { contractId: id, drop: true });
});

test("rights: who reads, who changes, and only in the own project", async () => {
  const id = contractId(lake),
    change = { contractId: id, newVersion: true, note: "Not allowed here", changes: { cutOffDay: 5 } },
    before = all("SELECT id FROM bill_contract_terms").length;
  // The Quantity Surveyor of Lakeview reads, and changes nothing.
  const pavan = await as("pavan.r");
  assert.equal((await pavan(at(lake))).terms.canEdit, false);
  await pavan("bill/terms", "PUT", change, 403);
  await pavan("bill/terms/load-template", "POST", { contractId: id, template }, 403);
  // The Project Manager of the bridge has nothing to do with Lakeview.
  const venkat = await as("venkat.s");
  for (const path of ["bill/terms", "bill/term-clauses"])
    await venkat(path + "?contractId=" + id, "GET", undefined, 403);
  await venkat("bill/terms", "PUT", change, 403);
  assert.ok((await venkat("bill/terms")).contracts.every((c) => c.projectId !== lake));
  // Without the right nothing is told, with an id or without one.
  const store = await as("raju.k");
  for (const path of ["bill/terms", "bill/term-clauses", "bill/terms?contractId=" + id, "bill/terms?contractId=nobody"])
    await store(path, "GET", undefined, 403);
  assert.equal(all("SELECT id FROM bill_contract_terms").length, before);
  // A change that a phone kept while it was offline is refused.
  await (await as("harish.n"))("bill/terms", "PUT", { ...change, queuedAt: today }, 409);
});

test("every field has a card and a kind, every control a prompt, and the seed adds nothing again", () => {
  for (const f of ownFields) assert.ok(f.card && f.kind && f.label, f.key);
  for (const [key, c] of Object.entries(controls))
    assert.ok(c.prompts.length && c.evidence && c.note, key);
  for (const path of Object.values(promptPages)) assert.match(path, /^\/bill\//);
  const count = () => one("SELECT total_changes() n").n,
    start = count();
  seedBillRows(db, { demo: true, mode: "test" });
  assert.equal(count(), start);
});
