// Basic rates by place (ERP-363): the lookup project, city, state, central; the market
// survey; the book beside ours; lead and lift slab by slab; copy to another city; what a
// change moves; the escalation with its label; rights and scope.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import { withBd } from "../src/server/modules/bd/index.js";
import { withEst } from "../src/server/modules/est/index.js";
import { publishRate } from "../src/server/modules/est/library.js";
import { basicImpact } from "../src/server/modules/mdm/basicImpact.js";
import { basicLookup, basicRates } from "../src/server/modules/mdm/basicRates.js";
import { copyPlace, readSheet, releaseSheet, saveSheet } from "../src/server/modules/mdm/basicSheets.js";
import { withMdm } from "../src/server/modules/mdm/index.js";
import { itemExtra, leadWorking, liftWorking, listLeadLift, releaseLeadLift, saveLeadLift } from "../src/server/modules/mdm/leadLift.js";
import { itemRate } from "../src/server/modules/mdm/sorRate.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const day = "2026-12-20",
  lake = "LVR-A",
  deps = withBd(withEst(withMdm({ db, config: { mode: "test", demo: true }, clock: () => Date.parse(day + "T10:00:00+05:30") }))),
  maker = actor("lakshmi.k"),
  s = store(deps, maker),
  bhopal = { state: "MP", city: "Bhopal" },
  key = () => crypto.randomUUID(),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  fails = (status, run, words) =>
    assert.throws(run, (e) => (e.status === status && (!words || e.message.includes(words))) || assert.fail(e.stack));
const sessions = new Map(),
  as = (who) => {
    if (!sessions.has(who)) sessions.set(who, login(who));
    return sessions.get(who);
  };
const decide = (who, id, body = { action: "approve" }) => {
  const flow = workflow(deps),
    { taskId } = flow.protocol(actor(who), { docType: "OWN_RATE", docId: id });
  return flow.transition(actor(who), taskId, "act", body, key());
};
const aside = (run) => {
  db.exec("SAVEPOINT aside");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO aside;RELEASE aside");
  }
};
const line = (code, ratePaise, more = {}) => ({
  code,
  name: code === "CEM43" ? "Cement OPC 43" : code,
  kind: "MATERIAL",
  unit: "bag",
  basis: "QUOTATION",
  source: "Test",
  effective: day,
  ratePaise,
  ...more,
});
const sheet = (place, lines) => saveSheet(deps, maker, { ...place, lines }).id;
const released = (place, lines) => {
  const id = sheet(place, lines);
  releaseSheet(deps, maker, id, key());
  decide("prasad.v", id);
  if (!place.state) decide("anil.m", id);
  return id;
};
const rates = (place, more) => basicRates(deps, maker, { ...place, ...more });
const row = (list, code) => list.rows.find((r) => r.code === code);
const mason = (paise) => line("MASON", paise, { name: "Mason", kind: "LABOUR", unit: "day", basis: "WAGE" });

test("the demo at Bhopal: our rates with their level, beside the book", async () => {
  const get = await as("lakshmi.k"),
    d = rates(bhopal);
  const of = (code) => {
    const r = row(d, code);
    return [r.paise, r.unit, r.levelWord, r.effective, r.stale, r.book?.paise ?? null];
  };
  assert.deepEqual(of("CEM43"), [38500, "bag", "City", "2026-12-02", false, 37200]);
  assert.deepEqual(of("FE500D"), [5840000, "MT", "State", "2026-12-05", false, 6120000]);
  assert.deepEqual(of("SAND"), [145000, "cum", "City", "2026-08-12", true, 138000]);
  assert.deepEqual(of("MASON"), [85000, "day", "City", "2026-10-01", false, 91000]);
  assert.deepEqual(of("BELDAR"), [52000, "day", "City", "2026-10-01", false, 59800]);
  assert.deepEqual(of("EXC-09"), [165000, "hour", "State", "2026-11-20", false, null]);
  assert.deepEqual([d.stale, d.staleEverywhere, d.staleDays], [1, 14, 90]);
  // ₹385.00 is 3.49 % above ₹372.00. The index of Bhopal belongs to another book.
  assert.deepEqual([row(d, "CEM43").book.diffBp, row(d, "CEM43").book.index ?? null], [349, null]);
  // The survey keeps its three quotations.
  assert.deepEqual(row(d, "SAND").quotes.map((x) => [x.paise, !!x.chosen]), [[145000, true], [151000, false], [148500, false]]);
  // A kind and a word narrow the list on the server.
  assert.deepEqual((await get("mdm/resource-rates?level=CITY&state=MP&city=Bhopal&kind=LABOUR")).rows.map((r) => r.code), ["BELDAR", "MASON"]);
  assert.deepEqual((await get("mdm/resource-rates?level=CITY&state=MP&city=bhopal&search=excav")).rows.map((r) => r.code), ["EXC-09"]);
  assert.deepEqual(d.places.map((p) => p.name), ["Madhya Pradesh", "Kurnool", "Bhopal", "Hyderabad"]);
  // Without a place the older register of the project rates answers as before.
  assert.ok((await get("mdm/resource-rates?projectId=" + lake)).columns);
});

