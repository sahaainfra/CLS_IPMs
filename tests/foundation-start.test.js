import { numberSeries } from "../seeds/demo/numbering.js";
import { numberingFeature } from "../src/client/modules/core/index.js";
import { filePage } from "../src/client/modules/files/index.js";
import { revisionPage } from "../src/client/modules/revisions/index.js";
import { workflowPage } from "../src/client/modules/workflow/index.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync } from "node:fs";
import { once } from "node:events";
import { loadConfig } from "../src/server/platform/config/index.js";
import {
  openDatabase,
  migrateUp,
  migrateDown,
  migrationCount,
} from "../src/server/platform/db/index.js";
import { createApp } from "../src/server/app.js";
import { homeFeature } from "../src/client/modules/ui/home/homeConfig.js";
import { flags, isEnabled } from "../src/server/modules/core/flags.js";
import { loadDemo } from "./helpers/seeded.js";
import { seedDemo } from "../seeds/demo/index.js";
import { core } from "../src/client/modules/core/index.js";
import { iam } from "../src/client/modules/iam/index.js";
import { hr } from "../src/client/modules/hr/index.js";
import {
  roles,
  modules as homeModules,
  paths as homePaths,
} from "../src/client/modules/ui/home/homeConfig.js";
const migrationFiles = readdirSync(
  new URL("../migrations/", import.meta.url),
).filter((file) => file.endsWith(".up.sql")).length;
function setup(t) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  const config = loadConfig({
    NODE_ENV: "test",
    ERP_DEMO_SEED: "true",
    DEMO_PASSWORD: randomBytes(16).toString("hex"),
  });
  return { db, config };
}
async function api(t, deps) {
  const server = createApp(deps).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return (path, opts = {}) =>
    fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      opts,
    );
}
test("every home module keeps its own path and icon", () => {
  assert.equal(homeModules.length, homePaths.length);
  assert.ok(homeModules.every((m) => m.Icon && m.permission));
  assert.deepEqual(
    homeModules
      .filter((m) => ["Payroll", "Approvals and tasks", "Test tools"].includes(m.name))
      .map((m) => m.path),
    ["/payroll", "/work", "/console"],
  );
});
// The database with the first migration alone, after every other one was undone.
let firstAlone;
test("fresh migration, no-op second pass, down and up", (t) => {
  const { db } = setup(t);
  assert.equal(migrateUp(db).length, migrationFiles);
  assert.deepEqual(migrateUp(db), []);
  assert.equal(migrationCount(db), migrationFiles);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  while (migrationCount(db) > 1) migrateDown(db);
  assert.equal(
    db.prepare("SELECT count(*) n FROM core_feature_flags").get().n,
    0,
  );
  firstAlone = db.serialize();
  migrateDown(db);
  assert.equal(migrationCount(db), 0);
  assert.equal(migrateUp(db).length, migrationFiles);
});
test("flag migration preserves existing overrides and rolls back its own rows only", (t) => {
  const { db } = setup(t);
  if (firstAlone) db.deserialize(firstAlone);
  else {
    migrateUp(db);
    while (migrationCount(db) > 1) migrateDown(db);
  }
  assert.equal(migrationCount(db), 1);
  db.prepare(
    "INSERT INTO core_feature_flags(id,flag,scope,target,enabled,created_at,created_by,updated_at,updated_by) VALUES('existing',?,'environment','development',0,'2026-01-01','operator','2026-01-01','operator')",
  ).run(flags[0]);
  migrateUp(db);
  assert.equal(isEnabled(db, flags[0], "development"), false);
  while (migrationCount(db) > 1) migrateDown(db);
  assert.deepEqual(
    db
      .prepare("SELECT id FROM core_feature_flags")
      .all()
      .map((r) => r.id),
    ["existing"],
  );
});
test("all implemented gates match environment policy and pilots stay off", (t) => {
  const { db } = setup(t);
  migrateUp(db);
  const used = new Set(
    [
      ...core,
      ...iam,
      {flag:"ff.core.calendar"},{flag:"ff.core.p0104"},{flag:"ff.core.theme"},{flag:"ff.core.print_documents"},{flag:"ff.core.signatures"},
      {flag:"ff.ops.super"},{flag:"ff.ops.project_backup"},
      {flag:"ff.hr.p0702"},
      {flag:"ff.ui.p0313"},
      ...hr,
      {flag:"ff.pay.p2402"}, {flag:"ff.mdm.register"}, {flag:"ff.rmc.p2002"},{flag:"ff.rmc.p2003"},{flag:"ff.rmc.p2004"},{flag:"ff.rmc.p2005"}, {flag:"ff.rmc.register"}, {flag:"ff.plant.register"},
      {flag:"ff.hse.p1905"},{flag:"ff.est.register"},{flag:"ff.est.p0901"},{flag:"ff.est.p0902"},{flag:"ff.est.p0903"},
      {flag:"ff.proc.p1501"},{flag:"ff.proc.p1502"},{flag:"ff.proc.p1503"},{flag:"ff.proc.p1504"},{flag:"ff.proc.p1505"},{flag:"ff.proc.p1513"},{flag:"ff.inv.p1601"},{flag:"ff.inv.p1602"},{flag:"ff.inv.p1603"},{flag:"ff.inv.p1604"},{flag:"ff.inv.p1605"},{flag:"ff.inv.p1606"},{flag:"ff.inv.p1607"},{flag:"ff.inv.p1608"},{flag:"ff.inv.p1609"},{flag:"ff.inv.p1610"},
      {flag:"ff.ctr.p1701"},{flag:"ff.ctr.p1702"},{flag:"ff.ctr.p1703"},{flag:"ff.ctr.p1704"},{flag:"ff.ctr.p1705"},{flag:"ff.ctr.p1706"},{flag:"ff.ctr.p1707"},{flag:"ff.ctr.p1708"},{flag:"ff.ctr.p1709"},{flag:"ff.ctr.p1710"},{flag:"ff.ctr.p1711"},{flag:"ff.ctr.p1712"},{flag:"ff.ctr.p1713"},{flag:"ff.ctr.p1714"},{flag:"ff.ctr.p1715"},{flag:"ff.ctr.p1716"},{flag:"ff.ctr.p1717"},{flag:"ff.ctr.p1718"},
      {flag:"ff.engg.p1101"},{flag:"ff.engg.p1102"},{flag:"ff.engg.p1103"},{flag:"ff.engg.p1104"},{flag:"ff.engg.p1105"},{flag:"ff.engg.p1801"},{flag:"ff.engg.p1802"},{flag:"ff.engg.p1803"},{flag:"ff.engg.p1804"},{flag:"ff.engg.p1805"},{flag:"ff.engg.p1806"},{flag:"ff.engg.p1807"},{flag:"ff.engg.p1808"},{flag:"ff.engg.p1809"},
      {flag:"ff.site.p1901"},{flag:"ff.site.p1902"},{flag:"ff.site.p1903"},{flag:"ff.site.p1904"},{flag:"ff.site.p1905"},{flag:"ff.site.p1906"},{flag:"ff.site.p1907"},{flag:"ff.site.p1908"},{flag:"ff.site.p1909"},{flag:"ff.site.p1910"},{flag:"ff.site.p1911"},{flag:"ff.site.p0524"},
      ...Array.from({ length: 26 }, (_, i) => ({ flag: "ff.bill.p" + (2210 + i) })),
      // The QS dashboard of ERP-131.
      { flag: "ff.bill.p2236" },
      ...Array.from({ length: 44 }, (_, i) => ({ flag: "ff.fin.p" + (2316 + i) })),
      {flag:"ff.bd.p0801"},{flag:"ff.bd.p0802"},{flag:"ff.bd.p0803"},{flag:"ff.bd.p0850"},
      {flag:"ff.mdm.p0650"},
      {flag:"ff.mdm.p0651"},
      {flag:"ff.mdm.p0652"},
      {flag:"ff.bd.p0852"},
      {flag:"ff.bd.p0801"},{flag:"ff.bd.p0802"},{flag:"ff.bd.p0803"},{flag:"ff.bd.p0850"},{flag:"ff.shut.p0519"},
      {flag:"ff.bim.p3101"},
      ...Array.from({ length: 14 }, (_, i) => ({ flag: "ff.qa.p" + (2001 + i) })),
      ...Array.from({ length: 15 }, (_, i) => ({ flag: "ff.hse.p" + (2101 + i) })),
      {flag:"ff.plan.p1301"},{flag:"ff.plan.p1302"},{flag:"ff.plan.p1303"},{flag:"ff.plan.p1304"},{flag:"ff.plan.p1305"},{flag:"ff.bud.p1201"},{flag:"ff.bud.p1202"},{flag:"ff.bud.p1203"},{flag:"ff.bud.p1204"},{flag:"ff.proj.p1004"},{flag:"ff.proj.boq"},{flag:"ff.proj.coordination"},{flag:"ff.ctr.p2101"},{flag:"ff.ctr.p2102"},{flag:"ff.proj.field"},{flag:"ff.proj.p1001"},
      {flag:"ff.plant.p1701"}, {flag:"ff.plant.p1702"}, {flag:"ff.plant.p1703"}, {flag:"ff.plant.p1704"}, {flag:"ff.plant.p1705"}, {flag:"ff.plant.p1706"}, {flag:"ff.plant.p1707"},{flag:"ff.plant.p1709"},{flag:"ff.plant.p1710"},
      {flag:"ff.mdm.p0603"}, {flag:"ff.mdm.p0606"},
      {flag:"ff.fin.p2304"},{flag:"ff.fin.p2307"},{flag:"ff.fin.p2302"},{flag:"ff.mdm.p0605"},
      {flag:"ff.mdm.p0602"},
      { flag: "ff.pay.p0801" },
      { flag: "ff.pay.pack59" },
      { flag: "ff.mdm.p16608" },
      {flag:"ff.ui.p0311"},{flag:"ff.ui.p0312"},
      workflowPage,
      revisionPage,
      filePage,
      numberingFeature,
      { flag: "ff.core.setup" },
      { flag: "ff.core.words1" },
      { flag: "ff.core.words2" },
      homeFeature,
    ]
      .map((r) => r.flag)
      .filter(Boolean)
      .concat(roles.flat().filter((k) => k.startsWith("ff."))),
  );
  assert.deepEqual(new Set(flags), used);
  for (const env of ["development", "test", "production", "staging"]) {
    for (const flag of flags)
      assert.equal(
        isEnabled(db, flag, env),
        ["development", "test"].includes(env),
      );
    assert.equal(isEnabled(db, "ff.hr.pack1", env), false);
  }
});
test("seed refusal, audit and repeatability", (t) => {
  const { db, config } = setup(t);
  migrateUp(db);
  for (const mode of ["production", "staging"])
    assert.throws(() => loadConfig({ NODE_ENV: mode, ERP_DEMO_SEED: "true" }));
  assert.throws(() => seedDemo(db, loadConfig({ ERP_DEMO_SEED: "false" })));
  assert.throws(() => seedDemo(db, { ...config, password: undefined }));
  assert.ok(seedDemo(db, config) > 0);
  assert.equal(seedDemo(db, config), 0);
  assert.equal(
    db.prepare("SELECT count(*) n FROM core_demo_records").get().n,
    4,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_audit WHERE entity='core_feature_flags'",
      )
      .get().n,
    flags.length+1,
  );
  for (const [entity, count] of [
    ["core_word_editors", 2],
    ["core_word_changes", 6],
    ["core_word_reviews", 40],
  ]) {
    assert.equal(
      db.prepare("SELECT count(*) n FROM core_audit WHERE entity=?").get(entity).n,
      count,
      entity,
    );
  }
  for (const key of flags) {
    assert.ok(isEnabled(db, key, "development", "CLS"));
    assert.ok(!isEnabled(db, key, "production", "CLS"));
  }
  assert.equal(
    db.prepare("SELECT count(*) n FROM core_audit").get().n,
    115 + // The book of basic rates, the basic rates of three cities and a state, lead and lift, with their approvals and alerts (ERP-363)
    78 + // Four daily measurement sheets with their rows, photos, numbers and seven decisions, and four rows that wait for their inspection (ERP-095, ERP-103)
    59 + // The chapters and headings of the schedules, correction slip 3 with its approvals and alert, and the cost index of the older year
    19 + // WOP-0002 amendment, revision snapshots, budget checks and workflow decisions
    19 + // Two work orders, terms, numbers, gate results and four approval decisions
    75 + // BOQ breakdown, two work RFQs, quotations, choices, numbers, workflow and final alert
    2 + 6 + 40 + // Named word reviewers, change history and demo word checks
    4 + 4 + 1 + // Two word approval flows, work items and the final approval alert
    117 + // Shuttering: five items, six places, seven components with five drawing links, two sets, fourteen movements with their pieces, four photos, numbers, three approvals and one posting
    26 + // A return and a repair of shuttering, and the hire bill of November with its lines (ERP-390)
    4 + // Two November subcontractor ratings and two daily site observations
    222 + // Tax papers of seven suppliers, three bank accounts, a lower deduction certificate and their approvals, and the partner master of eight subcontractors
    510 + // Eight subcontractor profiles, proof uploads and links, master checks, numbers, approvals and hold notices
    284 + // Twelve drawings of two projects with their revisions, links, releases, transmittals, copies, queries, submittals, use log and two options
    26 + // The elements of two drawings: eight footings, six piers on two revisions, and the six that closed with the older one
    192 + // Their approvals, alerts, numbers and files, four people and three consultants
    122 + // The twelve letters of the design submittals, their approvals and answers, and three stamped sheets
    3 + // The tax numbers of the three consultants
    195 + // Harish N, the bills of both projects with their lines, entries, certificates, receipts, registers and guarantees, and their numbers and files
    2 + // The bank of the two performance guarantees (ERP-140)
    167 + // Two BIM models of Lakeview with their files, checks, release and options, and the sample BOQ part of 20 items
    166 + // Two quantity surveyors, seven partners, two WBS codes, five budget lines, three subcontractors and the three work orders placed before the ERP with their approvals and commitments
    8 + // The material reconciliation of the cement and the steel
    33 + // A gate pass and the site transfer of cement, with their approvals, stock, photo, lots and posting
    26 + // The scrap of two slabs, and a count of the yard with its photo, adjustment and approval
    4 + // Four more minimum stock levels
    35 + // The December steel plan, two site requisitions with their approvals and one allocation
    1105 + // Sixty-six issue slips with their lines, stock, numbers and confirmations, the three requisitions of the steel, and the dip and diesel entry of 17 Dec
    59 + // Three goods receipts, two challan photos, their checks, stock, cost and postings, and the test mark of the materials
    69 + // Two storekeepers, their stores, item units, the bags in a tonne of cement and the stock before the ERP with its approvals
    65 + // Two project states, one site, six company holidays through approval, their news to each person and two counted leaves
    2 + // Backup schedule of each project
    2 + // The safety engineer who answers in the no-dues, and the role
    334 + // The clause library in three versions, its six templates, the terms of the demo orders and requests, one own clause and the acceptance of one vendor
    90 + // Four service engineer visits, their photos, approvals, parts and tasks
    46 + // Three service bills, their papers and approvals, and the call authorisation of EX-4
    415 + // Closed years, the finance template and masters, six change requests, the revision stamp of eleven approved records and the NH-44 cost code revision
    11 + // Planning resources
    297 + // Three buyers, five item categories in each project, ten vendors, three budget lines and the two orders placed before the ERP
    46 + // Two purchase plans, their nine lines, lead days and approvals, and two budget lines
    87 + // Six indents, a split, eleven decisions, their numbers and three commitments
    57 + // Three requests for quotation, their lines, vendors, seven quotations and numbers
    94 + // The indent and request of November and four comparative statements with their decisions
    10 + // The switch of the signatures, two kept signatures and the seven that they placed
    77 + // Three purchase orders with their terms, deliveries, decisions, numbers and what they took
    38 + // A service order and a hire order with their decisions, numbers, plan line and commitment
    23 + // The first approvals of three orders as Rev 0, two reasons, and Rev 1 of PO-0398 with its lines, decision and plan line
    5 + // Three calls to vendors and the two loads that came
    570 + // Billing schedules, stage evidence, certified openings, cash and approval history
    11 + // Three recorded receipts, three activation links and five queued advance and recovery postings
    320 + // Contract setup, extensions register, site layers, approved partners and mapped lines
    84 + // Project contacts, meetings, actions, risk reviews, workflow and BOQ locations
    108 + // Project setup, assignments, BOQ lines and approval history
    3 + // ERP-103: the Construction Manager is told of two urgent requests, and one of them is decided
    23 + // ERP-104: the sixteen decisions of the inspection requests, one of them signed by the client, and two more photos of lines that were not OK
    19 + // ERP-105: eighteen loads of pile cap P7, and the slump that was asked for
    21 + // ERP-107: the cost of NCR-0019 in three lines with its draft debit note, and the photos of two repairs
    2 + // ERP-148: the schedule of NH-44 with the numbers and evidence of its template takes two clauses more
    14 + // ERP-147: nine more items of the paper BOQ of Lakeview, the part of two items, and three forecasts that are typed after them
    21 + // ERP-137: the analysis of EI-04 with its lines and approvals, its work order, three forecasts and three alerts
    16 + // ERP-146: BTC-0001 with its number, its letter, its approvals and the terms of Lakeview that it changed
    51 + // ERP-110: two locks, two added lines with their approvals and versions, two changes that wait, and their numbers
    22 + // ERP-171: six guarantees and deposits of the demo with the numbers of their register
    234 + // ERP-111: the labels of eleven cube sets, the curing days of slab 13, the weather of two pours, and the audits of November with their photos
    72 + // ERP-133: five checks of the client with their sheets, seven entries of the measurement book, and the approvals of two stage records
    53 + // ERP-122: the penalty schedule in two papers, a warning letter, two penalties with their steps and debit notes, and the answer of Krishna Piling
    92 + // ERP-108: six cube sets with their results, checks and approvals, and three machines
    150 + // ERP-109: the contract rules of two projects, three method statements, two cube sets, four samples for the laboratory with their steps, photos and report, and four witnesses
    18 + // The labels of the two cube sets of ERP-109 (ERP-111): twelve labels, six of them scanned with a result
    43 + // ERP-121: six inspection types, three own lines with their approval and one that waits, and eleven inspections with two photos
    650 + // ERP-119: 141 more workers with their induction and medical check, 189 cards at the gate, two refused with their booking, the induction of two sites, a time, a topic, two refreshers and twelve labour papers with their steps
    108 + // ERP-117: two JSAs of their work items with their crews and release, and three work items of 19 and 21 Dec
    1 + // ERP-118: a permit names the drawing of its work item too
    30 + // ERP-123: who was told of four incidents, their words for it, the muster of two sites and one more action
    771 + // ERP-115: people of Safety, permits with their steps, observations, incidents, findings, HIRA, JSA, talks and inspections, their approvals, news and numbers
    888 + // ERP-101: six people of Quality, a laboratory, three ITPs with 23 points, seventeen inspection requests with their photos and answers, four pour cards, eleven cube sets, three NCRs, their approvals, news and numbers
    1141 + // ERP-356: nine tenders with their leads, parts, papers and approvals, 184 BOQ items, eight files, two credentials and one client
    486 + // The tender people, the client authority, nine editions with 356 items, their approvals, a cost index, five profile versions and the Tendering cost code
    28 + // Nine more lines of the overhead and profit profiles, their fifteen tax options, three figures of the books and the figures of last year
    3 + // Commercial add-ons, margin target and unbalanced rate threshold
    18 + // Six published schedules and twelve items
    12 + // Two estimate versions, two reviews and eight measurement writes
    17 + // Ten estimate allocations, six assignments and one completion
    810 + // Meter evidence, cost periods, rate sources, estimates and approval history
    96 + // Reconciliation fixtures for both plants
    241 + // Plant setup, QC approvals, machine assignments, ticket events and production data
    6 + // Six assigned batching records
    311 + // Two batching users, numbered pours, approval actions, batches and tickets
    11 + // Approved warranty and two plans
    22 + // Planning revision snapshots, decisions and submission calculations
    1582 + // Planning activities, reviews, files and demo actors
      // The planner is told of a target on a day off until that day has passed.
      db.prepare("SELECT count(*) n FROM core_audit WHERE entity='ui_work_items' AND record_id LIKE 'day-off:%'").get().n +
    74 + // The work desk (ERP-092): two older items with ten steps and two photos, seven photos that belong to their items, six columns, a sheet of nine quantities with its approval, and three numbers
    10 + // The code of the approver on five changes of a bank account (ERP-189), two approvals each
    10 + // Site work approvals (ERP-098): four work items that were sent to their reviewer, three of them closed, and the final alert of each of the three
    6 + // The hindrance register (ERP-096): the work of three hindrances, the step of the Project Manager on the one of the client, and the closing of two in two saves
    151 + // Twelve site work items with 26 steps, five photos and three drawings, three hindrances with their approvals, their numbers, counters and series
    487 + // Revision register, reason codes, reinforcement nodes and lines, billing plans, reason codes, pack snapshots, Budget documents, controls, phasing, approvals and project EOT
    41 + // Eight typed equipment classes, 33 additional machine links
    117 + // Certified hire shifts, rent rules, dated rates, November bills and role assignments
    117 + // Meter evidence, operator approvals, receipts, rate settings and closed cost splits
    225 + // Fleet profiles, numbered actions, paper approvals, file links and postings
    96 + // Twelve plant documents with numbering, approvals and final alerts
    12 + // Six weekly machine use totals and six assigned jobs
    207 + // Fleet, observations, work, EQ series, fifty issues and six workflow submissions
    318 + // Dated GST, HSN history, state approvals, bag unit and item prices
    199 + // catalogues, bank requests, numbering and decisions
    6420 + 128 + // Item Master profiles, ten master approval chains and six dashboard assignments
    7011 + // report lines and approvals, Item Master records, numbering and workflows
    144 + // 18 component baselines, workflow and revision audits, alerts and 18 run links
    29 + // final approval alerts
    36 + // nine additional open run lines and numbering audits
    40 + // settlements, declarations and approved November payroll
    40 + // 10 wage and compliance drafts with issue, series and counter audits
    72 + // 18 draft payroll documents with issue, series and counter audits
    35 + // 4 tasks, 2 payroll periods, 6 items, payment, 18 numbering and 4 approval events
    2 + // demo geofences
    52 + // initial staff designation history
    26 + // 10 cases, 6 case actions, 2 expense submissions and 8 exit workflow events
    52 + // 16 personnel entries and 12 expense numbers with issue, series and counter audits
    47 + // 18 documents, 8 bookings, 8 session updates, one certificate and 12 workflow events
    455 + // 446 worker profiles, one licence, two wages and six protocol events
    40 + // four leave rules, four applications, number issues, work and approval records
    30 + // six requests, their number issues and six workflow actions
    11 + // four staff links, six punch events and one earlier mark
    26 + // two checklist entries and six rules with three decisions each
    7 + // four candidates, two offers and one review submission
    52 + 2 + 1 + 3 + 1 + // staff profiles, requisitions, additional work, numbering and submission
    4 + // HR expiry records
    498 +
      498 +
      6 -
      6 +
      18 +
      7 + // HR roster, attendance, work replacing snapshots, numbers and approvals
      16 + // designation catalogue and project directory
      86 + // account reporting groups
      86 +
      6 -
      6 + // project accounts and requests replace six generic IAM snapshots
      18 +
      11 + // IAM issues, counters, series advances and workflow events
      11 +
      21 -
      2 + // project hierarchy, number issues and retired snapshot writes
      14 + // project capture records
      4 + // personal tasks and alerts
      51 +
      16 +
      5 + // project parameters
      80 + // setup records, years, series, holidays, GST items and workflow events
      7 +
      9 +
      10 +
      6 + // workflow, demo versions, reasons, register and line snapshots
      19 + // ERP-160: the links between the papers of the demo: orders with receipts, measurements, client bills, certificates, receipts, hire bills
      6 + // ERP-138: the panel that RA-17 put off, and the letter about the short payment of SPS-13 with its number
      6 + // ERP-139: the two tax invoices from before the ERP with the counts of their two registrations, and the GSTIN of the two clients in the partner master
      2 + // ERP-139 with ERP-160: each of the two invoices has its link to the certificate
      5 + // ERP-133 with ERP-160: five more entries of the measurement book in client bills, each with its link
      1 + // ERP-163: the CFO approves how the head office cost is shared
      8 + // ERP-182: three alerts of budget lines, and who is told of them
      28 + // ERP-136: ten indices entered and checked, two price variation statements, and the two bills with their lines that they fill again
      65 + // ERP-463: the four sample models are read: their jobs, reports, states and the lines of the requirements sheet
      66 + // ERP-159: every posted issue slip waits in the posting queue
      31 + // ERP-362: the two files of the roads schedule, their imports, the kept columns, and the headings and new items they bring
      numberSeries.length +
      flags.length + 1 + 2 + // IT and Super Admin users
      db.prepare("select count(*) n from iam_assignments").get().n,
  );
});
test("health, structured errors, headers and request size", async (t) => {
  const deps = setup(t);
  const request = await api(t, deps);
  // Migrating synchronously can outlast the server's idle socket timeout.
  // Use a fresh connection for the post-migration check.
  const before = await request("health", { headers: { Connection: "close" } });
  assert.equal(before.status, 503);
  await before.arrayBuffer();
  migrateUp(deps.db);
  const response = await request("health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    data: { status: "ok", db: "ok", migrations: migrationFiles },
  });
  assert.ok(response.headers.get("x-request-id"));
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  for (const [body, status] of [
    ["{", 400],
    [JSON.stringify({ x: "x".repeat(1048576) }), 413],
    ["{}", 404],
  ]) {
    const r = await request("missing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    assert.equal(r.status, status);
    assert.equal(
      (await r.json()).error.details.requestId,
      r.headers.get("x-request-id"),
    );
  }
});
test("seeded development credential check and disabled production route", async (t) => {
  const deps = setup(t);
  loadDemo(deps.db, deps.config);
  const request = await api(t, { ...deps, deliver: () => {} });
  const check = (fn, body) =>
    fn("iam/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const data = { user: "ravi.s", password: deps.config.password };
  assert.equal((await check(request, {})).status, 422);
  assert.equal(
    (await check(request, { ...data, password: "wrong" })).status,
    403,
  );
  assert.equal((await (await check(request, data)).json()).data.next, "otp");
  const prod = await api(t, {
    db: deps.db,
    config: loadConfig({
      NODE_ENV: "production",
      AUTH_KEY: randomBytes(32).toString("hex"),
    }),
  });
  assert.equal((await check(prod, data)).status, 404);
});
