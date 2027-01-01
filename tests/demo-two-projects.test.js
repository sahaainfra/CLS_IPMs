import {budgetScope,withBudget,documents,budgetMargin,describe} from "../src/server/modules/bud/service.js"
import {register} from "../src/server/modules/est/service.js";
import {estScope} from "../src/server/modules/est/library.js";
import { withPlant, readPlant } from "../src/server/modules/plant/index.js";
import { withPay, readPayroll } from "../src/server/modules/pay/index.js";
import { readHr, withHr } from "../src/server/modules/hr/index.js";
import { readAccess, withAccess } from "../src/server/modules/iam/access.js";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { createApp } from "../src/server/app.js";
import { loadConfig } from "../src/server/platform/config/index.js";
import { createProject } from "../src/server/modules/proj/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { identity } from "../src/server/platform/authz/index.js";
import { readSetup, withSetup } from "../src/server/modules/core/setup.js";
import {
  seedCoreRows,
  seedIamRows,
  seedHrRows,
  seedPayRows,
  seedPlantRows,
  seedTwoProjects,
} from "../seeds/demo/two-projects.js";
import { assignments, titles } from "../seeds/demo/catalog.js";
import { seedFixture } from "../e2e/two-projects-fixture.js";
import { seedDemo } from "../seeds/demo/index.js";
const env = {
  NODE_ENV: "development",
  ERP_DEMO_SEED: "true",
  DEMO_PASSWORD: crypto.randomUUID(),
};
function setup(t) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  migrateUp(db);
  return db;
}
test("two-project fixture refuses unsafe environments and replays without writes", (t) => {
  const db = setup(t);
  for (const settings of [
    {},
    { ...env, ERP_DEMO_SEED: "false" },
    { ...env, NODE_ENV: "production" },
    { ...env, ERP_ENV: "staging" },
    { ...env, DEMO_PASSWORD: "" },
  ])
    assert.throws(() => seedTwoProjects(db, settings));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM core_companies").get().n, 0);
  assert.ok(seedTwoProjects(db, env) > 0);
  assert.equal(seedTwoProjects(db, env), 0);
  assert.equal(seedFixture(db, env.DEMO_PASSWORD), 0);
  for (const [login,language] of Object.entries({"naresh.p":"te","kiran.j":"te","harish.m":"hi","ramesh.p":"en"})) {
    assert.equal(db.prepare("SELECT language FROM iam_users WHERE login=?").get(login).language,language);
  }
  const scope=code=>budgetScope(withBudget({db,config:{mode:"development",demo:true}}),identity(db,db.prepare("SELECT * FROM iam_users WHERE login='sravani.t'").get()),code)
  const l=scope("LVR-A"),n=scope("NH44-B")
  const budgets=[...documents(l,"BUDGET"),...documents(n,"BUDGET")]
  for(const [g,ref,cost,margin,after,pct,afterPct] of [[l,"BUD-0007",131400000000,18040000000,16600000000,12.19,11.22],[l,"BUD-0011",132599800000,16840200000,15400200000,11.38,10.41],[n,"BUD-0009",76900000000,9910000000,9100000000,11.52,10.58]]){
   const d=budgets.find(r=>r.reference===ref),m=budgetMargin(g,d)
   assert.deepEqual([m.costPaise,m.marginPaise,m.afterReservePaise,m.marginPct,m.afterReservePct],[cost,margin,after,pct,afterPct])
   assert.equal(m.direct+m.overheads+m.contingency+m.reserve,cost)
   assert.equal(describe(g,d).protocol.waitingWith?.role,d.revision?"PD":undefined)
   assert.equal(d.state,d.revision?"SUBMITTED":"APPROVED")
   assert.ok(m.lines.every(r=>r.unit&&r.quantity_milli&&r.cost_code))
   assert.deepEqual(Object.fromEntries(m.nodes.filter(r=>r.salePaise>0).map(r=>[r.code,r.costPaise])),g===l?{"LVR-A.03.004":10875880800+838800000,"LVR-A.03.001":3524524400,"LVR-A.04.002":(d.revision?14926500000:14327300000)+1391000000}:{"NH44-B.03.002":2326946400+192000000+1620000000,"NH44-B.04.001":1436160000+128000000,"NH44-B.05.003":11491200000+959999976})
  }
  assert.equal(documents(n,"TRANSFER").find(d=>d.reference==="BCR-0006").state,"SUBMITTED")
  assert.equal(documents(n,"DRAWDOWN").find(d=>d.reference==="BCR-0004").state,"APPROVED")
  assert.deepEqual(
    db
      .prepare("SELECT code,value_paise,done FROM proj_projects ORDER BY code")
      .all()
      .map(Object.values),
    [
      ["LVR-A", 148000000000, 62],
      ["NH44-B", 86000000000, 38],
    ],
  );
  for (const [table, n, auditCount = n] of [
    ["proj_projects", 2,6],
    ["proj_wbs", 43,46], // 21 of the sample BOQ part of the BIM model
    ["proj_wbs_details", 41],
    ["ctr_subcontractors", 3],
    ["ctr_work_orders", 3, 6], // Entered, then approved
    ["ctr_work_order_items", 5, 10],
    ["proj_records",162,230],
    ["proj_boq_locations",16],
    ["proj_boq_lines",36],
    ["proj_progress", 2],
    ["proj_sites", 2],
    ["proj_stores", 2],
    ["hr_people", 498],
    ["hr_attendance", 499],
    ["hr_punch_profiles", 4],
    ["hr_punches", 6],
    ["hr_work", 9],
    ["hr_leave_rules", 4],
    ["hr_wages", 2],
    ["hr_employee_profiles", 498],
    ["hr_expiries", 6],
    ["hr_training_attendance", 8],
    ["hr_requests", 10, 12], // Two submitted leaves record their working days
    ["pay_periods", 2],
    ["plant_machines", 38, 48],
    ["plant_records", 12],
    ["plant_entries", 22],
    ["plant_meter_photos", 10],
    ["plant_cost_splits", 9],
    ["plant_shift_details", 10],
    ["plant_fuel_receipts", 3, 4],
    ["plant_rent_rules", 4],
    ["plant_hire_rates", 5],
    ["plant_rent_drafts", 2],
    ["plant_service_visits", 5, 18],
    ["plant_service_bills", 3, 7],
    ["plant_actions", 23],
    ["plant_documents", 12, 24], // The load test and the inspection of tower crane TC-2 (ERP-115)
    ["plant_profiles", 38, 49],
    ["rmc_plants",2],["rmc_mix_designs", 4, 6],["rmc_rates",4],["rmc_pour_machines",22],["rmc_ticket_events",17],["rmc_pours", 10, 20],
    ["rmc_silos", 10],
    ["rmc_scales", 10],
    ["inv_issues", 114, 214],
    ["rmc_batches", 60, 180],
    ["rmc_tickets", 7, 14],
    ["core_number_issues", 748], // 7 for the entries of the client's measurement book: two conduits and wires of RA-18, three stages of SPS-15 and two of December (ERP-133). 35 for Safety: the welding item, permits, observations, incidents, plans, HIRA, JSA, talks, inspections and the client's penalty (ERP-115). 6 for the cube sets of ERP-108. 4 for four daily measurement sheets (ERP-095). 3 for fifteen numbers of client billing, twelve site work items and three hindrances. 36 of Quality: seventeen inspection requests, four pour cards, three NCRs, eleven cube sets and a test order (ERP-101). 21 for twenty-one of the sample BOQ part of the BIM model. 11 for eleven shuttering papers. 152 for the papers of tenders and the numbers between them (ERP-356). Includes fifteen numbers of client billing, twelve site work items and three hindrances, seventeen transmittal, two technical query and eight design submittal numbers, two work packages, three subcontractors and their work orders placed before the ERP, a material reconciliation, a stock count and its adjustment, a site transfer, a gate pass, sixty-six issue slips, five site requisitions, three goods receipts, three purchase orders, a hire and a service order, two orders and two stocks from before the ERP, both project delays, budgets and changes, five service visits, three service bills and six finance changes
    ["fin_accounts", 116],
    ["fin_cost_heads", 32],
    ["fin_cost_codes", 20],
    ["fin_category_mappings", 11, 20], // Four item categories are linked later. Own-plant concrete is copied from the template and then changed by FMC-5
    ["fin_changes", 6, 13],
    ["mdm_items", 6420, 6433],
    ["mdm_work", 25],
    ["pay_statement_details", 100],
  ]) {
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get().n, n);
    assert.equal(
      db.prepare("SELECT count(*) n FROM core_audit WHERE entity=?").get(table)
        .n,
      auditCount,
      table + " audit entries",
    );
  }
  // Procurement: three buyers, ten vendors on the approved list and the two
  // orders placed before the ERP, committed on their budget lines.
  assert.deepEqual(
    db
      .prepare("SELECT name FROM iam_users WHERE login IN ('rajesh.b','sunil.t','anand.k') ORDER BY name")
      .all()
      .map((r) => r.name),
    ["Anand K", "Rajesh B", "Sunil T"],
  );
  assert.equal(db.prepare("SELECT count(DISTINCT partner_id) n FROM proc_vendor_categories").get().n, 10);
  assert.deepEqual(
    db.prepare("SELECT reference,state FROM proc_orders ORDER BY reference").all().map(Object.values),
    [["HO-0021", "SUBMITTED"], ["OPN-0001", "APPROVED"], ["OPN-0002", "APPROVED"], ["PO-0398", "APPROVED"], ["PO-0412", "ISSUED"], ["PO-0415", "DRAFT"], ["SO-0009", "APPROVED"]],
  );
  assert.equal(
    db.prepare("SELECT sum(amount_paise) n FROM bud_cost_entries WHERE kind='COMMITTED' AND wbs_code='LVR-A.04.002'").get().n,
    14327300000 + 332010000,
  );
  // Drawings: the document controller and the design coordinator on both projects,
  // twelve drawings and the revision that the site uses of each.
  assert.deepEqual(
    db
      .prepare("SELECT u.name,u.designation,count(*) FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id WHERE u.login IN ('swathi.k','arvind.s') GROUP BY u.id ORDER BY u.name")
      .all()
      .map(Object.values),
    [["Arvind S", "Design Coordinator", 2], ["Swathi K", "Document Controller", 2]],
  );
  assert.deepEqual(
    db.prepare("SELECT d.drawing_no,r.revision FROM engg_drawings d LEFT JOIN engg_drawing_revisions r ON r.id=d.current_revision_id ORDER BY 1").all().map(Object.values),
    [["LVR-ARC-TB-401", null], ["LVR-MEP-TB-610", "B"], ["LVR-STR-CH-101", "0"], ["LVR-STR-TB-112", "C"], ["LVR-STR-TB-208", "B"], ["LVR-STR-TB-305", "B"], ["NH44-STR-AB-01", null], ["NH44-STR-GR-11", null], ["NH44-STR-PC-07", "1"], ["NH44-STR-PC-08", "1"], ["NH44-STR-PL-03", "1"], ["NH44-STR-PS-04", "2"]],
  );
  assert.equal(db.prepare("SELECT count(*) n FROM engg_drawing_revisions WHERE superseded_at IS NOT NULL").get().n, 5);
  assert.deepEqual(db.prepare("SELECT reference FROM engg_transmittals ORDER BY 1").all().map((r) => r.reference), Array.from({ length: 17 }, (_, i) => "TRN-00" + (21 + i)).filter((r) => r !== "TRN-0030"));
  assert.deepEqual(db.prepare("SELECT reference,state FROM engg_rfis ORDER BY 1").all().map(Object.values), [["TQ-0014", "CLOSED"], ["TQ-0015", "WITH_DESIGNER"]]);
  assert.deepEqual(db.prepare("SELECT drawing_no,revision,reason FROM engg_drawing_uses WHERE result='REFUSED'").all().map(Object.values), [["LVR-STR-TB-112", "B", "SUPERSEDED"]]);
  // Client billing: the Billing Manager of both projects and the story of the
  // bills up to 18 December. Every figure is counted in bill-foundation.test.js.
  assert.deepEqual(
    db
      .prepare("SELECT u.name,u.designation,count(*) FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id WHERE u.login='harish.n' GROUP BY u.id")
      .all()
      .map(Object.values),
    [["Harish N", "Billing and Commercial Manager", 2]],
  );
  assert.deepEqual(
    db.prepare("SELECT reference,state,client_state,gross_paise,held_paise,certified_paise,certified_net_paise,payment_due_on FROM bill_bills ORDER BY reference").all().map(Object.values),
    [
      ["LVR-A/ESC-03", "CERTIFIED", "PAID", 184260000, 0, 179630000, 206574500, "2027-01-03"],
      ["LVR-A/ESC-04", "DRAFT", "NOT_SENT", 0, 0, null, null, null],
      ["LVR-A/RA-16", "CERTIFIED", "PAID", 3968000000, 0, 3968000000, null, null],
      ["LVR-A/RA-17", "CERTIFIED", "CERTIFIED", 4125000000, 0, 4053000000, 4086000000, "2026-12-29"],
      ["LVR-A/RA-18", "SUBMITTED", "CHECKED", 2923620000, 0, null, null, null],
      ["LVR-A/RA-19", "DRAFT", "NOT_SENT", 745015000, 0, null, null, null],
      ["NH44-B/PA-15", "DRAFT", "NOT_SENT", 68420000, 0, null, null, null],
      ["NH44-B/SPS-13", "CERTIFIED", "CERTIFIED", 2400000000, 0, 2400000000, 2238000000, "2026-11-27"],
      ["NH44-B/SPS-14", "CERTIFIED", "CERTIFIED", 2580000000, 0, 2580000000, 1539400000, "2026-12-25"],
      ["NH44-B/SPS-15", "SUBMITTED", "RECOMMENDED", 3354000000, 0, null, null, null],
      ["NH44-B/SPS-16", "DRAFT", "NOT_SENT", 0, 2838000000, null, null, null],
    ],
  );
  assert.deepEqual(
    db.prepare("SELECT item_code,held_source_type,held_source_no FROM bill_client_bill_items WHERE held=1 ORDER BY 1").all().map(Object.values),
    [["01-P-P8", "NCR", "NCR-0022"], ["02-P-P6", "NCR", "NCR-0020"]],
  );
  for (const [table, rows] of [
    ["bill_receipts", [["RCPT-0001", 2114000000], ["RCPT-0002", 206574500]]],
    ["bill_withheld", [["WHD-0001", 860000000]]],
    ["bill_client_deductions", [["CLD-0001", 1000000]]],
    ["bill_extra_items", [["COS-02", 624000000], ["EI-04", 38400000]]],
  ])
    assert.deepEqual(db.prepare("SELECT reference,amount_paise FROM " + table + " ORDER BY 1").all().map(Object.values), rows, table);
  assert.deepEqual(
    ["bill_client_instructions", "bill_deviation_statements", "bill_consumption_checks"].map((t) => db.prepare("SELECT reference FROM " + t).get().reference),
    ["CLI-0009", "DS-03", "MCC-03"],
  );
  assert.deepEqual(
    db.prepare("SELECT project_id,kind,sum(amount_paise),count(*) FROM proj_guarantees WHERE deleted_at IS NULL GROUP BY 1,2 ORDER BY 1,2").all().map(Object.values),
    [["LVR-A", "ADVANCE", 8140000000, 1], ["LVR-A", "PERFORMANCE", 7400000000, 1], ["NH44-B", "ADVANCE", 9460000000, 2], ["NH44-B", "PERFORMANCE", 2580000000, 1]],
  );
  // Subcontracts: three subcontractors and what is open of their work orders.
  assert.deepEqual(
    db.prepare("SELECT reference,paper_no,state,amount_paise FROM ctr_work_orders ORDER BY reference").all().map(Object.values),
    [["WOP-0001", "WO-0001", "APPROVED", 2109680000], ["WOP-0002", "WO-0002", "APPROVED", 1455400000], ["WOP-0003", "WO-0003", "CLOSED", 0]],
  );
  assert.deepEqual(
    db.prepare("SELECT project_id,sum(amount_paise) FROM bud_cost_entries WHERE event_id IN (SELECT id FROM ctr_work_order_items) GROUP BY 1 ORDER BY 1").all().map(Object.values),
    [["LVR-A", 527730000], ["NH44-B", 361230000]],
  );
  assert.ok(verifyAudit(db, "CLS"));
  assert.throws(() => createProject(db, null, { code: "LVR-A" }), {
    status: 403,
  });
  const config = loadConfig(env);
  seedDemo(db, config);
  assert.equal(seedDemo(db, config), 0);
  {
    const rows = db
      .prepare("SELECT payload FROM core_demo_records WHERE id LIKE ?")
      .all("HR-%");
    assert.equal(rows.length, 0);
  }
});
test("every development account signs in and project reads respect assignments", async (t) => {
  const db = setup(t);
  seedTwoProjects(db, env);
  let code;
  const server = createApp({
    db,
    config: loadConfig(env),
    deliver: (m) => {
      code = m.code;
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  assert.equal(assignments.length, 29);
  for (const [name, role, scope] of [
    ...assignments,
    ["Ravi T", "BPIC", ["LVR-A"]],
    ["Kiran B", "BPIC", ["NH44-B"]],
  ]) {
    const user = name.toLowerCase().replace(" ", ".");
    let result = await fetch(base + "auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({ user, password: env.DEMO_PASSWORD }),
    });
    assert.equal(result.status, 200, user);
    const first = (await result.json()).data;
    if (["DIR", "CFO", "ACCMGR"].includes(role)) {
      assert.equal(first.next, "otp");
      result = await fetch(base + "auth/otp/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ challenge: first.challenge, code }),
      });
      assert.equal(result.status, 200, user);
    }
    const cookie = result.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; ");
    const read = (path) => fetch(base + path, { headers: { cookie } });
    const register = (project) =>
      read("rmc/register?day=2026-12-18&projectId=" + project);
    if (role === "BPIC") {
      const lake = user === "ravi.t";
      assert.equal((await register(lake ? "NH44-B" : "LVR-A")).status, 403);
      const project = lake ? "LVR-A" : "NH44-B";
      const reply = await read("rmc/register?projectId=" + project);
      assert.equal(reply.status, 200);
      const { totals, pours, tickets, batches } = (await reply.json()).data;
      assert.deepEqual(totals, {
        concreteMilli: lake ? 186000 : 226000,
        requestsWaiting: lake ? 2 : 3,
        mixersOut: lake ? 3 : 4,
        batchesOverLimit: lake ? 1 : 2,
      });
      assert.ok(
        [...pours, ...tickets, ...batches].every(
          (r) => r.project_id === project,
        ),
      );
      if (lake) {
        assert.ok(
          pours.some(
            (r) =>
              r.title === "Slab 11, Tower B" &&
              r.pour_time === "06:00" &&
              r.quantity_milli === 186000 &&
              r.owner === "Ramesh P" &&
              r.state === "batch plan ready" &&
              r.approval === "APPROVED",
          ),
        );
        assert.ok(
          tickets.some(
            (r) =>
              r.mixer === "TM-3" &&
              r.source_code === "DT-0412" &&
              r.quantity_milli === 7000 &&
              r.owner === "Ravi T" &&
              r.step === "Dispatched" &&
              r.at_site_minutes === null,
          ),
        );
        assert.ok(
          pours.some(
            (r) =>
              r.title === "Columns, level 12" &&
              r.grade === "M40" &&
              r.quantity_milli === 24000 &&
              r.state === "waiting for pm" &&
              r.approval === "SUBMITTED",
          ),
        );
        assert.equal(
          (await read("rmc/register?projectId=LVR-A&day=invalid")).status,
          422,
        );
      } else {
        assert.ok(
          pours.some(
            (r) =>
              r.title === "Pile cap P7" &&
              r.trucks === 26 &&
              r.delivered === 18 &&
              r.owner === "Prasad N" &&
              r.state === "pouring" &&
              r.approval === "APPROVED",
          ),
        );
        assert.ok(
          batches.some(
            (r) =>
              r.source_code === "B-2291" &&
              r.cement_variance_milli === 3400 &&
              r.limit_milli === 2000 &&
              r.overLimit &&
              r.owner === "Kiran B",
          ),
        );
        assert.ok(
          tickets.some(
            (r) =>
              r.source_code === "DT-0398" &&
              r.at_site_minutes === 52 &&
              r.site_file_id === null &&
              r.state === "waiting for site" &&
              r.owner === "Srinu M",
          ),
        );
      }
      continue;
    }
    if (role === "CFO") assert.equal((await register("LVR-A")).status, 403);
    const me = (await (await read("auth/me")).json()).data;
    if (user === "kiran.j")
      assert.equal((await read("plant/register")).status, 403);
    if (["ganesh.p", "srinu.m", "prasad.n"].includes(user)) {
      const project = user === "ganesh.p" ? "LVR-A" : "NH44-B";
      const outside = project === "LVR-A" ? "NH44-B" : "LVR-A";
      const response = await read("plant/register");
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.deepEqual(
        data.map((p) => p.projectId),
        [project],
      );
      assert.equal(data[0].rows.length, 3);
      assert.ok(
        data[0].rows.some(
          (r) => r.owner === name && r.designation === me.designation,
        ),
      );
      assert.equal(
        (await read("plant/register?projectId=" + outside)).status,
        403,
      );
      for (const id of ["!", "LVR-A&projectId=NH44-B"])
        assert.equal(
          (await read("plant/register?projectId=" + id)).status,
          422,
        );
    }
    if (user === "kiran.j")
      assert.equal((await read("pay/register")).status, 403);
    if (user === "ramesh.p") {
      const response = await read("pay/register");
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.equal(data.periods.length, 1);
      assert.equal(data.rows.length, 3);
      assert.ok(data.rows.every((row) => row.projectId === "LVR-A"));
      assert.equal((await read("pay/register?projectId=NH44-B")).status, 403);
      assert.equal((await read("pay/register?month=2026-13")).status, 422);
      assert.equal(
        (await read("pay/register?projectId=all&projectId=LVR-A")).status,
        422,
      );
    }
    if (user === "swathi.g") {
      const { data } = await (await read("pay/register?month=2026-12")).json();
      assert.deepEqual(
        data.periods.map((p) => [
          p.projectId,
          p.payrollPaise,
          p.attendanceGaps,
          p.missingAccounts,
          p.statutoryPaise,
          p.statutoryDue,
        ]),
        [
          ["LVR-A", 1050000000, 9, 3, 118000000, "2027-01-15"],
          ["NH44-B", 570000000, 8, 6, 64000000, "2027-01-15"],
        ],
      );
      assert.equal(data.rows.length, 6);
      assert.equal(new Set(data.rows.map((r) => r.number)).size, 6);
      for (const row of data.rows) {
        assert.match(row.number, /^PAY-\d{4}$/);
        assert.equal(
          row.designation,
          titles[assignments.find(([name]) => name === row.owner)[1]],
        );
      }
      assert.deepEqual(
        data.rows.map((r) => [
          r.kind,
          r.state,
          r.owner,
          r.due,
          r.step,
          r.headcount,
          r.amountPaise,
          r.hoursMilli,
        ]),
        [
          [
            "overtime",
            "needs approval",
            "Ramesh P",
            "2026-12-19",
            "Approve",
            46,
            null,
            212000,
          ],
          [
            "salary",
            "attendance",
            "Swathi G",
            "2026-12-31",
            "Attendance",
            34,
            null,
            null,
          ],
          [
            "wages",
            "checking",
            "Swathi G",
            "2026-12-20",
            "Check",
            322,
            386000000,
            null,
          ],
          [
            "cash",
            "fix needed",
            "Venkat S",
            "2026-12-18",
            "Check",
            6,
            null,
            null,
          ],
          [
            "statutory",
            "calculate",
            "Swathi G",
            "2027-01-15",
            "Calculate",
            null,
            64000000,
            null,
          ],
          [
            "wages",
            "paid",
            "Swathi G",
            "2026-12-16",
            "Paid",
            176,
            199000000,
            null,
          ],
        ],
      );
    }
    if (user === "kiran.j")
      assert.equal((await read("hr/register?projectId=LVR-A")).status, 403);
    if (user === "suresh.k") {
      for (const [query, status] of [
        ["", 422],
        ["?projectId=!", 422],
        ["?projectId=OTHER", 404],
        ["?projectId=LVR-A&projectId=NH44-B", 422],
      ])
        assert.equal((await read("hr/register" + query)).status, status);
      for (const [project, total] of [
        ["LVR-A", 322],
        ["NH44-B", 176],
      ]) {
        const response = await read("hr/register?projectId=" + project);
        assert.equal(response.status, 200);
        const { data } = await response.json();
        assert.equal(data.totals.staffAndWorkers, total);
        assert.equal(data.rows.length, project === "LVR-A" ? 5 : 4);
      }
    }
    assert.equal(me.designation, titles[role], user);
    assert.equal(me.name, name);
    assert.deepEqual(
      me.projects.map((p) => p.code),
      [
        ...(scope.includes("A") || scope.includes("C") ? ["LVR-A"] : []),
        ...(scope.includes("B") || scope.includes("C") ? ["NH44-B"] : []),
      ],
    );
    if (user === "kiran.j")
      assert.equal((await read("iam/access?projectId=LVR-A")).status, 403);
    if (user === "admin.cls") {
      for (const [project, status] of [
        ["!", 422],
        ["OTHER", 404],
        ["LVR-A&projectId=NH44-B", 422],
      ])
        assert.equal(
          (await read("iam/access?projectId=" + project)).status,
          status,
        );
      for (const [project, expected] of [
        ["LVR-A", [52, 2, 4, 94]],
        ["NH44-B", [34, 3, 3, 88]],
      ]) {
        const response = await read("iam/access?projectId=" + project);
        assert.equal(response.status, 200);
        const { data } = await response.json();
        assert.deepEqual(
          [data.users, data.accessRequests, data.unused, data.twoStepPercent],
          expected,
        );
        assert.equal(data.rows.length, 3);
      }
    }
    if (user === "sridhar.v") {
      assert.equal((await read("core/setup?projectId=!")).status, 422);
      for (const [project, series, days, checks] of [
        ["LVR-A", 24, 12, 1],
        ["NH44-B", 18, 10, 2],
      ]) {
        const response = await read("core/setup?projectId=" + project);
        assert.equal(response.status, 200);
        const data = (await response.json()).data;
        assert.equal(data.projectId, project);
        assert.equal(data.records.length, 3);
        if (project === "LVR-A") {
          const approval = await read(
            "workflow/instances/" + data.records[2].instanceId,
          );
          assert.equal(approval.status, 200);
          assert.equal((await approval.json()).data.status, "SUBMITTED");
        }
        assert.equal(data.series.length, series);
        assert.equal(data.holidays.length, days);
        assert.ok(data.holidays.every((h) => h.date.startsWith("2027-")));
        assert.equal(data.openChecks, checks);
        assert.deepEqual(data.years, [
          { year: "2024-25", state: "Closed" },
          { year: "2025-26", state: "Closed" },
          { year: "2026-27", state: "Open" },
        ]);
      }
    }
    if (user === "kiran.j") {
      assert.equal((await read("core/setup?projectId=LVR-A")).status, 403);
      assert.equal((await read("proj/projects?projectId=NH44-B")).status, 403);
      assert.equal((await read("proj/projects?projectId=!")).status, 422);
      const rows = (await (await read("proj/projects")).json()).data;
      assert.deepEqual(
        rows.map((r) => r.code),
        ["LVR-A"],
      );
      assert.deepEqual(
        rows[0].wbs.map((r) => r.code),
        ["LVR-A.01","LVR-A.02","LVR-A.03","LVR-A.03.001","LVR-A.03.004","LVR-A.04","LVR-A.04.001","LVR-A.04.002","LVR-A.04.003","LVR-A.04.004","LVR-A.05","LVR-A.05.007","LVR-A.06","LVR-A.06.003",
          // The sample BOQ part of the BIM model, outside the contract
          "LVR-A.90",...Array.from({length:20},(_,i)=>`LVR-A.90.0${String(i+1).padStart(2,"0")}`)],
      );
      assert.equal(rows[0].stores[0].name, "Tower B store");
    }
    if (user === "swathi.g")
      assert.equal((await read("proj/projects")).status, 403);
  }
});
test("company setup records use project series, calendars, GST items and the approval protocol", (t) => {
  const db = setup(t),
    config = loadConfig(env),
    deps = { db, config };
  assert.throws(() => seedCoreRows(db, { ...config, demo: false }));
  seedTwoProjects(db, env);
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const admin = actor("admin.cls"),
    sys = actor("sridhar.v");
  const lake = () => readSetup(deps, sys, "LVR-A");
  const bridge = readSetup(deps, sys, "NH44-B");
  const records = [...lake().records, ...bridge.records];
  assert.deepEqual(
    records.map((r) => [
      r.code,
      r.title,
      r.reference,
      r.state,
      r.dueOn,
      r.owner,
      r.step,
    ]),
    [
      [
        "CORE-1",
        "Holiday list 2027",
        "Lakeview calendar",
        "Draft",
        "2026-12-24",
        "Admin CLS",
        "Draft",
      ],
      [
        "CORE-2",
        "Bill number series",
        "RA/LKV/2026-27",
        "Live",
        "2026-04-01",
        "Admin CLS",
        "Live",
      ],
      [
        "CORE-3",
        "Material receipt number series",
        "GRN/LKV/2026-27",
        "Needs approval",
        "2026-12-22",
        "Sridhar V",
        "Checked",
      ],
      [
        "CORE-4",
        "Night shift calendar",
        "NH-44 · 7-day week",
        "Checked",
        "2026-12-20",
        "Admin CLS",
        "Checked",
      ],
      [
        "CORE-5",
        "GST place of supply",
        "Andhra Pradesh",
        "Missing on 3 items",
        "2026-12-15",
        "Padma L",
        "Checked",
      ],
      [
        "CORE-6",
        "Bill number series",
        "RA/NH44/2026-27",
        "Live",
        "2026-04-01",
        "Admin CLS",
        "Live",
      ],
    ],
  );
  assert.equal(records[3].workingDays, 7);
  assert.equal(records[3].shift, "Night");
  assert.equal(records[4].missing, 3);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_demo_records WHERE id LIKE 'CORE-%'",
      )
      .get().n,
    0,
  );
  assert.equal(seedTwoProjects(db, env), 0);
  const local = { ...sys, roles: [{ code: "SYSADM", projectId: "LVR-A" }] };
  assert.throws(() => readSetup(deps, local, "NH44-B"), { status: 403 });
  assert.equal(seedCoreRows(db, config), 0);
  const service = workflow(withSetup(deps));
  const id = records[2].instanceId;
  const first = service.describe(sys, id);
  assert.equal(first.status, "SUBMITTED");
  service.transition(
    sys,
    first.taskId,
    "act",
    { action: "return", comment: "Please check the year" },
    "return-series",
  );
  const second = service.transition(admin, id, "resubmit", {}, "retry-series");
  assert.equal(second.cycle, 2);
  const done = service.transition(
    sys,
    second.taskId,
    "act",
    { action: "approve" },
    "approve-series",
  );
  assert.equal(done.history[1].remark, "Please check the year");
  assert.equal(seedTwoProjects(db, env), 0);
  assert.equal(lake().openChecks, 0);
  assert.equal(lake().records[2].state, "Live");
  assert.ok(verifyAudit(db, "CLS"));
});