test("the lookup takes project, then city, then state, then central, on the date", () => aside(() => {
  const hyderabad = { state: "TS", city: "Hyderabad" },
    at = (q, code = "MASON") => {
      const r = basicLookup(deps, maker, { code, ...q });
      return [r.level, r.rate?.paise ?? null];
    };
  db.prepare("UPDATE proj_projects SET state_code='TS',place='Hyderabad' WHERE code=?").run(lake);
  released({}, [mason(70000)]);
  released({ state: "TS" }, [mason(80000)]);
  // The project has its own rate of a mason; without it the nearest place counts.
  assert.deepEqual(at({ projectId: lake }), ["PROJECT", 95000]);
  assert.deepEqual(at(hyderabad), ["CITY", 95000]);
  assert.deepEqual(at({ state: "TS", city: "Warangal" }), ["STATE", 80000]);
  assert.deepEqual(at({ state: "KA", city: "Mysuru" }), ["CENTRAL", 70000]);
  assert.deepEqual(at({ projectId: lake }, "EXC-09"), ["CITY", 172000]);
  // On an earlier day the newer rates are not there yet.
  assert.deepEqual(at({ ...hyderabad, date: "2026-10-31" }), [null, null]);
  assert.deepEqual(at({ state: "MP", city: "Bhopal", date: "2026-08-13" }, "SAND"), ["CITY", 145000]);
  assert.deepEqual(at({ state: "MP", city: "Bhopal", date: "2026-08-11" }, "SAND"), [null, null]);
  // Every level says what it has.
  const r = basicLookup(deps, maker, { code: "MASON", projectId: lake });
  assert.deepEqual(r.steps.map((x) => [x.word, x.place, x.paise, x.used]), [
    ["Project", lake, 95000, true],
    ["City", "Hyderabad", 95000, false],
    ["State", "Telangana", 80000, false],
    ["Central", "Central", 70000, false],
  ]);
  fails(422, () => basicLookup(deps, maker, {}));
  fails(422, () => basicLookup(deps, maker, { code: "MASON", state: "ZZ" }));
}));

