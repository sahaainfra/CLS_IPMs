import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import {
  openingType,
  subOptions,
  subSettings,
} from "../src/shared/subcontracts.js";
import { applies, chains } from "../src/server/platform/workflow/chains.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { chainContext, nextNumber } from "../src/server/modules/ctr/service.js";
import { taxLinesFor } from "../src/server/modules/ctr/taxLines.js";
import { ctrOption, settingOf } from "../src/server/modules/ctr/values.js";
import { isEnabled } from "../src/server/modules/core/flags.js";
import { store } from "../src/server/modules/updates/store.js";
const url = "ctr/opening-work-orders",
  send = url + "/import";
const deps = withCtr({ db, config: { mode: "test", demo: true } });
const scope = (who, projectId) => ({
  deps,
  actor: actor(who),
  s: store(deps, actor(who)),
  projectId,
});
const s = scope("rajesh.b", "LVR-A").s;
const one = (sql, ...args) => db.prepare(sql).get(...args);
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
// What is ordered, less what came and what was given up.
const committed = (project) =>
  one(
    "SELECT coalesce(sum(CASE kind WHEN 'COMMITTED' THEN amount_paise ELSE -amount_paise END),0) n FROM bud_cost_entries WHERE project_id=? AND deleted_at IS NULL",
    project,
  ).n;
const row = (more) => ({
  subcontractor: "BHC",
  orderNo: "WO-0009",
  orderedOn: "2026-09-01",
  type: "Item rate",
  description: "Kerb laying",
  wbs: "LVR-A.03.004",
  unit: "m³",
  quantity: "10.500",
  rate: "1,200.50",
  certified: "2",
  ...more,
});
const file = (dryRun, ...rows) => ({ projectId: "LVR-A", dryRun, rows });