test("IAM access records, real approvals, security observations and replay", (t) => {
  const db = setup(t),
    config = loadConfig(env);
  assert.throws(() => seedIamRows(db, { ...config, demo: false }));
  seedTwoProjects(db, env);
  assert.equal(seedIamRows(db, config), 0);
  assert.equal(seedTwoProjects(db, env), 0);
  const admin = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='admin.cls'").get(),
  );
  const read = (project) => readAccess({ db, config }, admin, project);
  const rows = [...read("LVR-A").rows, ...read("NH44-B").rows];
  assert.deepEqual(
    rows.map((r) => [r.title, r.reference, r.state, r.due, r.owner, r.step]),
    [
      [
        "Site engineer access, Tower C",
        "New joiner",
        "Manager check",
        "2026-12-19",
        "Ramesh P",
        "Manager",
      ],
      [
        "Remove old store keeper",
        "Left on 30 Nov",
        "Done",
        "2026-12-01",
        "Admin CLS",
        "Done",
      ],
      [
        "Client viewer sign-in",
        "Lakeview client",
        "Admin check",
        "2026-12-20",
        "Admin CLS",
        "Admin",
      ],
      [
        "Surveyor access",
        "Temporary · 30 days",
        "Requested",
        "2026-12-21",
        "Venkat S",
        "Requested",
      ],
      [
        "3 accounts unused for 60 days",
        "Review needed",
        "Overdue",
        "2026-12-10",
        "Admin CLS",
        "Admin",
      ],
      [
        "Finance role for Naveen K",
        "Bills up to ₹10 L",
        "Done",
        "2026-12-12",
        "Admin CLS",
        "Done",
      ],
    ],
  );
  assert.equal(rows[3].durationDays, 30);
  assert.equal(rows[5].limitPaise, 100000000);
  assert.equal(rows.filter((r) => r.instanceId).length, 5);
  assert.equal(new Set(rows.map((r) => r.number)).size, 6);
  for (const [entity, n] of [
    ["iam_project_accounts", 86],
    ["iam_account_roles", 86],
    ["iam_access_requests", 6],
  ])
    assert.equal(
      db.prepare("SELECT count(*) n FROM core_audit WHERE entity=?").get(entity)
        .n,
      n,
    );
  assert.ok(verifyAudit(db, "CLS"));
  db.prepare(
    "UPDATE iam_project_accounts SET two_step=0,last_sign_in='2026-10-18' WHERE project_id='LVR-A' AND account_code='ACCOUNT-001'",
  ).run();
  assert.equal(read("LVR-A").unused, 5);
  assert.equal(read("LVR-A").twoStepPercent, 92);
  assert.equal(seedIamRows(db, config), 0);
  assert.equal(read("LVR-A").twoStepPercent, 92);
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.iam.p0203' AND scope='company'",
  );
  assert.throws(() => read("LVR-A"), { status: 404 });
});