test("a sheet: the survey of three, the checks, the approval and the newest day", () => aside(() => {
  const quotes = [["A", 39000], ["B", 38000], ["C", 40000]].map(([supplier, paise]) => ({ supplier, paise, date: day })),
    survey = (more) => line("CEM43", undefined, { basis: "MARKET_SURVEY", quotes, chosen: 1, ...more });
  for (const bad of [
    line("CEM43", 0),
    line("cem 43", 100),
    line("CEM43", 100, { unit: "MT" }),
    line("CEM43", 100, { kind: "LABOUR" }),
    line("CEM43", 100, { basis: "COPIED" }),
    line("CEM43", 100, { basis: "GUESS" }),
    line("CEM43", 100, { bookItemId: one("SELECT id FROM ra_sor_items WHERE code='5.1.3'").id }),
    survey({ quotes: quotes.slice(1) }),
    survey({ quotes: [quotes[0], quotes[0], quotes[1]] }),
    survey({ quotes: quotes.map((x) => ({ ...x, date: "2026-12-21" })) }),
    survey({ chosen: 3 }),
  ])
    fails(422, () => sheet(bhopal, [bad]));
  fails(422, () => sheet(bhopal, []));
  fails(422, () => sheet(bhopal, [line("CEM43", 100), line("CEM43", 200)]));
  const id = sheet({ state: "MP", city: "bhopal " }, [survey()]);
  // The city keeps the spelling it has, and the chosen quotation gives the rate.
  assert.deepEqual(
    [readSheet(deps, maker, id).place.city, readSheet(deps, maker, id).lines.map((l) => [l.paise, l.now.paise])],
    ["Bhopal", [[38000, 38500]]],
  );
  const other = sheet(bhopal, [line("CEM43", 37000)]);
  // A new code is one thing from its first release on, also between two drafts.
  const tiles = (unit) => sheet(unit === "sqm" ? bhopal : { state: "TS" }, [line("TILE", 90000, { name: "Tiles", unit })]),
    [first, second] = [tiles("sqm"), tiles("nos")];
  releaseSheet(deps, maker, first, key());
  fails(422, () => releaseSheet(deps, maker, second, key()), "another unit");
  releaseSheet(deps, maker, id, key());
  fails(409, () => releaseSheet(deps, maker, other, key()), "waiting");
  // A draft counts nowhere, and nobody releases their own.
  assert.equal(row(rates(bhopal), "CEM43").paise, 38500);
  assert.throws(() => decide("lakshmi.k", id));
  decide("prasad.v", id, { action: "return", remark: "Ask for the delivery to be in the rate" });
  const back = readSheet(deps, maker, id);
  saveSheet(deps, maker, { id, version: back.version, lines: [survey({ chosen: 0 })] });
  fails(409, () => saveSheet(deps, maker, { id, version: back.version, lines: [survey()] }));
  releaseSheet(deps, maker, id, key());
  decide("prasad.v", id);
  assert.deepEqual([row(rates(bhopal), "CEM43").paise, row(rates(bhopal), "CEM43").basis], [39000, "MARKET_SURVEY"]);
  assert.equal(row(rates({ ...bhopal, date: "2026-12-19" }), "CEM43").paise, 38500, "the older day keeps the older rate");
  fails(409, () => saveSheet(deps, maker, { id, version: readSheet(deps, maker, id).version, lines: [survey()] }), "draft");
  // A central sheet has the Commercial Manager as its second step.
  const central = sheet({}, [line("CEM43", 36000)]);
  releaseSheet(deps, maker, central, key());
  decide("prasad.v", central);
  assert.equal(one("SELECT state FROM ra_rate_sheets WHERE id=?", central).state, "SUBMITTED");
  decide("anil.m", central);
  assert.equal(one("SELECT state FROM ra_rate_sheets WHERE id=?", central).state, "APPROVED");
  assert.ok(one("SELECT 1 FROM ntf_approval_alerts WHERE doc_id=?", central));
}));

test("the rates of a city copied to another one as a draft", () => aside(() => {
  const indore = { state: "MP", city: "Indore" },
    { id, lines } = copyPlace(deps, maker, { from: bhopal, to: indore }),
    draft = readSheet(deps, maker, id);
  assert.equal(lines, 6, "the own rates of Bhopal, and not those of the state");
  assert.deepEqual([draft.state, draft.place.city, draft.copiedFrom], ["DRAFT", "Indore", "Bhopal"]);
  const sand = draft.lines.find((l) => l.code === "SAND");
  assert.deepEqual([sand.paise, sand.basis, sand.effective, sand.copied], [145000, "COPIED", day, { city: "Bhopal", day: "2026-08-12" }]);
  assert.equal(row(rates(indore), "SAND"), undefined, "a draft counts nowhere");
  // What differs is changed and says where it comes from; the rest stays copied.
  const body = draft.lines.map((l) => ({ code: l.code, name: l.name, kind: l.kind, unit: l.unit, basis: l.basis, source: l.source, effective: l.effective, ratePaise: l.paise, atSource: l.atSource, bookItemId: l.bookItemId })),
    change = (code, more) => body.map((l) => (l.code === code ? { ...l, ...more } : l));
  fails(422, () => saveSheet(deps, maker, { id, version: draft.version, lines: change("SAND", { ratePaise: 150000 }) }), "comes from");
  saveSheet(deps, maker, { id, version: draft.version, lines: change("SAND", { ratePaise: 150000, basis: "QUOTATION" }) });
  releaseSheet(deps, maker, id, key());
  decide("prasad.v", id);
  assert.deepEqual([row(rates(indore), "SAND").paise, row(rates(indore), "CEM43").paise, row(rates(indore), "FE500D").levelWord], [150000, 38500, "State"]);
  fails(422, () => copyPlace(deps, maker, { from: bhopal, to: { state: "MP", city: "BHOPAL" } }));
  fails(422, () => copyPlace(deps, maker, { from: { state: "KA", city: "Mysuru" }, to: indore }));
}));