test("the work orders placed before the ERP are approved and committed once", async () => {
  const anil = await as("anil.m");
  const read = async (projectId) =>
    (await anil(url + "?projectId=" + projectId)).rows
      .filter((r) => /^WOP-000[123]$/.test(r.reference))
      .map((r) => [
        r.reference,
        r.state,
        r.amountPaise,
        r.certifiedPaise,
        r.openPaise,
        r.retentionPaise,
        r.advanceLeftPaise,
      ])
      .sort();
  assert.deepEqual(await read("LVR-A"), [
    [
      "WOP-0001",
      "APPROVED",
      21096800_00,
      15819500_00,
      5277300_00,
      790975_00,
      527730_00,
    ],
  ]);
  assert.deepEqual(await read("NH44-B"), [
    [
      "WOP-0002",
      "APPROVED",
      14554000_00,
      10941700_00,
      3612300_00,
      547085_00,
      361230_00,
    ],
    ["WOP-0003", "CLOSED", 0, 0, 0, 112400_00, 0],
  ]);
  const entries = db
    .prepare(
      "SELECT doc_no,kind,wbs_code,sum(amount_paise) paise FROM bud_cost_entries WHERE doc_no LIKE 'WOP-%' GROUP BY 1,2,3 ORDER BY 1,3",
    )
    .all()
    .map((r) => [r.doc_no, r.kind, r.wbs_code, r.paise]);
  // The open value only: what was certified before the ERP is no actual cost.
  assert.deepEqual(entries, [
    ["WOP-0001", "COMMITTED", "LVR-A.03.004", 1957200_00],
    ["WOP-0001", "COMMITTED", "LVR-A.04.002", 3320100_00],
    ["WOP-0002", "COMMITTED", "NH44-B.03.002", 3612300_00],
  ]);
  // 450.00 is the first aid of a closed incident of the demo (ERP-123).
  assert.equal(committed("LVR-A"), 153323010_00 - 450_00);
  const steel = one(
    "SELECT f.issued_milli-f.accounted_milli n FROM ctr_wo_free_issue f JOIN ctr_work_orders o ON o.id=f.work_order_id WHERE o.reference='WOP-0001'",
  );
  assert.equal(steel.n, 0);
  const { rows: firms } = await anil("ctr/subcontractors?projectId=NH44-B");
  assert.deepEqual(
    firms.map((r) => [r.reference, r.state, r.tds.rateBp]),
    [
      ["SCR-0002", "APPROVED", 200],
      ["SCR-0003", "APPROVED", 100],
      ["SCR-0007", "APPROVED", 200],
      ["SCR-0008", "APPROVED", 200],
    ],
  );
  assert.ok(!JSON.stringify(firms).includes("DEMO"));
});
test("each row of the file is OK or says what is wrong", async () => {
  const rajesh = await as("rajesh.b"),
    before = one("SELECT count(*) n FROM ctr_work_orders").n;
  const answer = await rajesh(
    send,
    "POST",
    file(
      true,
      row(),
      row({ orderNo: "A", subcontractor: "NOBODY" }),
      row({ orderNo: "B", subcontractor: "SSE" }),
      row({ orderNo: "C", wbs: "LVR-A.99.001" }),
      row({ orderNo: "D", certified: "10.501" }),
      row({ orderNo: "E", rate: "0" }),
      row({ orderNo: "F", quantity: "1.2345" }),
      row({ orderNo: "G", type: "Cost plus" }),
      row({ orderNo: "H", advancePaid: "100", advanceRecovered: "101" }),
      row({ orderNo: "I", orderedOn: "2027-09-01" }),
      row({ type: "Lump sum" }),
      row({ orderNo: "WO-0001" }),
      row({ orderNo: "J", freeItem: "Gold" }),
      row({ orderNo: "K", budgetLine: "Something else" }),
      row({
        orderNo: "L",
        status: "Closed",
        quantity: "",
        rate: "",
        retentionHeld: "5000",
      }),
    ),
  );
  assert.deepEqual(
    answer.rows.map((r) => r.word),
    [
      "OK",
      "Unknown subcontractor",
      "The subcontractor is not approved",
      "Unknown WBS code",
      "Certified more than ordered",
      "The rate is 0",
      "Check the quantity",
      "Check the type: item rate, labour rate or lump sum",
      "More advance recovered than paid",
      "Check the work order date",
      "The rows of one work order differ",
      "Already imported",
      "Unknown free issue item",
      "Not in the approved budget",
      "OK",
    ],
  );
  assert.equal(answer.ready, 2);
  assert.deepEqual(
    answer.orders.map((o) => [
      o.orderNo,
      o.leftOut,
      o.openPaise,
      o.retentionPaise,
    ]),
    [
      ["WO-0009", 1, 10204_25, 0],
      ["L", 0, 0, 5000_00],
    ],
  );
  assert.equal(one("SELECT count(*) n FROM ctr_work_orders").n, before);
  const none = file(false, row({ rate: "0" }));
  await rajesh(send, "POST", none, 422);
  await rajesh(send, "POST", file(true, ...Array(501).fill(row())), 422);
});
test("the import is approved by Commercial, Finance and the Project Director", async () => {
  const rajesh = await as("rajesh.b"),
    anil = await as("anil.m"),
    lakshmi = await as("lakshmi.v"),
    mahesh = await as("mahesh.r"),
    before = committed("LVR-A");
  const key = crypto.randomUUID(),
    body = file(false, row({ retentionHeld: "120.05" })),
    { documents } = await rajesh(send, "POST", body, 201, key);
  assert.equal(documents.length, 1);
  // The same request again makes nothing more.
  const again = await rajesh(send, "POST", body, 201, key);
  assert.deepEqual(again.documents, documents);
  const [{ id }] = documents;
  const act = async (who, status = 200, action = "approve") => {
    const { taskId } = await anil(
      "workflow/protocol?docType=" + openingType + "&docId=" + id,
    );
    return who(
      "workflow/tasks/" + taskId + "/act",
      "POST",
      { action, comment: "Agrees with the paper" },
      status,
    );
  };
  await act(rajesh, 403);
  await act(mahesh, 403);
  await act(anil);
  await act(anil, 403);
  await act(lakshmi);
  assert.equal(committed("LVR-A"), before);
  await act(mahesh);
  assert.equal(committed("LVR-A"), before + 10204_25);
  assert.equal(
    one("SELECT state FROM ctr_work_orders WHERE id=?", id).state,
    "APPROVED",
  );
  await rajesh(send, "POST", file(false, row()), 422);
});
test("only the right people see and import the work orders", async () => {
  const naresh = await as("naresh.p");
  await naresh(url + "?projectId=LVR-A", "GET", undefined, 403);
  const { canImport } = await (await as("pavan.r"))(url + "?projectId=LVR-A");
  assert.equal(canImport, false);
  for (const who of ["pavan.r", "sunil.t", "anil.m"])
    await (
      await as(who)
    )(send, "POST", file(true, row()), 403);
  await (
    await as("pavan.r")
  )(url + "?projectId=NH44-B", "GET", undefined, 403);
  db.exec("UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.ctr.p1701'");
  try {
    await (
      await as("anil.m")
    )(url + "?projectId=LVR-A", "GET", undefined, 404);
  } finally {
    db.exec(
      "UPDATE core_feature_flags SET enabled=1 WHERE flag='ff.ctr.p1701'",
    );
  }
  for (let n = 1; n <= 18; n++)
    assert.ok(
      isEnabled(db, "ff.ctr.p17" + String(n).padStart(2, "0"), "test", "CLS"),
    );
});
test("a switch follows the project, then the company, then its default", async () => {
  const anil = await as("anil.m"),
    key = "ctr.opt.safety_penalty",
    reason = "Agreed at the review",
    find = async (projectId) =>
      (await anil("ctr/options?projectId=" + projectId)).options.find(
        (o) => o.key === key,
      );
  assert.equal(subOptions.length, 14);
  assert.deepEqual(
    subOptions.filter((o) => !o.standard).map((o) => o.key),
    ["ctr.opt.price_variation", "ctr.opt.retention_against_bg"],
  );
  assert.equal((await find("LVR-A")).level, "STANDARD");
  const change = (who, level, value, status = 200) =>
    who(
      "ctr/options",
      "PATCH",
      { projectId: "LVR-A", key, level, value, reason },
      status,
    );
  await change(await as("lakshmi.v"), "PROJECT", false, 403);
  await change(await as("rajesh.b"), "PROJECT", false, 403);
  await change(anil, "PROJECT", null, 422);
  await change(anil, "COMPANY", false);
  assert.equal(ctrOption(s, "NH44-B", key), false);
  await change(anil, "PROJECT", true);
  const now = await find("LVR-A");
  assert.deepEqual(
    [now.value, now.company, now.project, now.level, now.changedBy, now.reason],
    [true, false, true, "PROJECT", "Anil M", reason],
  );
  assert.equal((await find("NH44-B")).value, false);
  assert.equal((await change(anil, "PROJECT", null)).level, "COMPANY");
  await change(anil, "COMPANY", null);
  assert.equal(ctrOption(s, "LVR-A", key), true);
  // Every change stays in the audit log.
  assert.equal(
    one(
      "SELECT count(*) n FROM core_audit WHERE entity='ctr_options' AND record_id IN (SELECT id FROM ctr_options WHERE key=?)",
      key,
    ).n,
    4,
  );
});
test("Finance alone changes a setting, and a wrong value is refused", async () => {
  const lakshmi = await as("lakshmi.v"),
    change = (who, key, value, status = 200) =>
      who(
        "ctr/options",
        "PATCH",
        { projectId: "LVR-A", level: "PROJECT", key, value, reason: "By rule" },
        status,
      );
  const settings = (await lakshmi("ctr/options?projectId=LVR-A")).settings.map(
    (r) => [r.key, r.value],
  );
  assert.deepEqual(
    settings,
    subSettings.map((r) => [r.key, r.standard]),
  );
  await change(await as("anil.m"), "ctr.retention_pct", 600, 403);
  await change(await as("mahesh.r"), "ctr.retention_pct", 600, 403);
  await change(lakshmi, "ctr.retention_pct", 10001, 422);
  await change(lakshmi, "ctr.retention_pct", "5", 422);
  await change(lakshmi, "ctr.tax.tds_section", "999Z", 422);
  await change(lakshmi, "ctr.nothing", 1, 422);
  await change(lakshmi, "ctr.retention_pct", 600);
  assert.equal(settingOf(s, "LVR-A", "ctr.retention_pct"), 600);
  assert.equal(settingOf(s, "NH44-B", "ctr.retention_pct"), 500);
  await change(lakshmi, "ctr.retention_pct", null);
  assert.equal(settingOf(s, "LVR-A", "ctr.retention_pct"), 500);
});
test("the narrowest level of a tax line wins and is shown", async () => {
  const lakshmi = await as("lakshmi.v"),
    lines = "ctr/tax-lines?projectId=NH44-B",
    { subcontractors, workOrders } = await lakshmi(lines),
    sri = subcontractors.find((r) => r.name.startsWith("SCR-0003")),
    order = workOrders.find((r) => r.name.startsWith("WOP-0002"));
  const line = async (code, query = "") =>
    (await lakshmi(lines + query)).rows.find((r) => r.code === code);
  const tds = await line("TDS");
  assert.deepEqual(
    [tds.section, tds.section2025, tds.individualBp, tds.otherBp, tds.level],
    ["194C", "393", 100, 200, "STANDARD"],
  );
  assert.equal((await line("TDS", "&subcontractorId=" + sri.id)).rateBp, 100);
  assert.equal((await line("TDS", "&workOrderId=" + order.id)).rateBp, 200);
  assert.deepEqual(
    [(await line("GST")).rateBp, (await line("CESS")).rateBp],
    [1800, 100],
  );
  assert.equal((await line("TCS")).active, false);
  const change = (level, body, status = 200) =>
    lakshmi(
      "ctr/tax-lines/CESS",
      "PATCH",
      { projectId: "NH44-B", level, reason: "Adviser's note", ...body },
      status,
    );
  await change("PROJECT", { rateBp: 50 });
  await change("WORK_ORDER", { active: false }, 422);
  await change("WORK_ORDER", { active: false, workOrderId: order.id });
  assert.deepEqual(
    [(await line("CESS")).rateBp, (await line("CESS")).level],
    [50, "PROJECT"],
  );
  const own = await line("CESS", "&workOrderId=" + order.id);
  assert.deepEqual([own.active, own.level], [false, "WORK_ORDER"]);
  await change("PROJECT", { from: "2026-01-01" }, 422);
  const levy = {
    projectId: "NH44-B",
    level: "PROJECT",
    name: "Welfare fund",
    kind: "DEDUCT",
    base: "GROSS",
    rateBp: 25,
    reason: "State order",
  };
  await (
    await as("anil.m")
  )("ctr/tax-lines", "POST", levy, 403);
  await lakshmi("ctr/tax-lines", "POST", { ...levy, rateBp: null }, 422);
  const made = await lakshmi("ctr/tax-lines", "POST", levy, 201);
  assert.deepEqual(
    [made.code, made.level, made.active, made.adviser],
    ["WELFARE_FUND", "PROJECT", true, "To be confirmed by the tax adviser"],
  );
  await lakshmi("ctr/tax-lines", "POST", levy, 409);
  assert.equal(
    taxLinesFor(s, { projectId: "LVR-A" }, "2026-12-31").some(
      (l) => l.code === "WELFARE_FUND",
    ),
    false,
  );
  // No PAN: the higher rate is a value of Finance, not of the code.
  const bare = {
    ...one("SELECT * FROM ctr_subcontractors WHERE id=?", sri.id),
    pan_status: "NOT_SEEN",
    gst_status: "NOT_REGISTERED",
  };
  const plain = taxLinesFor(
    s,
    { projectId: "NH44-B", subcontractor: bare },
    "2026-12-31",
  );
  assert.equal(plain.find((l) => l.code === "TDS").rateBp, null);
  assert.equal(plain.find((l) => l.code === "GST").active, false);
});
test("the posting queue is open to Finance alone", async () => {
  const { rows } = await (
    await as("lakshmi.v")
  )("ctr/posting-queue?projectId=LVR-A");
  assert.deepEqual(rows, []);
  await (
    await as("anil.m")
  )("ctr/posting-queue?projectId=LVR-A", "GET", undefined, 403);
});
test("the numbers of Subcontracts start where the demo documents start", () => {
  db.exec("BEGIN");
  try {
    for (const [prefix, who, number] of [
      ["SCR", "sunil.t", "SCR-0009"],
      ["WO", "pavan.r", "WO-0007"],
      ["JMS", "kiran.j", "JMS-0001"],
      ["SRA", "pavan.r", "SRA-0001"],
      ["SAD", "pavan.r", "SAD-0001"],
      ["RTR", "pavan.r", "RTR-0001"],
      ["SMR", "naresh.p", "SMR-0001"],
      // SDN-0003 is the draft of NCR-0019 (ERP-107), 0004 and 0005 are penalties (ERP-122).
      ["SDN", "kiran.j", "SDN-0006"],
      ["NDC", "pavan.r", "NDC-0001"],
      ["SCC", "pavan.r", "SCC-0001"],
    ])
      assert.equal(
        nextNumber(scope(who, "LVR-A"), prefix, "try-" + prefix),
        number,
      );
  } finally {
    db.exec("ROLLBACK");
  }
});
test("the chains of Subcontracts skip and add steps by what the paper is", () => {
  const run = (chain, figures) => {
    const context = chainContext(s, "LVR-A", chain, {
      ...figures,
      amountPaise: figures.amount,
    });
    return chains[chain].filter((c) => applies(c, context)).map((c) => c.code);
  };
  const order = ["COMMGR", "PROCMGR", "PM", "FIN"];
  for (const [chain, figures, steps] of [
    ["CTR_WO", { amount: 2499999_99, makerRole: "PROCIC" }, order],
    ["CTR_WO", { amount: 2500000_00, makerRole: "PROCIC" }, [...order, "PD"]],
    [
      "CTR_WO",
      { amount: 100, makerRole: "PROCIC", belowCost: true },
      [...order, "DIR"],
    ],
    [
      "CTR_WORK_CS",
      { amount: 50000000_00, makerRole: "PROCMGR" },
      ["COMMGR", "PM", "FIN", "PD", "DIR"],
    ],
    ["CTR_JMS", { testCheck: false }, ["QS"]],
    ["CTR_JMS", { testCheck: true }, ["QS", "PM"]],
    ["CTR_SUB_BILL", { amount: 100 }, ["SE", "PM", "FIN"]],
    [
      "CTR_SUB_BILL",
      { amount: 2500000_00, siteAccountant: true },
      ["SE", "SACC", "PM", "FIN", "PD"],
    ],
    ["CTR_SUB_BILL", { amount: 100, final: true }, ["SE", "PM", "FIN", "PD"]],
    ["CTR_DEBIT_NOTE", { amount: 99999_99 }, ["PM"]],
    ["CTR_DEBIT_NOTE", { amount: 100000_00 }, ["PM", "PD"]],
    ["CTR_WO_OPENING", {}, ["COMMGR", "FIN", "PD"]],
  ])
    assert.deepEqual(
      run(chain, figures),
      steps,
      chain + JSON.stringify(figures),
    );
});