test("project managers can only review assigned access requests and replay preserves decisions", (t) => {
  const db = setup(t),
    config = loadConfig(env);
  seedTwoProjects(db, env);
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const flow = workflow(withAccess({ db, config }));
  const doc = { docType: "IAM_ACCESS", docId: "CLS:IAM-1" };
  const pm = actor("ramesh.p"),
    maker = actor("sridhar.v"),
    admin = actor("admin.cls");
  assert.throws(() => flow.protocol(actor("venkat.s"), doc), { status: 403 });
  const initial = flow.protocol(pm, doc);
  const returned = flow.transition(
    pm,
    initial.taskId,
    "act",
    { action: "return", comment: "Confirm the start date" },
    "return-access",
  );
  assert.equal(returned.status, "RETURNED");
  const next = flow.transition(
    maker,
    returned.instanceId,
    "resubmit",
    {},
    "resubmit-access",
  );
  assert.equal(next.cycle, 2);
  const reviewed = flow.transition(
    pm,
    next.taskId,
    "act",
    { action: "approve" },
    "manager-access",
  );
  assert.equal(reviewed.waitingWith.role, "ITADM");
  flow.transition(
    admin,
    reviewed.taskId,
    "act",
    { action: "approve" },
    "admin-access",
  );
  assert.equal(seedIamRows(db, config), 0);
  assert.equal(readAccess({ db, config }, admin, "LVR-A").rows[0].step, "Done");
  assert.ok(verifyAudit(db, "CLS"));
});