test("lead and lift from the slabs, for a unit and for an item", () => {
  // 38 km with 5 in the rate: 33 km at ₹4.20.
  assert.deepEqual(leadWorking(38000, 5000, [{ toM: 50000, paise: 420 }, { toM: null, paise: 380 }]), {
    extraM: 33000,
    parts: [{ metres: 33000, paise: 420, amount: 13860 }],
    paise: 13860,
  });
  // 62 km go through both slabs: 45 km at ₹4.20 and 12 km at ₹3.80.
  assert.deepEqual(leadWorking(62000, 5000, [{ toM: 50000, paise: 420 }, { toM: null, paise: 380 }]).parts.map((p) => [p.metres, p.amount]), [[45000, 18900], [12000, 4560]]);
  assert.equal(leadWorking(4000, 5000, [{ toM: null, paise: 420 }]).paise, 0);
  assert.deepEqual([liftWorking(5, 5, "FLOOR", 1800).paise, liftWorking(8, 5, "FLOOR", 1800).paise, liftWorking(12500, 10000, "METRE", 300).paise], [0, 5400, 750]);
  const d = listLeadLift(deps, maker, bhopal);
  assert.deepEqual(
    d.rows.map((r) => [r.name, r.leadM, r.included, r.extraM, r.paise, r.perMilli]),
    [["Aggregate 20 mm", 22000, 5000, 17000, 7140, 1000], ["Bricks", 14000, 5000, 9000, 315, 100000], ["Sand", 38000, 5000, 33000, 13860, 1000]],
  );
  // At the site the sand costs its rate at the source and its carriage.
  assert.deepEqual(d.rows[2].atSite, { rate: 145000, paise: 158860 });
  assert.deepEqual(d.lifts.map((l) => [l.unit, l.included, l.table.slice(0, 2)]), [["cum", 5, [{ at: 6, paise: 1800 }, { at: 7, paise: 3600 }]]]);
  aside(() => {
    const book = (code) => one("SELECT i.id FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE b.code='CPWD-BASIC' AND i.code=?", code).id,
      body = { kind: "LEAD", ...bhopal, code: "SAND", sourceKind: "QUARRY", leadKm: 38, includedKm: 5, includedBasis: "BOOK", includedNote: "Note 2 of the chapter", effective: day };
    for (const bad of [
      { code: "MASON" },
      { leadKm: 0 },
      { sourceKind: "SHOP" },
      { carriageBasis: "TRANSPORT", slabs: [] },
      { carriageBasis: "TRANSPORT", slabs: [{ toKm: 30, paise: 420 }] },
      { carriageBasis: "TRANSPORT", slabs: [{ toKm: 30, paise: 420 }, { toKm: 20, paise: 400 }, { toKm: null, paise: 300 }] },
      { carriageBasis: "BOOK", slabs: [{ toKm: null, paise: 420 }] },
    ])
      fails(422, () => saveLeadLift(deps, maker, { ...body, carriageBasis: "TRANSPORT", slabs: [{ toKm: null, paise: 420 }], ...bad }));
    // The slabs of the carriage chapter: the rate is the book's, whatever the page sends.
    const { id } = saveLeadLift(deps, maker, { ...body, carriageBasis: "BOOK", slabs: [{ toKm: 20, itemId: book("3.01"), paise: 1 }, { toKm: null, itemId: book("3.02") }] });
    releaseLeadLift(deps, maker, id, key());
    assert.equal(listLeadLift(deps, maker, bhopal).rows[2].paise, 13860, "not released yet");
    decide("prasad.v", id);
    const sand = listLeadLift(deps, maker, bhopal).rows[2];
    assert.deepEqual([sand.paise, sand.parts.map((p) => p.amount), sand.slabs.list[0].item], [460 * 15 + 390 * 18, [6900, 7020], "CPWD-BASIC 2023 3.01"]);
  });
  // One unit of an item: 0.450 cum of sand with 5 % waste, on the eighth floor.
  aside(() => {
    const rateId = publishRate(s, lake, { code: "SAND", name: "Sand", unit: "cum", ratePaise: 145000, sourceKind: "MARKET", source: "Test", region: lake, month: "2026-12" }),
      doc = one("SELECT * FROM est_documents WHERE source_code='RA-0231' AND kind='ANALYSIS' AND state='RELEASED'");
    s.save("est_resources", { project_id: lake, analysis_id: doc.id, rate_id: rateId, label: "Sand", unit: "cum", quantity_milli: 450, waste_pct_milli: 5000, rate_paise: 145000, amount_paise: 68513, resource_type: "MATERIAL" });
    const x = itemExtra(deps, maker, { analysisId: doc.id, ...bhopal, height: "8" }),
      sand = x.rows.find((r) => r.label === "Sand");
    assert.deepEqual([sand.quantityMilli, sand.leadPaise, sand.liftPaise], [473, 6556, 2554]);
    assert.ok(x.rows.every((r) => r.label !== "Mason"));
    assert.equal(x.paise, x.rows.reduce((n, r) => n + r.leadPaise + r.liftPaise, 0));
    fails(422, () => itemExtra(deps, maker, { analysisId: doc.id, ...bhopal, height: "-1" }));
    fails(404, () => itemExtra(deps, maker, { analysisId: "none", ...bhopal }));
  });
});

