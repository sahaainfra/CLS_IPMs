import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { db, deps as base, actor, login } from "./helpers/catchup.js";
import { withPlant } from "../src/server/modules/plant/index.js";
import {
  machineServiceCost,
  createBill as createServiceBill,
  scheduledServices,
} from "../src/server/modules/plant/serviceBills.js";
import { files } from "../src/server/modules/core/files/service.js";
import { createBill } from "../src/server/modules/fin/ap.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { billFlag, billType, invoiceKey } from "../src/shared/serviceBills.js";
import { callType, certificateType } from "../src/shared/serviceVisits.js";

const deps = withPlant(base),
  projectId = "LVR-A",
  root = "plant/service-bills",
  visits = "plant/service-visits";
// ganesh.p is the Plant Supervisor, harish.m the operator, anitha.r the
// foreman, ramesh.p the Project Manager, lakshmi.v the Accounts Manager and
// mahesh.r the Project Director.
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const machine = (tag) =>
  db
    .prepare("SELECT id FROM plant_machines WHERE site_tag=? AND project_id=?")
    .get(tag, projectId).id;
const png = readFileSync("seeds/demo/meter-4612.png");
async function attach(who, path, body, status = 201) {
  const f = files(deps).generatedSitePhoto(
    actor(who),
    { projectId, name: "proof.png" },
    png,
    randomUUID(),
  );
  return (await as(who))(
    path + "/files",
    "POST",
    { projectId, fileId: f.id, ...body },
    status,
  );
}
const act = async (who, type, id, action = "approve", status = 200) => {
  const flow = workflow(deps),
    a = actor(who);
  const run = () =>
    flow.transition(
      a,
      flow.protocol(a, { docType: type, docId: id }).taskId,
      "act",
      { action, ...(action === "approve" ? {} : { comment: "Check it" }) },
      randomUUID(),
    );
  return status === 200 ? run() : assert.throws(run, { status });
};
// A visit, taken as far as the test needs it.
async function visit(tag, more = {}, upTo = "certified") {
  const id = randomUUID(),
    maker = await as("anitha.r");
  await maker(
    visits,
    "POST",
    {
      id,
      projectId,
      machineId: machine(tag),
      reason: "BREAKDOWN",
      faultGroup: "HYDRAULIC",
      fault: "Oil leak",
      firmName: "Deccan Pump Service",
      urgent: true,
      urgentReason: "Pour is waiting",
      arrivedAt: "2026-12-10T10:15:00+05:30",
      leftAt: "2026-12-10T16:40:00+05:30",
      workDone: "Hose changed",
      result: "COMPLETED",
      operatorSkip: "No operator on this machine",
      ...more,
    },
    201,
  );
  if (upTo === "recorded") return id;
  await maker(visits + "/" + id + "/call/submit", "POST", { projectId });
  await act("ramesh.p", callType, id);
  if (upTo === "authorised") return id;
  for (const kind of ["BEFORE", "AFTER", "REPORT"])
    await attach("anitha.r", visits + "/" + id, { kind, source: "CAMERA" });
  if ((await maker(visits + "/" + id)).missing.length)
    await (
      await as("harish.m")
    )(visits + "/" + id + "/operator-check", "POST", {
      projectId,
      works: true,
    });
  await maker(visits + "/" + id + "/submit", "POST", { projectId });
  if (upTo === "sent") return id;
  await act("ganesh.p", certificateType, id);
  await act("ramesh.p", certificateType, id);
  return id;
}
let next = 100;
const line = (tag, visitId, more = {}) => ({
  machineId: machine(tag),
  visitId,
  labourPaise: 100000,
  partsPaise: 50000,
  travelPaise: 0,
  taxPaise: 27000,
  ...more,
});
const bill = (lines, more = {}) => ({
  projectId,
  kind: "VISIT",
  firmName: "Deccan Pump Service",
  invoiceNo: "T/" + ++next,
  invoiceDate: "2026-12-11",
  receivedOn: "2026-12-12",
  taxablePaise: 150000,
  cgstPaise: 13500,
  sgstPaise: 13500,
  totalPaise: 177000,
  lines,
  ...more,
});
const create = async (body, status = 201, who = "ganesh.p") =>
  (await as(who))(root, "POST", body, status);
const read = async (id, who = "ganesh.p", status = 200) =>
  (await as(who))(root + "/" + id, "GET", undefined, status);
const change = async (id, body, status = 200, who = "ganesh.p") =>
  (await as(who))(
    root + "/" + id,
    "PATCH",
    { projectId, version: (await read(id)).version, ...body },
    status,
  );