test("HR register counts people and dated attendance and preserves project approval decisions", (t) => {
  const db = setup(t),
    config = loadConfig(env),
    deps = { db, config };
  assert.throws(() => seedHrRows(db, { ...config, demo: false }));
  assert.throws(() => seedHrRows(db, { ...config, mode: "production" }));
  seedTwoProjects(db, env);
  assert.equal(seedHrRows(db, config), 0);
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const hr = actor("suresh.k"),
    read = (project) => readHr(deps, hr, project);
  const a = read("LVR-A"),
    b = read("NH44-B");
  assert.equal(a.asOf, "2026-12-18");
  assert.deepEqual(
    { ...a.totals },
    {
      staffAndWorkers: 322,
      presentToday: 305,
      missingProofs: 2,
      withoutDesignation: 0,
    },
  );
  assert.deepEqual(
    { ...b.totals },
    {
      staffAndWorkers: 176,
      presentToday: 169,
      missingProofs: 4,
      withoutDesignation: 0,
    },
  );
  const work = [...a.rows, ...b.rows];
  assert.equal(
    work.filter((r) => r.kind === "leave" && r.approval === "APPROVED").length,
    2,
  );
  const rows = work.filter((r) => /^HR-[1-6]$/.test(r.code));
  assert.equal(new Set(rows.map((r) => r.number)).size, 6);
  assert.deepEqual(
    rows.map((r) => [
      r.code,
      r.title,
      r.reference,
      r.state,
      r.due,
      r.owner,
      r.step,
    ]),
    [
      [
        "HR-1",
        "New staff: Harish M, site engineer",
        "Staff details · Aadhaar and PAN photos added",
        "HR check",
        "2026-12-19",
        "Swathi G",
        "HR",
      ],
      [
        "HR-2",
        "Leave: Kiran J, 3 days",
        "24 to 26 Dec",
        "Needs approval",
        "2026-12-19",
        "Ramesh P",
        "Manager",
      ],
      [
        "HR-3",
        "New workers induction",
        "18 workers · ID cards printed",
        "Done",
        "2026-12-16",
        "Mahesh T",
        "Done",
      ],
      [
        "HR-4",
        "ID proofs missing, 4 workers",
        "Krishna Labour gang · photo needed",
        "Photo needed",
        "2026-12-17",
        "Venkat S",
        "Request",
      ],
      [
        "HR-5",
        "Review staff designations",
        "Confirm assignments for allocation",
        "Fix needed",
        "2026-12-20",
        "Swathi G",
        "Manager",
      ],
      [
        "HR-6",
        "Surveyor",
        "Hiring · urgent",
        "No candidates yet",
        "2026-12-15",
        "Swathi G",
        "Request",
      ],
    ],
  );
  assert.equal(rows[1].quantityMilli, 3000);
  assert.equal(rows[2].quantityMilli, 18000);
  assert.equal(rows[5].candidates, 0);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM hr_people WHERE gang='Krishna Labour' AND id_proof='Missing' AND project_id='NH44-B'",
      )
      .get().n,
    4,
  );
  const local = { ...hr, roles: [{ code: "HRMGR", projectId: "LVR-A" }] };
  assert.throws(() => readHr(deps, local, "NH44-B"), { status: 403 });
  const flow = workflow(withHr(deps)),
    pm = actor("ramesh.p"),
    doc = { docType: "HR_WORK", docId: "CLS:HR-2" };
  assert.throws(() => flow.protocol(actor("venkat.s"), doc), { status: 403 });
  flow.transition(
    pm,
    flow.protocol(pm, doc).taskId,
    "act",
    { action: "return", comment: "Check leave dates" },
    "return-leave",
  );
  db.exec("UPDATE hr_attendance SET present=0 WHERE person_code='E1001'");
  assert.equal(seedTwoProjects(db, env), 0);
  assert.equal(read("LVR-A").rows[1].state, "Returned");
  assert.equal(read("LVR-A").totals.presentToday, 304);
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.hr.p0701' AND scope='company'",
  );
  assert.throws(() => read("LVR-A"), { status: 404 });
});

