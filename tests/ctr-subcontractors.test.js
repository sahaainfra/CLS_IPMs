import { changeOption } from "../src/server/modules/ctr/options.js";
import test from "node:test";
import assert from "node:assert/strict";
import { login, db, startAt } from "./helpers/catchup.js";
// The papers of the demo have fixed days, so the server keeps its own day.
startAt("2027-01-02T06:00:00Z");
const url = "ctr/subcontractors",
  projectId = "LVR-A";
test("scoped draft, replay, duplicate detection, missing papers and selection", async () => {
  const maker = await login("sunil.t"),
    pm = await login("ramesh.p");
  const body = {
    name: "Waterproofing Works",
    projectId,
    constitution: "COMPANY",
    trades: ["Waterproofing"],
  };
  await pm(url, "POST", body, 403);
  const key = crypto.randomUUID(),
    d = await maker(url, "POST", body, 201, key);
  assert.deepEqual(await maker(url, "POST", body, 201, key), d);
  const path = url + "/" + d.id;
  const draft = await maker(path);
  assert.equal(draft.state, "DRAFT");
  assert.equal(draft.fields.name, body.name);
  assert.equal(draft.documents.find((r) => r.type === "deed").required, true);
  await maker(path + "/submit", "POST", {}, 422);
  await pm(path, "PATCH", body, 403);
  for (const kind of ["order", "comparison", "amendment", "payment"])
    await pm(
      path + "/eligibility?projectId=LVR-A&kind=" + kind,
      "GET",
      undefined,
      422,
    );
  const dupe = { projectId, pan: "demof0007a" };
  assert.match((await maker(url + "/check", "POST", dupe)).warning, /Bhavani/);
  await maker(url, "POST", dupe, 422);
  await maker(
    url,
    "POST",
    { projectId, gstStatus: "REGISTERED", gst: [{ gstin: "36DEMOA0007A1Z1" }] },
    422,
  );
  await maker(path, "PATCH", {
    version: 1,
    pan: "ABCDE1111Z",
    accountNumber: "123456780",
  });
  await maker(path, "PATCH", { version: 1 }, 409);
  await maker(url, "POST", { projectId, accountNumber: "123456780" }, 422);
  assert.doesNotMatch(JSON.stringify(await pm(path)), /ABCDE1111Z|123456780/);
  assert.equal((await maker(path)).fields.pan, "ABCDE1111Z");
  assert.ok(
    db
      .prepare(
        "SELECT 1 FROM core_audit WHERE record_id=? AND after_json LIKE '%Viewed registration%'",
      )
      .get(d.id),
  );
});
import { actor, deps } from "./helpers/catchup.js";
import { scheduledRegistrations } from "../src/server/modules/ctr/registrationLife.js";
import { tdsOf } from "../src/server/modules/ctr/taxLines.js";
import { store } from "../src/server/modules/updates/store.js";
import { seedRegistrations } from "../seeds/demo/registrations.js";
const one = (sql, ...args) => db.prepare(sql).get(...args);
const firm = (no) =>
  one("SELECT * FROM ctr_subcontractors WHERE reference=?", "SCR-000" + no);