test("a change runs the impact: own rates, open costings and the tenders it reaches", () => aside(() => {
  db.prepare("UPDATE proj_projects SET state_code='TS',place='Hyderabad' WHERE code=?").run(lake);
  const place = { level: "CITY", state: "TS", city: "Hyderabad" },
    change = (code, paise, unit = "day", p = place) => basicImpact(deps, maker, p, new Map([[code, { rate_paise: paise, unit }]])),
    doc = one("SELECT * FROM est_documents WHERE source_code='RA-0231' AND kind='ANALYSIS' AND state='RELEASED'");
  // The estimates of Lakeview use the mason of the project itself: listed, and not moved.
  const kept = change("MASON", 100000);
  assert.ok(kept.costings.length > 0);
  assert.ok(kept.costings.every((c) => c.keeps && c.differencePaise === 0));
  // Once the library has the wage for the state only, the rate of the city counts.
  db.prepare("UPDATE est_rate_sources SET level='STATE',state_code='TS' WHERE rate_id IN (SELECT id FROM mdm_catalog WHERE code='MASON' AND project_id=?)").run(lake);
  const moved = change("MASON", 100000);
  assert.ok(moved.costings.some((c) => !c.keeps && c.differencePaise > 0));
  assert.equal(moved.totalPaise, moved.costings.reduce((n, c) => n + c.differencePaise, 0));
  assert.deepEqual(change("MASON", 100000, "hour").costings, [], "another unit is never compared");
  // An own rate of the city stands on its analysis: 0.100 day of a mason for one cum.
  const own = (more) => s.save("ra_own_rates", { filed_under: lake, reference: "OWN-" + key().slice(0, 4), level: "CITY", state_code: "TS", city: "Hyderabad", discipline: "CIVIL", description: "RCC M30", unit: "cum", rate_paise: doc.unit_paise, analysis_id: doc.id, effective_from: day, state: "APPROVED", ...more }),
    id = own({});
  own({ state_code: "MP", city: "Bhopal" });
  const [r, ...rest] = change("MASON", 105000).ownRates;
  assert.deepEqual([r.id, rest.length], [id, 0]);
  // ₹100.00 a day more is ₹10.00 in the direct cost, and the add-ons of the analysis on it.
  assert.ok(r.differencePaise > 1000 && r.differencePaise < 1300, String(r.differencePaise));
  // The state does not reach a city with a rate of its own, and reaches the others.
  assert.deepEqual(change("MASON", 105000, "day", { level: "STATE", state: "TS", city: null }).ownRates, []);
  // The open tender at Bhopal, for who may see it.
  const bhopalRate = (who) => basicImpact(deps, actor(who), { level: "CITY", ...bhopal }, new Map([["CEM43", { rate_paise: 40000, unit: "bag" }]])).tenders.map((t) => t.reference);
  assert.deepEqual(bhopalRate("kavitha.j"), ["TDR-0027"]);
  const team = one("SELECT group_concat(u.login) l FROM tdr_team m JOIN tdr_tenders t ON t.id=m.tender_id JOIN iam_users u ON u.id=m.user_id WHERE t.reference='TDR-0027'").l;
  assert.deepEqual(bhopalRate("lakshmi.k"), team.includes("lakshmi.k") ? ["TDR-0027"] : []);
  assert.deepEqual(change("CEM43", 40000, "bag").tenders.map((t) => t.reference).includes("TDR-0027"), false);
}));