test("payroll replay, approval history, permission checks and flag", (t) => {
  const db = setup(t);
  const config = loadConfig(env);
  assert.throws(() => seedPayRows(db, { ...config, demo: false }));
  assert.throws(() => seedPayRows(db, { ...config, mode: "production" }));
  seedTwoProjects(db, env);
  const before = db.prepare("SELECT total_changes() AS n").get().n;
  assert.equal(seedPayRows(db, config), 0);
  assert.equal(db.prepare("SELECT total_changes() AS n").get().n, before);
  assert.deepEqual(
    db
      .prepare(
        "SELECT w.doc_type,w.status FROM wf_instances w JOIN pay_items p ON p.id=w.doc_id ORDER BY w.doc_type",
      )
      .all()
      .map((r) => [r.doc_type, r.status]),
    [
      ["HR_PAYROLL", "APPROVED"],
      ["PAY_OVERTIME", "SUBMITTED"],
    ],
  );
  assert.equal(
    db
      .prepare("SELECT COUNT(*) n FROM core_audit WHERE entity='pay_items'")
      .get().n,
    7,
  );
  const deps = withPay({ db, config });
  const user = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const manager = user("ramesh.p");
  const overtime = () =>
    readPayroll(deps, manager, {}).rows.find((r) => r.kind === "overtime");
  const flow = workflow(deps);
  const doc = { docType: "PAY_OVERTIME", docId: overtime().id };
  assert.throws(() => flow.protocol(user("venkat.s"), doc), { status: 403 });
  const pending = flow.protocol(manager, doc);
  assert.equal(pending.waitingWith.role, "PM");
  flow.transition(
    manager,
    pending.taskId,
    "act",
    { action: "return", comment: "Verify hours" },
    "return-ot",
  );
  assert.equal(overtime().state, "returned");
  assert.equal(seedPayRows(db, config), 0);
  assert.equal(overtime().step, "Correct");
  assert.ok(verifyAudit(db, "CLS"));
  db.prepare(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.pay.p0801' AND scope='company'",
  ).run();
  assert.throws(() => seedPayRows(db, config), { status: 404 });
});