const sessions = new Map();
async function as(who) {
  if (!sessions.has(who)) sessions.set(who, await login(who));
  return sessions.get(who);
}
async function decide(q, who, action = "approve", status = 200) {
  const api = await as(who),
    p = await api("workflow/protocol?docType=CTR_SUB_REG&docId=" + q);
  return api(
    "workflow/tasks/" + p.taskId + "/act",
    "POST",
    { action, comment: "Check the supporting papers" },
    status,
  );
}
const chain = [
  "padma.l",
  "gopal.r",
  "suresh.k",
  "ramesh.p",
  "anil.m",
  "lakshmi.v",
];
test("eight demo firms, replay, Finance approval, comparison release and two master checks", async () => {
  const n = one("SELECT total_changes() n").n;
  seedRegistrations(db, deps.config);
  assert.equal(one("SELECT total_changes() n").n, n);
  const finance = await as("lakshmi.v"),
    path = url + "/" + firm(5).id;
  const record = await finance(path);
  assert.equal(record.protocol.waitingWith.names[0], "Lakshmi V");
  assert.deepEqual(
    record.protocol.steps.slice(0, 5).map((r) => r.by),
    ["Padma L", "Gopal R", "Suresh K", "Ramesh P", "Anil M"],
  );
  assert.equal(record.protocol.steps.at(-1).state, "SKIPPED");
  assert.equal(record.fields.accountNumber.slice(-4), "3304");
  assert.equal(record.fields.works.length, 3);
  assert.equal(record.tds.rateBp, 200);
  assert.match((await finance(url + "/" + firm(2).id)).hold, /Padma L/);
  await decide(record.id, "lakshmi.v");
  const approved = await finance(path);
  assert.equal(approved.state, "APPROVED");
  assert.equal(approved.comparison.word, "Ready to send");
  assert.equal(approved.comparison.reference, "CS-0023");
  assert.deepEqual(
    JSON.parse(
      one("SELECT details FROM mdm_catalog WHERE code=?", "BANK-" + record.id)
        .details,
    ).checks,
    ["CLS:padma.l", "CLS:gopal.r"],
  );
  assert.equal(
    (await finance(path + "/eligibility?projectId=LVR-A&kind=comparison"))
      .rates[0].ratePaise,
    68000,
  );
  assert.ok(
    one(
      "SELECT 1 FROM wf_outbox WHERE event='ctr.subcontractor.approved' AND json_extract(payload,'$.id')=?",
      record.id,
    ),
  );
});
test("limits and changes keep the approved version, sent back with history and independent reviews", async () => {
  const maker = await as("sunil.t"),
    path = url + "/" + firm(1).id,
    record = await maker(path);
  const limit = path + "/eligibility?projectId=LVR-A&kind=order&amountPaise=";
  await maker(limit + 5000000000);
  await maker(limit + 5000000001, "GET", undefined, 422);
  const change = async (fields) => {
    const q = await maker(path + "/changes", "POST", { fields }, 201);
    await maker(path + "/submit", "POST", {});
    return q.requestId;
  };
  const short = await change({ address: "Updated address" });
  assert.equal((await maker(path)).fields.address, record.fields.address);
  assert.equal((await maker(path)).protocol.steps.length, 1);
  await decide(short, "anil.m");
  assert.equal((await maker(path)).fields.address, "Updated address");
  const q = await change({ class: "A", accountNumber: "000123123123" });
  await decide(q, "sunil.t", "approve", 403);
  await decide(q, "padma.l");
  await decide(q, "padma.l", "approve", 403);
  await decide(q, "gopal.r", "return");
  const returned = await maker(path);
  assert.equal(returned.requestState, "RETURNED");
  assert.notEqual(
    returned.fields.accountNumber,
    returned.proposed.accountNumber,
  );
  await maker(path, "PATCH", {
    version: returned.version,
    fields: { branch: "Hyderabad" },
  });
  await maker(path + "/submit", "POST", {});
  const next = await maker(path);
  assert.equal(next.protocol.cycle, 2);
  assert.ok(next.protocol.history.some((h) => h.action === "return"));
  assert.match(next.hold, /Bank change/);
  for (const step of chain) await decide(q, step);
  assert.equal((await maker(path)).fields.class, "B");
  await decide(q, "ravi.s");
  const done = await maker(path);
  assert.equal(done.fields.class, "A");
  assert.equal(done.hold, "");
  await maker(limit + 5000000001);
});
test("blacklist requires reason and Director, existing orders remain", async () => {
  const maker = await as("sunil.t"),
    id = firm(4).id,
    path = url + "/" + id;
  await maker(path + "/changes", "POST", { kind: "BLACKLIST" }, 422);
  const q = await maker(
    path + "/changes",
    "POST",
    { kind: "BLACKLIST", reason: "Repeated safety breaches" },
    201,
  );
  await maker(path + "/submit", "POST", {});
  for (const step of chain) await decide(q.requestId, step);
  assert.equal((await maker(path)).state, "APPROVED");
  await decide(q.requestId, "ravi.s");
  assert.equal((await maker(path)).state, "BLACKLISTED");
  for (const kind of ["order", "comparison", "amendment"])
    await maker(
      path + "/eligibility?projectId=LVR-A&kind=" + kind,
      "GET",
      undefined,
      422,
    );
});
test("TDS from dated master, PAN and certificate ceiling", () => {
  const s = store(deps, actor("lakshmi.v")),
    day = "2026-12-18",
    r = firm(1);
  const rate = (more) => tdsOf(s, projectId, { ...r, ...more }, day).rateBp;
  assert.equal(rate({ constitution: "HUF" }), 100);
  assert.equal(rate({ constitution: "FIRM" }), 200);
  assert.equal(rate({ pan_status: "NOT_SEEN" }), null);
  changeOption(deps, actor("lakshmi.v"), {
    projectId,
    key: "ctr.tax.tds_no_pan",
    value: 1500,
    level: "PROJECT",
    reason: "Example setting for test",
  });
  assert.equal(rate({ pan_status: "NOT_SEEN" }), 1500);
  const c = {
    lower_tds_bp: 50,
    lower_tds_no: "DEMO-L",
    lower_tds_from: "2026-01-01",
    lower_tds_to: "2026-12-31",
    lower_tds_limit_paise: 10000,
  };
  assert.equal(rate(c), 50);
  assert.equal(rate({ ...c, lower_tds_to: "2026-12-17" }), 200);
  db.exec("SAVEPOINT tds");
  try {
    s.save("ctr_bills", {
      project_id: projectId,
      reference: "TEST-01",
      work_order_id: s.one(
        "SELECT id FROM ctr_work_orders WHERE subcontractor_id=?",
        r.id,
      ).id,
      running_no: 99,
      billed_on: day,
      gross_paise: 10000,
      state: "APPROVED",
    });
    assert.equal(rate(c), 200);
  } finally {
    db.exec("ROLLBACK TO tds; RELEASE tds");
  }
});
test("renewals, due, expired, payment hold and event are idempotent", async () => {
  const finance = await as("lakshmi.v"),
    path = url + "/" + firm(1).id;
  const run = (day) =>
    scheduledRegistrations({
      ...deps,
      clock: () => Date.parse(day + "T04:00:00Z"),
    });
  run("2027-03-16");
  run("2027-03-16");
  assert.equal((await finance(path)).kind, "RENEWAL");
  const meta = () => JSON.parse(firm(1).categories);
  assert.equal(meta().expiry.licence, "Due");
  run("2027-04-01");
  assert.equal(meta().expiry.licence, "Expired");
  assert.match(meta().hold, /Labour licence/);
  assert.equal(firm(1).state, "APPROVED");
  assert.equal(
    one(
      "SELECT count(*) n FROM wf_outbox WHERE event='ctr.subcontractor.hold_changed' AND json_extract(payload,'$.id')=? AND payload LIKE '%Labour licence%'",
      firm(1).id,
    ).n,
    1,
  );
  run("2027-05-01");
  assert.match(meta().hold, /Insurance/);
  assert.equal(firm(1).state, "EXPIRED");
});
test("document rules follow the constitution and trade and submission is enforced on the server", async () => {
  const maker = await as("sunil.t"),
    finance = await as("lakshmi.v");
  const body = {
    projectId,
    key: "ctr.sub.documents",
    level: "PROJECT",
    reason: "Test trade papers",
    value: {
      "*": ["panCard", "cheque"],
      FIRM: ["deed"],
      Electrical: ["licence", "pf"],
    },
  };
  await finance("ctr/options", "PATCH", body);
  const path = url + "/" + firm(6).id,
    r = await maker(path);
  assert.equal(r.documents.find((d) => d.type === "pf").required, true);
  assert.equal(r.documents.find((d) => d.type === "deed").required, true);
  const docs = { ...r.fields.documents };
  delete docs.licence;
  const draft = await maker(
    path + "/changes",
    "POST",
    { fields: { documents: docs } },
    201,
  );
  await maker(path + "/submit", "POST", {}, 422);
  assert.equal(
    one(
      "SELECT state FROM ctr_subcontractor_requests WHERE id=?",
      draft.requestId,
    ).state,
    "DRAFT",
  );
  await finance("ctr/options", "PATCH", { ...body, value: null });
});
test("scoped numbers, files and filtered register", async () => {
  const pm = await as("ramesh.p"),
    finance = await as("lakshmi.v");
  const path = url + "/" + firm(5).id,
    full = await finance(path),
    redacted = await pm(path);
  assert.ok(full.documents.find((d) => d.type === "panCard").url);
  assert.ok(!redacted.documents.find((d) => d.type === "panCard").url);
  assert.ok(redacted.documents.find((d) => d.type === "licence").url);
  const rows = (
    await finance(
      url + "?projectId=LVR-A&trade=Electrical&class=B&status=APPROVED",
    )
  ).rows;
  assert.ok(
    rows.every(
      (r) =>
        r.class === "B" &&
        r.state === "APPROVED" &&
        r.trades.includes("Electrical"),
    ),
  );
  assert.ok(rows.some((r) => r.reference === "SCR-0005"));
  for (const value of [
    full.fields.accountNumber,
    full.fields.pan,
    full.fields.gst[0].gstin,
  ]) {
    assert.ok(!JSON.stringify(rows).includes(value));
    assert.ok(!JSON.stringify(redacted).includes(value));
  }
  await pm(url + "/" + firm(2).id, "GET", undefined, 403);
});