const submit = async (id, status = 200, who = "ganesh.p") =>
  (await as(who))(root + "/" + id + "/submit", "POST", { projectId }, status);
const holds = async (id) => (await read(id)).holds.map((h) => h.key);

test("the lines and the printed figures must add up", async () => {
  const id = await visit("EQ-05", {}, "recorded");
  await create(bill([line("EQ-05", id)], { totalPaise: 177001 }), 422);
  await create(bill([line("EQ-05", id, { partsPaise: 49999 })]), 422);
  await create(
    bill([
      line("EQ-05", id, { taxPaise: 0 }),
      line("EQ-06", null, {
        labourPaise: 0,
        partsPaise: 0,
        travelPaise: 27000,
        taxPaise: 0,
      }),
    ]),
    422,
  );
  // Rounding as printed is part of the total.
  await create(
    bill([line("EQ-05", id, { taxPaise: 27030 })], {
      roundingPaise: 30,
      totalPaise: 177030,
    }),
  );
});
test("an invoice that Accounts entered is not entered again here", async () => {
  const supplier = db
      .prepare(
        "SELECT code,name FROM mdm_catalog WHERE page='partners' AND state='APPROVED' AND code='SVT' AND deleted_at IS NULL",
      )
      .get(),
    paper = { invoiceNo: "SVT/900", firmName: supplier.name };
  createBill(
    withFinance(deps),
    actor("naveen.k"),
    {
      projectId,
      kind: "DIRECT",
      supplier: supplier.code,
      invoiceNo: paper.invoiceNo,
      invoiceDate: "2026-12-11",
      expenseHead: "SITE",
      lines: [{ costCode: "SOH-EST", wbsCode: "LVR-A.01", amountPaise: 150000 }],
      totalPaise: 150000,
    },
    randomUUID(),
  );
  const again = bill([line("EQ-05", null)], paper);
  await create(again, 409);
  assert.throws(
    () => createServiceBill(deps, actor("ganesh.p"), again),
    /already entered: APB/,
  );
});
test("a cost without a machine is refused", async () => {
  await create(bill([line("EQ-05", null, { machineId: null })]), 422);
  await create(bill([]), 422);
  const cash = {
    projectId,
    kind: "CASH",
    spentBy: "Anitha R",
    purpose: "Carrying the hose",
    invoiceDate: "2026-12-11",
    taxablePaise: 5000,
    totalPaise: 5000,
  };
  const own = { labourPaise: 0, partsPaise: 0, travelPaise: 5000, taxPaise: 0 };
  await create({ ...cash, lines: [{ ...own }] }, 422);
  await create({ ...cash, lines: [line("EQ-05", null, own)] }, 422);
});
test("the same invoice is refused, however the number is written", async () => {
  assert.equal(invoiceKey("DPS/02241"), invoiceKey("dps 2241"));
  assert.notEqual(invoiceKey("DPS/2241"), invoiceKey("DPS/2214"));
  await create(bill([line("EQ-05", null)], { invoiceNo: "AB/0077" }));
  await create(
    bill([line("EQ-05", null)], {
      invoiceNo: "ab-77",
      firmName: "DECCAN PUMP  SERVICE.",
    }),
    409,
  );
  await create(
    bill([line("EQ-05", null)], { invoiceNo: "ab-77", firmName: "Other firm" }),
  );
  // The numbers start again in another financial year.
  await create(
    bill([line("EQ-05", null)], {
      invoiceNo: "ab-77",
      invoiceDate: "2026-03-11",
    }),
  );
});
test("what is missing holds the bill in words and never refuses it", async () => {
  const early = await create(bill([line("EQ-06", null)]));
  assert.deepEqual(await holds(early.id), ["NO_VISIT"]);
  const id = await visit("EQ-06", {}, "recorded");
  await change(early.id, { lines: [line("EQ-06", id)] });
  let b = await read(early.id);
  assert.equal(b.state, "HELD");
  assert.deepEqual(
    b.holds.map((h) => h.word),
    ["Call not authorised", "Work not certified"],
  );
  await attach("ganesh.p", root + "/" + early.id, {});
  await submit(early.id, 409);
  // Not completed: only the visit charge, with the Project Manager's reason.
  const not = await visit("EQ-07", {
    result: "NOT",
    remaining: "Seal kit",
    nextOn: "2026-12-27",
  });
  const second = await create(bill([line("EQ-07", not)]));
  assert.deepEqual(await holds(second.id), ["CHARGE", "PM_REASON"]);
  await change(second.id, {
    lines: [
      line("EQ-07", not, {
        labourPaise: 0,
        partsPaise: 0,
        travelPaise: 150000,
      }),
    ],
  });
  assert.deepEqual(await holds(second.id), ["PM_REASON"]);
  await attach("ganesh.p", root + "/" + second.id, {});
  b = await read(second.id);
  assert.equal(b.waiting.key, "QUESTIONS");
  assert.deepEqual(b.waiting.names, ["Ramesh P"]);
  const reason = { pmReasons: [{ position: 0, reason: "Travel is payable" }] };
  await change(second.id, reason, 403);
  await change(second.id, reason, 200, "ramesh.p");
  assert.deepEqual(await holds(second.id), []);
  // A changed amount asks for the reason again.
  await change(second.id, {
    taxablePaise: 149000,
    totalPaise: 176000,
    lines: [
      line("EQ-07", not, {
        labourPaise: 0,
        partsPaise: 0,
        travelPaise: 149000,
      }),
    ],
  });
  assert.deepEqual(await holds(second.id), ["PM_REASON"]);
});
test("a partly done visit, a part bill, warranty and the hire owner", async () => {
  const partly = await visit("EQ-08", {
    result: "PARTLY",
    remaining: "Seal kit",
    nextOn: "2026-12-27",
  });
  const a = await create(bill([line("EQ-08", partly)]));
  assert.deepEqual(await holds(a.id), ["PM_REASON"]);
  await change(
    a.id,
    { pmReasons: [{ position: 0, reason: "Paid for the part done" }] },
    200,
    "ramesh.p",
  );
  assert.deepEqual(await holds(a.id), []);
  const b = await create(bill([line("EQ-08", partly)]));
  assert.deepEqual(await holds(b.id), ["TWICE", "PM_REASON"]);
  assert.deepEqual(await holds(a.id), []);
  assert.equal(
    (await read(b.id)).lines[0].otherBills[0].number,
    (await read(a.id)).number,
  );
  await change(b.id, {
    lines: [line("EQ-08", partly, { partReason: "Part bill" })],
  });
  assert.deepEqual(await holds(b.id), ["PM_REASON"]);
  const s = store(deps, actor("ganesh.p")),
    paper = db
      .prepare("SELECT * FROM plant_documents WHERE current_paper=1 LIMIT 1")
      .get();
  const { id, version, ...fields } = paper;
  for (const k of [
    "company_id",
    "created_at",
    "created_by",
    "updated_at",
    "updated_by",
    "deleted_at",
  ])
    delete fields[k];
  s.save("plant_documents", {
    ...fields,
    project_id: projectId,
    machine_id: machine("EQ-09"),
    type: "WARRANTY",
    file_id: files(deps).generatedSitePhoto(
      actor("ganesh.p"),
      { projectId, name: "warranty.png" },
      png,
      randomUUID(),
    ).id,
    number: "W-" + randomUUID().slice(0, 6),
    issued: "2026-01-01",
    valid_to: "2027-01-01",
  });
  const covered = await visit("EQ-09", { payer: "OWNER" });
  const c = await create(bill([line("EQ-09", covered)]));
  assert.deepEqual(await holds(c.id), ["COVER", "OWNER"]);
  await change(c.id, {
    lines: [
      line("EQ-09", covered, { reason: "Hose is not covered", recover: true }),
    ],
  });
  assert.deepEqual(await holds(c.id), []);
  assert.equal((await read(c.id)).lines[0].visit.cover[0].type, "WARRANTY");
});
test("serviceReadiness names the right person until the bill is paid", async () => {
  const id = await visit("EQ-11", {}, "recorded");
  const { id: b } = await create(bill([line("EQ-11", id)]));
  const at = async () => {
    const r = await read(b);
    assert.equal(r.readiness.length, 10);
    return r.waiting && [r.waiting.key, r.waiting.state, ...r.waiting.names];
  };
  assert.deepEqual(await at(), ["FILE", "MISSING", "Ganesh P"]);
  await attach("ganesh.p", root + "/" + b, {});
  assert.deepEqual(await at(), ["CALL", "MISSING", "Anitha R"]);
  const maker = await as("anitha.r");
  await maker(visits + "/" + id + "/call/submit", "POST", { projectId });
  assert.deepEqual(await at(), ["CALL", "WAITING", "Ramesh P"]);
  await act("ramesh.p", callType, id);
  assert.deepEqual(await at(), ["PROOF", "MISSING", "Anitha R"]);
  for (const kind of ["BEFORE", "AFTER", "REPORT"])
    await attach("anitha.r", visits + "/" + id, { kind, source: "CAMERA" });
  assert.deepEqual(await at(), ["CERTIFIED", "MISSING", "Anitha R"]);
  if ((await maker(visits + "/" + id)).missing.length)
    await (
      await as("harish.m")
    )(visits + "/" + id + "/operator-check", "POST", {
      projectId,
      works: true,
    });
  await maker(visits + "/" + id + "/submit", "POST", { projectId });
  assert.deepEqual(await at(), ["CERTIFIED", "WAITING", "Ganesh P"]);
  await act("ganesh.p", certificateType, id);
  await act("ramesh.p", certificateType, id);
  // The maker hears that nothing holds the bill any more.
  assert.ok(
    db
      .prepare(
        "SELECT 1 FROM ui_work_items WHERE id=? AND completed_at IS NULL",
      )
      .get("plant-bill-ready:" + b + ":send"),
  );
  assert.deepEqual(await at(), ["APPROVED", "MISSING", "Ganesh P"]);
  await submit(b);
  assert.deepEqual(await at(), ["APPROVED", "WAITING", "Ramesh P"]);
  await act("ganesh.p", billType, b, "approve", 403);
  // A rejection needs its reason.
  const step = workflow(deps),
    pm = actor("ramesh.p");
  assert.throws(
    () =>
      step.transition(
        pm,
        step.protocol(pm, { docType: billType, docId: b }).taskId,
        "act",
        { action: "reject" },
        randomUUID(),
      ),
    { status: 422 },
  );
  await act("ramesh.p", billType, b);
  assert.deepEqual(await at(), ["APPROVED", "WAITING", "Lakshmi V"]);
  // A return keeps the bill and its file.
  await act("lakshmi.v", billType, b, "return");
  assert.equal((await read(b)).files.length, 1);
  // Nor can the approval itself send a held bill again.
  await change(b, { lines: [line("EQ-11", null)] });
  assert.throws(
    () =>
      workflow(deps).transition(
        actor("ganesh.p"),
        db
          .prepare("SELECT id FROM wf_instances WHERE doc_id=? AND doc_type=?")
          .get(b, billType).id,
        "resubmit",
        {},
        randomUUID(),
      ),
    { status: 409 },
  );
  await change(b, { lines: [line("EQ-11", id)] });
  await submit(b);
  await act("ramesh.p", billType, b);
  await act("lakshmi.v", billType, b);
  const flow = workflow(deps),
    director = actor("mahesh.r"),
    { taskId } = flow.protocol(director, { docType: billType, docId: b }),
    key = randomUUID();
  for (let i = 0; i < 2; i++)
    flow.transition(director, taskId, "act", { action: "approve" }, key);
  const events = db
    .prepare("SELECT * FROM core_posting_queue WHERE doc_id=?")
    .all(b);
  assert.equal(events.length, 1);
  assert.equal(events[0].event_name, "plant.service_bill.approved");
  assert.equal(events[0].amount_paise, 177000);
  assert.deepEqual(await at(), ["PAID", "MISSING", "Lakshmi V"]);
  const paid = {
    projectId,
    paidOn: "2026-12-20",
    mode: "BANK",
    reference: "UTR 1",
    amountPaise: 177000,
  };
  const pay = async (who, status, more = {}) =>
    (await as(who))(
      root + "/" + b + "/paid-outside",
      "POST",
      { ...paid, ...more },
      status,
    );
  await pay("ganesh.p", 403);
  await pay("mahesh.r", 403);
  await pay("lakshmi.v", 422, { amountPaise: 177001 });
  await pay("lakshmi.v", 200);
  await pay("lakshmi.v", 409);
  assert.equal(await at(), null);
  assert.equal((await read(b)).state, "PAID");
  // The total of the machine is the sum of its approved lines.
  const s = store(deps, actor("ganesh.p")),
    cost = machineServiceCost(s, machine("EQ-11"));
  assert.deepEqual(
    [cost.labour, cost.parts, cost.travel, cost.tax, cost.total],
    [100000, 50000, 0, 27000, 177000],
  );
  const page = await (
    await as("ganesh.p")
  )("plant/equipment/" + machine("EQ-11") + "/service-cost");
  assert.equal(page.all.total, 177000);
  assert.equal(page.lines.at(-1).runningPaise, 177000);
});
test("amounts leave the server only for people who may see costs", async () => {
  const id = await visit("EQ-12", {}, "authorised");
  const { id: b } = await create(bill([line("EQ-12", id)]));
  await attach("ganesh.p", root + "/" + b, {});
  const seen = await read(b, "anitha.r"),
    list = await (await as("anitha.r"))(root + "?projectId=" + projectId),
    waiting = await (
      await as("anitha.r")
    )(root + "/waiting?projectId=" + projectId);
  for (const answer of [seen, list, waiting])
    assert.doesNotMatch(JSON.stringify(answer), /Paise|177000/);
  assert.deepEqual(seen.files, []);
  assert.equal(seen.number, (await read(b)).number);
  await (
    await as("anitha.r")
  )(
    "plant/equipment/" + machine("EQ-12") + "/service-cost",
    "GET",
    undefined,
    403,
  );
  await create(bill([line("EQ-12", id)]), 403, "anitha.r");
  assert.throws(
    () =>
      workflow(deps).protocol(actor("anitha.r"), {
        docType: billType,
        docId: db
          .prepare("SELECT doc_id FROM wf_instances WHERE doc_type=? LIMIT 1")
          .get(billType).doc_id,
      }),
    { status: 403 },
  );
  await read(b, "gopal.k", 403);
});
test("the approver sees whether the repair budget covers the bill", async () => {
  const word = async () =>
      (await read("00000000-0000-4000-8000-000000002002", "prasad.n"))
        .budgetWord,
    line = db
      .prepare(
        "SELECT l.* FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id WHERE l.project_id='NH44-B' AND l.category='EQUIPMENT' AND d.state='APPROVED' LIMIT 1",
      )
      .get();
  assert.equal(await word(), "No budget line");
  const set = db.prepare(
    "UPDATE bud_lines SET cost_code=?,resource=?,amount_paise=? WHERE id=?",
  );
  set.run("PLT-REP", "Plant repair", 2124000, line.id);
  assert.equal(await word(), "Within budget");
  set.run("PLT-REP", "Plant repair", 2123999, line.id);
  assert.equal(await word(), "Over budget");
  set.run(line.cost_code, line.resource, line.amount_paise, line.id);
});
test("the machine register lists every approved line with its machine", async () => {
  const report = await (
    await as("ramesh.p")
  )(
    "plant/reports/service-register?projectId=LVR-A&from=2026-12-01&to=2026-12-31",
  );
  const cash = report.rows.find((r) => r.number === "MSB-0003");
  assert.deepEqual(
    [cash.tag, cash.visit, cash.travel, cash.total],
    ["Concrete pump CP-1", "MSV-0001", 1200, 1200],
  );
  await (
    await as("anitha.r")
  )(
    "plant/reports/service-register?projectId=LVR-A&from=2026-12-01&to=2026-12-31",
    "GET",
    undefined,
    403,
  );
});
test("the session tells the pages that both service pages are on", async () => {
  const { flags } = await (await as("ganesh.p"))("auth/me");
  assert.ok(flags.includes("ff.plant.p1709") && flags.includes(billFlag));
});
test("reminders come once and close when the matter moves on", async () => {
  const id = await visit("EQ-13", {});
  const dated = await create(
    bill([line("EQ-14", null)], { dueOn: "2026-12-30" }),
  );
  const count = (prefix) =>
    db
      .prepare(
        "SELECT count(*) AS n FROM ui_work_items WHERE substr(id,1,?)=? AND completed_at IS NULL AND deleted_at IS NULL",
      )
      .get(prefix.length, prefix).n;
  const later = (days) =>
    withPlant({ ...base, clock: () => Date.now() + days * 86400000 });
  scheduledServices(later(0));
  assert.equal(count("plant-no-bill:" + id), 0);
  scheduledServices(later(8));
  scheduledServices(later(9));
  // The recorder and the Plant Supervisor.
  assert.equal(count("plant-no-bill:" + id), 2);
  assert.equal(count("plant-bill-due:" + dated.id), 2);
  const sent = await visit("EQ-15", {}, "sent"),
    instance = db
      .prepare("SELECT id FROM wf_instances WHERE doc_type=? AND doc_id=?")
      .get(certificateType, sent).id;
  scheduledServices(later(3));
  scheduledServices(later(3));
  assert.equal(count("plant-bill-step:" + instance), 1);
  scheduledServices(later(5));
  assert.equal(count("plant-bill-step:" + instance), 2);
  await act("ganesh.p", certificateType, sent);
  scheduledServices(later(0));
  assert.equal(count("plant-bill-step:" + instance), 0);
  await create(bill([line("EQ-13", id)]));
  assert.equal(count("plant-no-bill:" + id), 0);
});