test("Item Master work, approval states, missing tax codes and counts survive replay", async (t) => {
  const db = setup(t);
  seedTwoProjects(db, env);
  assert.equal(seedTwoProjects(db, env), 0);
  const { register } = await import("../src/server/modules/mdm/index.js");
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const deps = { db, config: loadConfig(env) };
  assert.throws(() => register(deps, actor("kiran.j")), { status: 403 });
  assert.throws(() => register(deps, actor("gopal.r"), "OTHER"), {
    status: 403,
  });
  assert.throws(() => register(deps, actor("gopal.r"), "bad value"), {
    status: 422,
  });
  const [a, b] = register(deps, actor("gopal.r"));
  assert.deepEqual(a.counts, {
    inUse: 3980,
    requests: 5,
    duplicates: 9,
    missingTax: 15,
  });
  assert.deepEqual(b.counts, {
    inUse: 2440,
    requests: 3,
    duplicates: 5,
    missingTax: 8,
  });
  for (const [group, title, reference, state, day, owner, step] of [
    [
      a,
      "New item: AAC block 600 × 200 × 150",
      "Code BLK-00128 · asked by stores",
      "checking",
      19,
      "Gopal R",
      "Checked",
    ],
    [
      a,
      "Duplicate: Cement OPC 53 grade",
      "CEM-00004 and CEM-00019",
      "merge needed",
      15,
      "Admin CLS",
      "Checked",
    ],
    [
      a,
      "Supplier: Sri Balaji Tiles",
      "GST and bank checked",
      "approved",
      17,
      "Padma L",
      "Approved",
    ],
    [
      b,
      "New item: elastomeric bearing 500 × 400",
      "Code BRG-00012 · for MR-0207",
      "checking",
      20,
      "Gopal R",
      "Checked",
    ],
    [
      b,
      "Supplier bank change: Krishna Piling",
      "Needs 2 people to check",
      "on hold",
      21,
      "Padma L",
      "Checked",
    ],
    [
      b,
      "Rate update: Fe 550D steel",
      "₹62,400 per t from 1 Jan · quotation",
      "approved",
      16,
      "Ravi S",
      "Live",
    ],
  ]) {
    const row = group.rows.find((r) => r.title === title);
    assert.deepEqual(
      [row.reference, row.state, row.due, row.owner, row.step],
      [reference, state, "2026-12-" + day, owner, step],
    );
  }
});