test("an older year comes forward by the chosen index and says so", () => {
  const old = one("SELECT i.id,b.code FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE b.code='CPWD-DSR-CIV' AND b.year_label='2021' AND i.code='5.1.3'").id,
    now = one("SELECT id FROM ra_sor_books WHERE code='CPWD-DSR-CIV' AND year_label='2023'").id,
    ask = (escalateBy) => itemRate(deps, maker, old, { date: day, place: "Bhopal", escalateTo: now, escalateBy }),
    r = ask("COST_INDEX");
  assert.deepEqual([r.escalated, r.paise, r.level.year, r.steps.at(-1).kind, r.steps.at(-1).by], [true, 903540, "2023", "ESCALATION", "COST_INDEX"]);
  fails(422, () => ask("PRICE_INDEX"), "No price index");
  fails(422, () => ask("GUESS"));
});

test("rights, other projects, repeated requests and the switches", async () => {
  const get = await as("lakshmi.k"),
    sheetBody = { ...bhopal, lines: [line("CEM43", 39100)] },
    writes = () => one("SELECT count(*) n FROM core_audit").n;
  for (const who of ["kiran.j", "ramesh.p", "prasad.v"]) await as(who);
  const before = writes();
  // A site engineer has no rates, the planner of a project reads and does not write.
  for (const path of ["resource-rates?level=CENTRAL", "resource-rates/lookup?code=MASON&state=MP", "resource-rates/impact?code=CEM43&state=MP&city=Bhopal&paise=1", "resource-rates/book-items?search=cement", "resource-rates/sheets/x", "lead-lift", "lead-lift/item", "lead-lift/carriage-items?search=sand"])
    await (await as("kiran.j"))("mdm/" + path, "GET", undefined, 403);
  for (const [path, body] of [["resource-rates/sheets", sheetBody], ["resource-rates/copy-place", { from: bhopal, to: { state: "MP", city: "Indore" } }], ["resource-rates/sheets/x/release", {}], ["lead-lift", {}], ["lead-lift/x/release", {}]])
    await (await as("ramesh.p"))("mdm/" + path, "POST", body, 403);
  // The rate of a project opens to its own people only.
  await (await as("ramesh.p"))("mdm/resource-rates/lookup?code=MASON&projectId=NH44-B", "GET", undefined, 403);
  assert.equal(writes(), before);
  const k = key(),
    first = await get("mdm/resource-rates/sheets", "POST", sheetBody, 201, k);
  assert.deepEqual(await get("mdm/resource-rates/sheets", "POST", sheetBody, 201, k), first);
  assert.equal(one("SELECT count(*) n FROM ra_resource_rates WHERE rate_paise=39100").n, 1);
  // Only the maker sends it; another person's draft stays closed for changes.
  await (await as("prasad.v"))("mdm/resource-rates/sheets/" + first.id + "/release", "POST", {}, 403);
  const impact = await get("mdm/resource-rates/impact?code=CEM43&state=MP&city=Bhopal&paise=40000");
  assert.deepEqual([impact.oldPaise, impact.newPaise, impact.ownRates], [38500, 40000, []]);
  assert.deepEqual((await get("mdm/resource-rates/book-items?search=sand")).rows.map((r) => r.code), ["1.03"]);
  assert.deepEqual((await get("mdm/lead-lift/carriage-items?search=sand")).rows.map((r) => r.code), ["3.01", "3.02"]);
  // The option switched off: no lead is counted or written, the rates stay.
  aside(() => {
    const change = s.save("bd_changes", { filed_under: lake, reference: "T-1", kind: "OPTION", record_key: "bd.rates.lead_lift", new_value: "false", reason: "Test", state: "APPROVED" });
    s.save("bd_options", { key: "bd.rates.lead_lift", value: "false", reason: "Test", change_id: change });
    const d = listLeadLift(deps, maker, bhopal);
    assert.deepEqual([d.on, d.rows, d.canDraft], [false, [], false]);
    fails(422, () => saveLeadLift(deps, maker, { kind: "LIFT", ...bhopal }), "switched off");
  });
  aside(() => {
    db.prepare("UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.mdm.p0652'").run();
    fails(404, () => rates(bhopal));
  });
});