test("Machinery snapshot preserves the six owned jobs, measured values, approval trails and scoped counts", (t) => {
  const db = setup(t);
  seedTwoProjects(db, env);
  const config = loadConfig(env);
  const deps = withPlant({ db, config });
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  assert.equal(seedPlantRows(db, config), 0);
  assert.equal(seedTwoProjects(db, env), 0);
  assert.throws(
    () => seedPlantRows(db, { ...config, demo: false }),
    /disabled/,
  );
  assert.throws(
    () => seedPlantRows(db, { ...config, mode: "production" }),
    /disabled/,
  );
  const director = actor("ravi.s");
  const projects = readPlant(deps, director);
  assert.deepEqual(
    projects.map((p) => [p.projectId, p.counts]),
    [
      [
        "LVR-A",
        {
          machinesOnSite: 21,
          workingToday: 19,
          documentsDue: 2,
          dieselOverLimit: 1,
        },
      ],
      [
        "NH44-B",
        {
          machinesOnSite: 17,
          workingToday: 14,
          documentsDue: 4,
          dieselOverLimit: 3,
        },
      ],
    ],
  );
  const jobs = projects.flatMap((p) => p.rows);
  assert.deepEqual(
    jobs.map((r) => [r.title, r.reference, r.state, r.due, r.owner, r.step]),
    [
      [
        "Concrete pump CP-1",
        "Hydraulic leak",
        "under repair",
        "2026-12-17",
        "Ganesh P",
        "Checked",
      ],
      [
        "Tower crane TC-2",
        "Shift log, meter 4,612 h",
        "waiting for foreman",
        "2026-12-18",
        "Ganesh P",
        "Checked",
      ],
      [
        "Hoist H-3",
        "Insurance ends 24 Dec",
        "renew insurance",
        "2026-12-24",
        "Ganesh P",
        "Reported",
      ],
      [
        "Excavator EX-4",
        "Diesel 14.2 L/h, limit 12",
        "over limit",
        "2026-12-17",
        "Srinu M",
        "Checked",
      ],
      [
        "Tipper TP-08",
        "Fitness ends 20 Dec",
        "renew fitness",
        "2026-12-20",
        "Srinu M",
        "Reported",
      ],
      [
        "Piling rig PR-2 (hired)",
        "December rent from 26 days",
        "rent draft ready",
        "2026-12-31",
        "Prasad N",
        "Certified",
      ],
    ],
  );
  assert.deepEqual(
    [
      jobs[1].meterMilli,
      jobs[3].litresPerHourMilli,
      jobs[3].limitMilli,
      jobs[5].rentalDays,
    ],
    [4612000, 14200, 12000, 26],
  );
  assert.equal(jobs[5].designation, titles.PLAN);
  assert.equal(new Set(jobs.map((r) => r.number)).size, 6);
  for (const job of jobs) {
    assert.equal(job.approval, "SUBMITTED");
    assert.ok(job.instanceId);
    assert.match(job.code, /^(EQ|EXC)-\d{5}$/);
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM core_number_issues WHERE number=? AND project_id=?",
        )
        .get(job.number, job.projectId).n,
      1,
    );
  }
  const protocol = workflow(deps);
  const request = protocol.protocol(actor("ganesh.p"), {
    docType: "PLANT_RECORD",
    docId: jobs[0].id,
  });
  const result = protocol.transition(
    actor("ramesh.p"),
    request.taskId,
    "act",
    { action: "return", comment: "Confirm the maintenance date" },
    "plant-return",
  );
  assert.equal(result.status, "RETURNED");
  assert.equal(seedPlantRows(db, config), 0);
  assert.equal(
    readPlant(deps, actor("ganesh.p"))[0].rows[0].approval,
    "RETURNED",
  );
  assert.throws(() => readPlant(deps, actor("kiran.j")), { status: 403 });
  db.prepare(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.plant.register' AND scope='company'",
  ).run();
  assert.throws(() => readPlant(deps, director), { status: 404 });
  assert.throws(() => seedPlantRows(db, config), { status: 404 });
  assert.ok(verifyAudit(db, "CLS"));
});

test("Estimates, released resource prices, open items and stale references are derived by project",t=>{
const db=setup(t);
seedTwoProjects(db,env);
const deps={db,config:loadConfig(env)};
const read=(p)=>register(estScope(deps,identity(db,db.prepare("SELECT * FROM iam_users WHERE login='lakshmi.k'").get()),p));
const a=read("LVR-A"),b=read("NH44-B");
assert.equal(read("all").rows.length,6);
assert.deepEqual(a.totals,{inProgress:2,unpriced:14,stale:3,waiting:2});
assert.deepEqual(b.totals,{inProgress:2,unpriced:15,stale:6,waiting:1});
const ra=a.rows.find(r=>r.source_code==="RA-0231");
assert.equal(ra.resources.length,6);
assert.equal(ra.direct_paise,583470);
assert.equal(ra.unit_paise,676825);
assert.equal(ra.state,"RELEASED");
assert.equal(a.rows.find(r=>r.source_code==="EST-0012").selling_paise,147850000000);
assert.equal(b.rows.find(r=>r.source_code==="EX-4").analyses,3);
assert.equal(seedTwoProjects(db,env),0);
});

test("Projects seed imports all six assignments once and refuses non-demo environments",async(t)=>{
 const {seedProjRows}=await import("../seeds/demo/proj.js");
 const db=setup(t), config=loadConfig(env);
 assert.throws(()=>seedProjRows(db,{...config,demo:false}));
 assert.throws(()=>seedProjRows(db,{...config,mode:"production"}));
 seedTwoProjects(db,env);
 const data=db.prepare(`SELECT r.project_id,r.reference,r.title,r.category,r.description,r.due_on,u.name,r.stage
   FROM proj_records r JOIN ui_work_items i ON r.id=i.id AND r.project_id=i.project_id AND r.company_id=i.company_id AND r.owner_id=i.user_id
   JOIN iam_users u ON u.company_id=r.company_id AND u.id=r.owner_id
   WHERE r.featured=1 AND r.deleted_at IS NULL ORDER BY r.reference`).all();
 assert.deepEqual(data.map(Object.values),[
   ["LVR-A","CR-07","Clubhouse design change","Design","Needs approval","2026-12-19","Anitha R",1],
   ["NH44-B","M-09","Pier P7 pile cap","Substructure","3 days late","2026-12-15","Venkat S",2],
   ["NH44-B","M-11","Girder launching plan","Superstructure","On track","2027-01-10","Prasad N",1],
   ["LVR-A","M-14","Tower B slab 11 casting","Structure","On track","2026-12-22","Ramesh P",2],
   ["LVR-A","M-15","Lift shaft handover to vendor","Services","Waiting on vendor","2026-12-28","Kiran J",2],
   ["NH44-B","R-04","Land strip at Ch 2+300","Land","Waiting on NHAI","2026-12-31","Venkat S",1],
 ]);
 assert.equal(seedProjRows(db,config),0);
 db.prepare("UPDATE proj_projects SET done=63 WHERE code='LVR-A'").run();
 assert.equal(seedTwoProjects(db,env),0);
 assert.equal(db.prepare("SELECT done FROM proj_projects WHERE code='LVR-A'").get().done,63);
});
test("Project setup provisions approved contracts, mapped quantities, defects and stage payments once",async t=>{
 const {seedProjSetupRows,demoContract}=await import("../seeds/demo/proj-setup.js");
 const {fromClauses}=await import("../src/client/modules/proj/contractTerms.js");
 const db=setup(t),config=loadConfig(env);
 assert.throws(()=>seedProjSetupRows(db,{...config,demo:false}));
 assert.throws(()=>seedProjSetupRows(db,{...config,mode:"production"}));
 seedTwoProjects(db,env);
 for(const [i,id] of ["LVR-A","NH44-B"].entries()){
 const data=demoContract(i,18);
 const contract=db.prepare("SELECT * FROM proj_contracts c JOIN proj_projects p ON p.company_id=c.company_id AND p.code=c.project_id WHERE c.project_id=?").get(id);
 assert.deepEqual([contract.contract_type,contract.value_paise,contract.start_date,contract.end_date,contract.retention_bp,contract.advance_bp,contract.dlp_months,contract.tender_id,contract.approval,contract.lifecycle],i?["EPC",86000000000,"2025-06-15","2027-12-31",500,1000,48,null,"APPROVED","Execution"]:["ITEM_RATE",148000000000,"2025-03-01","2027-09-30",500,500,12,null,"APPROVED","Execution"]);
 const clauses=fromClauses(db.prepare("SELECT * FROM proj_clauses WHERE project_id=?").all(id));
 assert.deepEqual(clauses,data.terms);
 assert.deepEqual(db.prepare("SELECT part FROM proj_payment_stages WHERE project_id=? GROUP BY part,parent_code HAVING sum(weight_bp)<>10000").all(id),[]);
 assert.equal(db.prepare("SELECT sum(amount_paise) n FROM proj_payment_stages WHERE project_id=? AND achieved_bp=10000").get(id).n,i?34142000000:67488000000);
 assert.equal(db.prepare("SELECT sum(amount_paise) n FROM proj_payment_parts WHERE project_id=?").get(id).n,contract.value_paise);
 assert.equal(db.prepare("SELECT count(*) n FROM proj_defects WHERE project_id=?").get(id).n,i?2:3);
 }
 assert.equal(db.prepare("SELECT count(*) n FROM proj_milestones").get().n,123);
 assert.equal(db.prepare("SELECT withheld_paise FROM proj_milestones m JOIN proj_records r ON r.id=m.record_id WHERE reference='M-04'").get().withheld_paise,860000000);
 assert.deepEqual(db.prepare("SELECT w.code FROM proj_boq_lines l JOIN proj_contract_versions v ON l.record_id=v.record_id JOIN proj_wbs w ON l.wbs_id=w.id ORDER BY w.code").all().map(r=>r.code),["LVR-A.03.001","LVR-A.03.004","LVR-A.04.002","NH44-B.03.002","NH44-B.04.001","NH44-B.05.003"]);
 assert.equal(seedProjSetupRows(db,config),0);
 assert.deepEqual(db.prepare("SELECT project_id,received_on,amount_paise,recovered_paise FROM bill_advances WHERE activation_id IS NOT NULL ORDER BY received_on").all().map(Object.values),[
   ["LVR-A","2025-03-20",7400000000,5150000000],
   ["NH44-B","2025-07-10",4300000000,2920000000],
   ["NH44-B","2025-10-14",4300000000,0],
 ]);
 assert.deepEqual(db.prepare("SELECT event_name,count(*),sum(amount_paise) FROM core_posting_queue WHERE module='proj' AND state='WAITING' GROUP BY event_name ORDER BY event_name").all().map(Object.values),[
   ["proj.advance.received",3,16000000000],["proj.advance.recovered",2,8070000000],["proj.milestone.withheld",1,860000000]
 ]);
 // Site work: the desk of each project and the hindrances, one still open.
 assert.deepEqual(db.prepare("SELECT project_id,state,count(*) FROM site_work_items GROUP BY 1,2 ORDER BY 1,2").all().map(Object.values),[
   ["LVR-A","ASSIGNED",3],["LVR-A","CLOSED",3],["LVR-A","WORKING",2],
   ["NH44-B","ASSIGNED",3],["NH44-B","BLOCKED",1],["NH44-B","ON_HOLD",1],["NH44-B","REVIEW",1],["NH44-B","WORKING",1]
 ]);
 assert.deepEqual(db.prepare("SELECT reference,state,cause,days_lost,working_days FROM site_hindrances ORDER BY reference").all().map(Object.values),[
   ["HND-0006","CLOSED","WEATHER",52,45],["HND-0007","CLOSED","SUBCONTRACTOR",2,2],["HND-0008","OPEN","CLIENT",null,null]
 ]);
 assert.equal(db.prepare("SELECT count(*) n FROM site_work_item_events").get().n,37); // The welding of a pile cage, which waits for its permit (ERP-115), ten steps of the two older items (ERP-092)
 assert.equal(seedTwoProjects(db,env),0);
});

test("Tenders: the rows of both projects, the bid capacity, the opening and the schedule sets", async (t) => {
  const { withBd } = await import("../src/server/modules/bd/index.js");
  const { tenderList, tenderRecord, tenderWork } = await import("../src/server/modules/bd/tenderRead.js");
  const db = setup(t), config = loadConfig(env);
  seedTwoProjects(db, env);
  const deps = withBd({ db, config, clock: () => Date.parse("2026-12-20T04:30:00Z") });
  const ravi = identity(db, db.prepare("SELECT * FROM iam_users WHERE login='ravi.s'").get());
  const tenders = tenderList(deps, ravi).rows, id = (ref) => tenders.find((r) => r.reference === ref).id;
  const record = (ref) => tenderRecord(deps, ravi, id(ref));
  // Five of the six rows of the work list. The hand-over waits for the Director.
  assert.deepEqual(
    tenderWork(deps, ravi).rows.map((r) => [r.reference, r.word, r.amountPaise, r.due]).filter((r) => !["TDR-0023", "TDR-0027"].includes(r[0])),
    [
      ["AW-0006", "SUBMITTED", 85950000000, "2026-12-18"],
      ["Q-3", "SENT", null, "2026-12-19"],
      ["EMD-0031", "SUBMITTED", 1512000000, "2026-12-20"],
      ["TDR-0026", "GO_NO_GO", 42600000000, "2026-12-21"],
      ["TDR-0021", "IN_APPROVAL", 151200000000, "2026-12-23"],
    ],
  );
  const towers = record("TDR-0021"), bridge = record("TDR-0018");
  const capacity = towers.eligibility.find((e) => e.code === "BID_CAPACITY");
  assert.deepEqual([capacity.oursPaise, capacity.met], [412000000000, "YES"]);
  assert.deepEqual([towers.decision.reference, towers.decision.decision, towers.decision.score, towers.decision.advice, towers.decision.state], ["BD-0019", "GO", 73, "GO", "APPROVED"]);
  assert.equal(towers.submissionAt, "2026-12-23T09:30:00.000Z");
  assert.deepEqual(towers.queries.map((q) => q.state), ["ANSWERED", "ANSWERED", "SENT"]);
  assert.deepEqual([towers.bid.reference, towers.bid.checklist.length, towers.bid.quotePaise], ["SUB-0021", 3, 147850000000]);
  assert.equal(towers.documents.length, 8);
  assert.deepEqual([bridge.decision.reference, bridge.decision.score], ["BD-0014", 78]);
  assert.deepEqual([bridge.bid.receipt, bridge.bid.submittedAt], ["CPPP-ACK-2026-118374", "2026-11-28T08:42:00.000Z"]);
  assert.deepEqual(
    bridge.results.map((r) => [r.rank, r.name ?? "CLS Infra", r.aboveMilli === null ? null : (r.aboveMilli / 1000).toFixed(2)]),
    [[1, "CLS Infra", "0.00"], [2, "Deccan Bridgeways", "1.58"], [3, "Krishna Valley Infra", "3.11"], [4, "Tungabhadra Constructions", "5.18"], [null, "Nallamala Roads", null]],
  );
  assert.equal(record("TDR-0027").boq.items, 184);
  assert.deepEqual(
    ["TDR-0027", "TDR-0026", "TDR-0023"].map((ref) => record(ref).schedules.map((x) => (x.name ?? x.ownPlace) + (x.useAs === "COMPARE" ? " (compare)" : ""))),
    [["CPWD-DSR-CIV 2023", "CPWD-DSR-EM 2023", "CPWD-HORT 2023"], ["MORTH-SDB 2019", "APRB-SSR-RB 2024-25", "APRB-SSR-RB 2025-26 (compare)"], ["CPWD-HORT 2023", "Hyderabad"]],
  );
  // The closed tenders of the year: place and distance from the lowest bid.
  assert.deepEqual(
    ["TDR-0011", "TDR-0014", "TDR-0015", "TDR-0019"].map((ref) => {
      const r = record(ref), ours = r.results.find((x) => x.ours);
      return [r.stage, ours?.rank ?? null, ours ? ours.aboveMilli : null];
    }),
    [["LOST", 3, 4200], ["WON", 1, 0], ["NO_BID", null, null], ["LOST", 2, 1800]],
  );
  // The guarantee and the fees that were paid stand in the queue of Accounts.
  assert.deepEqual(
    db.prepare("SELECT doc_no,event_name,amount_paise FROM core_posting_queue WHERE module='bd' ORDER BY doc_no").all().map(Object.values),
    [["EMD-0027", "bd.post.bg_issued", 884000000], ["FEE-0028", "bd.post.tender_fee_paid", 5000000], ["FEE-0032", "bd.post.tender_fee_paid", 2500000]],
  );
  assert.equal(seedTwoProjects(db, env), 0);
  assert.ok(verifyAudit(db, "CLS"));
});
