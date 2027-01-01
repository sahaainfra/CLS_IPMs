import test from "node:test";
import assert from "node:assert/strict";
import { login, db, deps, actor } from "./helpers/catchup.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withMdm } from "../src/server/modules/mdm/index.js";
import { files } from "../src/server/modules/core/files/service.js";
import { certificate } from "../seeds/demo/plant.js";
import {
  partnerTax,
  payableAccount,
} from "../src/server/modules/mdm/partnerMaster.js";
import {
  checkChange,
  createChange,
} from "../src/server/modules/mdm/partnerChanges.js";
import { codeOnline } from "./helpers/code.js";
import { readStatutory } from "../src/server/modules/mdm/partnerPages.js";
import { onHold } from "../src/server/modules/proc/vendors.js";
import { writePage } from "../src/server/modules/mdm/pages.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { partnerChange, statutoryDifferences } from "../src/shared/partners.js";
const root = "mdm/partners/",
  changes = "mdm/partner-changes/",
  number = "000009876543",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  sessions = new Map();
async function as(who) {
  if (!sessions.has(who)) sessions.set(who, await login(who));
  return sessions.get(who);
}
const paper = (who, projectId = "LVR-A") =>
  files(withMdm(deps)).generatedPdf(
    actor(who),
    { projectId, name: "paper.pdf" },
    certificate("Test paper " + crypto.randomUUID(), "as filed"),
    crypto.randomUUID(),
  ).id;
const bank = (more = {}) => ({
  holder: "Krishna Cement Distributors",
  ifsc: "SBIN0DEMO02",
  type: "CURRENT",
  accountNumber: number,
  ...more,
});
async function act(id, who, action = "approve", status = 200) {
  const api = await as(who),
    { protocol } = await api(changes + id);
  if (action === "approve") codeOnline(deps, actor(who), protocol);
  return api(
    "workflow/tasks/" + protocol.taskId + "/act",
    "POST",
    { action, comment: "Checked with the papers" },
    status,
  );
}
const everything = () =>
  db
    .prepare(
      "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .all()
    .flatMap(({ name }) =>
      db
        .prepare('SELECT * FROM "' + name + '"')
        .all()
        .filter((r) => JSON.stringify(r).includes(number))
        .map(() => name),
    );

test("PAN format, the PAN inside the GSTIN and the other numbers of a partner", async () => {
  const maker = await as("sunil.t"),
    path = root + "SKA/statutory",
    now = await maker(path);
  assert.equal(now.badges.pan, "MISSING");
  assert.equal(now.statutory.gstins[0].gstin, "36DEMOA0005A1Z1");
  const good = {
    legalName: "Sai Krishna Aggregates",
    pan: "DEMOA0005A",
    gstins: [
      { gstin: "36DEMOA0005A1Z1", status: "ACTIVE", checkedOn: "2026-12-01" },
    ],
  };
  const send = (more) =>
    maker(
      path,
      "PUT",
      { reason: "Papers of the firm", statutory: { ...good, ...more } },
      422,
    );
  for (const more of [
    { pan: "" },
    { pan: "DEMOA005A" },
    { pan: "ABCDE1234F" },
    { pan: "DEMOA0006A" },
    { legalName: "" },
    { gstins: [{ gstin: "36DEMOA0005A1X1" }] },
    { gstins: [{ gstin: "25DEMOA0005A1Z1" }] },
    { gstins: [good.gstins[0], good.gstins[0]] },
    { gstins: [{ ...good.gstins[0], checkedOn: "2099-01-01" }] },
    { tan: "HYDA1234" },
    { companyNo: "12345" },
    { msme: { no: "UDYAM-1", category: "SMALL", certifiedOn: "2024-01-01" } },
    { msme: { no: "UDYAM-TS-00-0000099", category: "BIG" } },
    {
      ldc: {
        no: "L-1",
        section: "194X",
        rateBp: 50,
        from: "2026-04-01",
        to: "2027-03-31",
        limitPaise: 100,
      },
    },
    { surprise: true },
  ])
    await send(more);
  await maker(path, "PUT", { reason: "x", statutory: good }, 422);
  await maker(path, "PUT", { reason: "Papers of the firm" }, 422);
  assert.equal(
    one("SELECT count(*) n FROM mdm_partner_changes WHERE partner_code='SKA'")
      .n,
    0,
  );
  // One GSTIN for each state, and the fourth letter tells who holds the PAN.
  const key = crypto.randomUUID(),
    body = {
      reason: "Papers of the firm",
      statutory: {
        ...good,
        tan: "hyda12345b",
        companyNo: "AAB-1234",
        gstins: [...good.gstins, { gstin: "37DEMOA0005A1Z3" }],
      },
    },
    change = await maker(path, "PUT", body, 200, key);
  assert.deepEqual(await maker(path, "PUT", body, 200, key), change);
  assert.match(change.reference, /^PCR-\d{4}$/);
  assert.deepEqual(
    change.protocol.steps.map((s) => s.state),
    ["WAITING", "SKIPPED"],
  );
  assert.ok(
    change.statutory.some(
      (r) => r.label === "PAN" && r.old === "" && r.new === "DEMOA0005A",
    ),
  );
  // The master keeps the old values until the approval.
  assert.equal((await maker(path)).statutory.pan, "");
  await maker(path, "PUT", body, 409);
  await act(change.id, "sunil.t", "approve", 403);
  await act(change.id, "suresh.b", "approve", 403);
  await act(change.id, "lakshmi.v");
  const after = await maker(path);
  assert.equal(after.statutory.pan, "DEMOA0005A");
  assert.equal(after.statutory.tan, "HYDA12345B");
  assert.deepEqual(
    after.statutory.gstins.map((g) => g.stateCode),
    ["36", "37"],
  );
  assert.ok(
    one(
      "SELECT 1 FROM wf_outbox WHERE event='mdm.partner.statutory_changed' AND json_extract(payload,'$.partnerCode')='SKA'",
    ),
  );
  assert.ok(
    one(
      "SELECT 1 FROM ntf_approval_alerts WHERE doc_type=? AND doc_id=?",
      partnerChange,
      change.id,
    ),
  );
  assert.equal((await maker(root + "TILES/statutory")).holder, "Company");
  await maker(
    path,
    "PUT",
    { reason: "Papers again", statutory: after.statutory },
    422,
  );
});

test("two GSTINs of one state are two lines of the comparison", () => {
  const gst = (gstin) => ({
      gstin,
      stateCode: "36",
      tradeName: "",
      status: "ACTIVE",
      checkedOn: "",
    }),
    first = gst("36DEMOA0005A1Z1"),
    rows = statutoryDifferences(
      { gstins: [first] },
      { gstins: [first, gst("36DEMOA0005A2Z1")] },
    );
  assert.deepEqual(
    rows.map((r) => [r.label, r.old, r.new]),
    [
      ["GSTIN · Telangana 2", "", "36DEMOA0005A2Z1"],
      ["GSTIN status · Telangana 2", "", "Active"],
    ],
  );
});

test("the same PAN, GSTIN or bank account on two partners is refused, unless they are one group", async () => {
  const maker = await as("sunil.t"),
    finance = await as("lakshmi.v"),
    path = root + "SRW/statutory",
    v = {
      legalName: "Shield Roof Waterproofing",
      pan: "DEMOA0005A",
      gstins: [{ gstin: "36DEMOA0005A1Z9" }],
    };
  const refused = (r) => fetchError(maker, r);
  assert.match(
    await refused([
      path,
      "PUT",
      { reason: "Papers of the firm", statutory: v },
    ]),
    /^PAN already used by Sai Krishna Aggregates$/,
  );
  assert.match(
    await refused([
      root + "SRW/banks",
      "POST",
      {
        reason: "New account of the firm",
        bank: bank({
          holder: "Shield Roof",
          ifsc: "HDFC0DEMO01",
          accountNumber: "000003100712",
          proof: { fileId: paper("sunil.t") },
        }),
      },
    ]),
    /^Bank account already used by Sri Balaji Tiles$/,
  );
  const group = { partner: "SKA", reason: "Same owner, two trade names" };
  await maker(root + "SRW/group", "POST", group, 403);
  await finance(root + "SRW/group", "POST", { partner: "SRW" }, 422);
  const linked = await finance(root + "SRW/group", "POST", group, 201);
  assert.deepEqual(
    linked.map((r) => r.name),
    ["Sai Krishna Aggregates"],
  );
  await finance(root + "SRW/group", "POST", group, 409);
  const change = await maker(path, "PUT", {
    reason: "Papers of the firm",
    statutory: v,
  });
  await act(change.id, "lakshmi.v");
  assert.equal((await maker(path)).statutory.pan, "DEMOA0005A");
  // The first page of a partner asks the same question.
  assert.throws(
    () =>
      writePage(
        withMdm(deps),
        actor("gopal.r"),
        "partners",
        {
          projectId: "LVR-A",
          fields: {
            code: "TWICE",
            name: "Second firm",
            kind: "Supplier",
            city: "Hyderabad",
            gstin: "36DEMCT0012A1Z1",
          },
        },
        "create",
      ),
    /GSTIN already used by Sri Balaji Tiles/,
  );
});
async function fetchError(api, [path, method, body]) {
  try {
    await api(path, method, body, 200);
  } catch (e) {
    const { message } = JSON.parse(
      e.message.slice(e.message.indexOf("{")).split("\n")[0],
    );
    return message;
  }
  assert.fail("Not refused");
}

test("a bank change needs both approvals, waits for the bank check and starts the cooling days", async () => {
  const maker = await as("sunil.t"),
    finance = await as("lakshmi.v"),
    head = await as("suresh.b"),
    path = root + "KCD/banks",
    s = store(deps, actor("lakshmi.v")),
    proof = { fileId: paper("sunil.t") };
  for (const more of [
    { ifsc: "SBIN1DEMO02" },
    { accountNumber: "12345678" },
    { accountNumber: undefined },
    { holder: "" },
    { type: "GOLD" },
    { proof: null },
  ])
    await maker(
      path,
      "POST",
      { reason: "First account of the firm", bank: bank({ proof, ...more }) },
      422,
    );
  const change = await maker(
    path,
    "POST",
    { reason: "First account of the firm", bank: bank({ proof }) },
    201,
  );
  // The bank and the branch come from the IFSC master.
  assert.deepEqual(
    change.bank.rows
      .filter((r) => ["Bank", "Branch"].includes(r.label))
      .map((r) => r.new),
    ["State Bank of India", "Kurnool"],
  );
  assert.equal(change.last4, "6543");
  assert.ok(!JSON.stringify(change).includes(number));
  assert.equal((await maker(path)).accounts.length, 0);
  assert.match(
    onHold(s, { code: "KCD", name: "Krishna Cement" }),
    /bank change/,
  );
  assert.equal(
    payableAccount(s, "KCD", "2026-12-29").why,
    "No bank account on the partner master",
  );
  // Nobody approves an account that was not checked, and the maker checks nothing.
  await act(change.id, "lakshmi.v", "approve", 422);
  await maker(changes + change.id + "/check", "POST", { name: "Krishna" }, 403);
  await finance(changes + change.id + "/check", "POST", {}, 422);
  const other = await finance(changes + change.id + "/check", "POST", {
    name: "K Cement Traders",
  });
  assert.equal(other.bank.check.state, "NAME_DIFFERS");
  const checked = await finance(changes + change.id + "/check", "POST", {
    name: "KRISHNA CEMENT  DISTRIBUTORS.",
  });
  assert.equal(checked.bank.check.state, "NAME_MATCHES");
  await act(change.id, "lakshmi.v");
  await act(change.id, "lakshmi.v", "approve", 403);
  assert.equal((await maker(path)).accounts.length, 0);
  await act(change.id, "suresh.b");
  const {
    accounts: [account],
    coolingDays,
  } = await finance(path);
  assert.equal(coolingDays, 7);
  assert.equal(account.primary, true);
  assert.equal(account.last4, "6543");
  assert.equal(account.cooling, true);
  assert.equal(
    (Date.parse(account.payableFrom) - Date.parse(account.changedOn)) /
      86400000,
    7,
  );
  assert.equal(onHold(s, { code: "KCD", name: "Krishna Cement" }), "");
  // One day before and the day itself.
  const day = (n) =>
    new Date(Date.parse(account.changedOn) + n * 86400000)
      .toISOString()
      .slice(0, 10);
  assert.equal(payableAccount(s, "KCD", day(6)).ready, false);
  assert.equal(payableAccount(s, "KCD", day(7)).ready, true);
  const event = JSON.parse(
    one(
      "SELECT payload FROM wf_outbox WHERE event='mdm.partner.bank_changed' AND json_extract(payload,'$.partnerCode')='KCD'",
    ).payload,
  );
  assert.equal(event.payableFrom, account.payableFrom);
  assert.equal(event.last4, "6543");
  // The full number: only the Finance Head, and every reading is written down.
  const reads = () =>
    one(
      "SELECT count(*) n FROM core_audit WHERE entity LIKE 'mdm_partner_%' AND after_json LIKE '%Viewed the full account number%'",
    ).n;
  const before = reads();
  for (const api of [maker, finance])
    for (const url of [
      path + "/" + account.id + "/number",
      changes + change.id + "/number",
    ])
      await api(url, "GET", undefined, 403);
  assert.equal(reads(), before);
  assert.equal(
    (await head(path + "/" + account.id + "/number")).number,
    number,
  );
  assert.equal((await head(changes + change.id + "/number")).number, number);
  assert.equal(reads(), before + 2);
  // The cheque shows the number too. Who opens it is written down.
  const cheque = (who) => {
      const service = files(withCtr(withMdm(deps))),
        url = new URL(
          service.get(actor(who), proof.fileId).downloadUrl,
          "http://erp",
        );
      return service.download(
        actor(who),
        proof.fileId,
        Object.fromEntries(url.searchParams),
      );
    },
    opened = () =>
      one(
        "SELECT count(*) n FROM core_audit WHERE entity='core_files' AND record_id=? AND after_json LIKE '%Viewed registration document%'",
        proof.fileId,
      ).n;
  assert.throws(() => cheque("gopal.r"), { status: 403 });
  assert.equal(opened(), 0);
  cheque("lakshmi.v");
  assert.equal(opened(), 1);
  // It is nowhere in the database as it was typed, and in no other answer.
  assert.deepEqual(everything(), []);
  for (const url of [
    path,
    root + "KCD/statutory",
    "mdm/partners",
    "mdm/partner-changes",
    changes + change.id,
    "workflow/protocol?docType=" + partnerChange + "&docId=" + change.id,
    "mdm/pages/partners/record?id=" +
      one("SELECT id FROM mdm_catalog WHERE page='partners' AND code='KCD'").id,
  ])
    for (const api of [maker, finance, head])
      assert.ok(!JSON.stringify(await api(url)).includes(number), url);
  assert.ok(verifyAudit(db, "CLS"));
});

test("sent back, corrected without typing the number again, withdrawn", async () => {
  const maker = await as("sunil.t"),
    finance = await as("lakshmi.v"),
    head = await as("suresh.b"),
    made = await maker(
      root + "NCT/banks",
      "POST",
      {
        reason: "First account of the firm",
        bank: bank({
          holder: "Nalgonda Cement",
          accountNumber: "000001112223",
          proof: { fileId: paper("sunil.t") },
        }),
      },
      201,
    ),
    path = changes + made.id;
  await finance(path + "/check", "POST", { name: "Nalgonda Cement" });
  await act(made.id, "lakshmi.v", "return");
  const back = await maker(path);
  assert.equal(back.state, "RETURNED");
  assert.equal(back.form.bank.last4, "2223");
  assert.ok(!JSON.stringify(back.form).includes("sealed"));
  assert.ok(!(await finance(path)).form);
  const { action, last4, ...fields } = back.form.bank;
  const body = {
    version: back.version,
    reason: "The name as on the cheque",
    bank: { ...fields, holder: "Nalgonda Cement Traders" },
  };
  await finance(path, "PUT", body, 403);
  await maker(path, "PUT", { ...body, version: 1 }, 409);
  const again = await maker(path, "PUT", body);
  assert.equal(again.state, "SUBMITTED");
  assert.equal(again.protocol.cycle, 2);
  // A new name needs a new check.
  assert.equal(again.bank.check.state, "NOT_CHECKED");
  assert.equal((await head(path + "/number")).number, "000001112223");
  await finance(path + "/withdraw", "POST", { reason: "Not ours" }, 403);
  await maker(path + "/withdraw", "POST", {}, 422);
  const gone = await maker(path + "/withdraw", "POST", {
    reason: "The firm keeps its account",
  });
  assert.equal(gone.state, "WITHDRAWN");
  assert.equal((await maker(root + "NCT/banks")).accounts.length, 0);
});

test("another main account and a stopped account", async () => {
  const maker = await as("sunil.t"),
    path = root + "TILES/banks",
    [first] = (await maker(path)).accounts,
    d = withCtr(withMdm(deps)),
    ask = (body, status = 201) =>
      maker(
        path,
        "POST",
        { reason: "The firm asked for it", bank: body },
        status,
      );
  await ask({ action: "PRIMARY", bankId: first.id }, 422);
  await ask({ action: "PRIMARY", bankId: "none" }, 422);
  const add = await ask(
    bank({
      holder: "Sri Balaji Tiles",
      accountNumber: "000004445556",
      primary: false,
      proof: { fileId: paper("sunil.t") },
    }),
  );
  checkChange(d, actor("lakshmi.v"), add.id, { failed: true });
  await act(add.id, "lakshmi.v");
  await act(add.id, "suresh.b");
  const two = (await maker(path)).accounts;
  assert.deepEqual(
    two.map((r) => [r.last4, r.primary, r.check.state]),
    [
      ["0712", true, "NAME_MATCHES"],
      ["5556", false, "FAILED"],
    ],
  );
  await ask({ action: "STOP", bankId: first.id }, 422);
  await ask(
    bank({
      accountNumber: "000004445556",
      proof: { fileId: paper("sunil.t") },
    }),
    422,
  );
  const move = await ask({ action: "PRIMARY", bankId: two[1].id });
  assert.deepEqual(
    move.protocol.steps.map((s) => s.state),
    ["WAITING", "PENDING"],
  );
  await act(move.id, "lakshmi.v");
  await act(move.id, "suresh.b");
  const now = await maker(path);
  assert.equal(now.accounts[0].last4, "5556");
  assert.equal(now.payment.why, "The name on the bank account is not checked");
  const stop = await ask({ action: "STOP", bankId: first.id });
  await act(stop.id, "lakshmi.v");
  await act(stop.id, "suresh.b");
  assert.deepEqual(
    (await maker(path)).accounts.map((r) => r.state),
    ["ACTIVE", "STOPPED"],
  );
  // Finance checks the account that failed once more.
  const finance = await as("lakshmi.v");
  await maker(path + "/" + two[1].id + "/check", "POST", { name: "x" }, 403);
  const after = await finance(path + "/" + two[1].id + "/check", "POST", {
    name: "Sri Balaji Tiles",
  });
  assert.equal(after.accounts[0].check.state, "NAME_MATCHES");
});

test("the lower deduction certificate shows 30 days before it ends, and not 31", async () => {
  const at = (day) =>
    readStatutory(
      { ...withMdm(deps), clock: () => Date.parse(day + "T05:00:00Z") },
      actor("lakshmi.v"),
      "BES",
    );
  const demo = at("2026-12-18");
  assert.equal(demo.daysLeft, 20);
  assert.equal(demo.badges.ldc, "EXPIRING");
  assert.equal(at("2026-12-07").badges.ldc, "CHECKED");
  assert.equal(at("2026-12-08").badges.ldc, "EXPIRING");
  assert.equal(at("2027-01-07").badges.ldc, "EXPIRING");
  assert.equal(at("2027-01-08").badges.ldc, "EXPIRED");
  const s = store(deps, actor("lakshmi.v"));
  assert.equal(partnerTax(s, "BES", "2027-01-07").ldc.rateBp, 50);
  assert.equal(partnerTax(s, "BES", "2027-01-08").ldc, null);
  assert.equal(partnerTax(s, "GCA", "2026-12-18").msme.category, "MEDIUM");
  // The register of the subcontractors goes by the master.
  const firm = one(
    "SELECT r.* FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE p.code='BES'",
  );
  assert.equal(firm.lower_tds_no, "DEMO-LDC-014");
  assert.equal(firm.lower_tds_bp, 50);
  assert.equal(firm.lower_tds_to, "2027-01-07");
});

test("options switch a part off, and only Finance changes them", async () => {
  const maker = await as("sunil.t"),
    finance = await as("lakshmi.v"),
    path = "mdm/partner-settings",
    set = (key, value, status = 200, api = finance) =>
      api(path, "PUT", { key, value, reason: "Test of the option" }, status);
  const before = await maker(path);
  assert.deepEqual(
    before.options.map((o) => o.on),
    [true, true, true, true],
  );
  assert.equal(before.canChange, false);
  await set("mdm.opt.pan_required", false, 403, maker);
  await set("mdm.opt.unknown", false, 422);
  await set("fin.pay.cooling_days", 61, 422);
  await finance(path, "PUT", { key: "mdm.opt.msme_flag", value: false }, 422);
  const s = store(deps, actor("lakshmi.v"));
  await set("mdm.opt.ldc_tracking", false);
  assert.equal((await maker(root + "BES/statutory")).badges.ldc, null);
  assert.equal(partnerTax(s, "BES", "2026-12-18").ldc, null);
  assert.equal((await maker("mdm/partners?filter=expiring")).total, 0);
  await set("mdm.opt.ldc_tracking", true);
  assert.equal(
    (await maker("mdm/partners?filter=expiring")).rows[0].code,
    "BES",
  );
  assert.equal((await set("fin.pay.cooling_days", 10)).coolingDays, 10);
  assert.equal((await maker(root + "GCA/banks")).coolingDays, 10);
  await set("fin.pay.cooling_days", 7);
  await set("mdm.opt.pan_required", false);
  const change = await maker(root + "NCT/statutory", "PUT", {
    reason: "The firm gave no PAN",
    statutory: {
      legalName: "Nalgonda Cement Traders",
      pan: "",
      gstins: [],
    },
  });
  await maker(changes + change.id + "/withdraw", "POST", {
    reason: "Only a trial",
  });
  await set("mdm.opt.pan_required", true);
});

test("rights and projects", async () => {
  const lake = await as("sunil.t"),
    bridge = await as("anand.k"),
    pm = await as("ramesh.p"),
    path = root + "RSS/statutory";
  for (const url of [
    path,
    root + "RSS/banks",
    "mdm/partners",
    "mdm/partner-changes",
    "mdm/partner-settings",
    "mdm/ifsc/SBIN0DEMO02",
  ])
    await pm(url, "GET", undefined, 403);
  await lake(path, "GET", undefined, 403);
  await lake(root + "NONE/statutory", "GET", undefined, 404);
  await lake("mdm/partners?projectId=NH44-B", "GET", undefined, 403);
  assert.equal((await bridge(path)).statutory.pan, "DEMOB0001A");
  const body = { reason: "Not my project", statutory: { pan: "DEMOB0001A" } };
  await lake(path, "PUT", body, 403);
  await pm(path, "PUT", body, 403);
  const waiting = one(
    "SELECT id FROM mdm_partner_changes WHERE partner_code='PILING'",
  ).id;
  await lake(changes + waiting, "GET", undefined, 403);
  await lake(changes + waiting + "/check", "POST", { name: "x" }, 403);
  const mine = await lake("mdm/partners");
  assert.ok(mine.rows.every((r) => r.project === "LVR-A"));
  assert.ok(!JSON.stringify(mine.rows).includes("DEMOA0001A"));
  assert.equal(
    (await lake("mdm/partners?search=demoa0001a")).rows[0].code,
    "GCA",
  );
  await lake("mdm/partners?filter=nothing", "GET", undefined, 422);
  await lake("mdm/partners?size=900", "GET", undefined, 422);
  assert.deepEqual(await lake("mdm/ifsc/HDFC0DEMO01"), {
    ifsc: "HDFC0DEMO01",
    bank: "HDFC Bank",
    branch: "Hyderabad",
  });
});

test("the two lists on paper, for the person who opens the partners", async () => {
  const maker = await as("sunil.t"),
    query = "?projectId=LVR-A&page=1&size=500",
    list = await maker("mdm/reports/partner-statutory" + query),
    made = await maker("mdm/reports/partner-changes" + query);
  assert.equal(list.rows.length, list.total);
  const tiles = list.rows.find((r) => r.code === "TILES");
  assert.equal(tiles.msme, "Small");
  assert.match(tiles.last4, /^\d{4}$/);
  assert.ok(!JSON.stringify(list).includes("DEMCT0012A"));
  assert.ok(made.rows.some((r) => r.reference === "PCR-0001"));
  for (const report of [list, made])
    assert.ok(!JSON.stringify(report).includes("000003100712"));
  const manager = await as("ramesh.p");
  await manager("mdm/reports/partner-statutory" + query, "GET", undefined, 403);
});

test("the demo change of the bank waits, holds the payments, and reaches the subcontractor", async () => {
  const finance = await as("lakshmi.v"),
    head = await as("suresh.b"),
    maker = await as("anand.k"),
    { rows } = await finance("mdm/partners?filter=waiting"),
    row = rows.find((r) => r.code === "PILING");
  assert.ok(row.waiting);
  const id = one(
      "SELECT id FROM mdm_partner_changes WHERE partner_code='PILING'",
    ).id,
    c = await finance(changes + id);
  assert.equal(c.last4, "0472");
  assert.deepEqual(c.bank.rows[0], {
    label: "Account ending",
    type: "text",
    old: "0045",
    new: "0472",
  });
  assert.equal(c.bank.check.state, "NOT_CHECKED");
  assert.equal(c.protocol.waitingWith.names[0], "Lakshmi V");
  const firm = one(
      "SELECT r.id FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE p.code='PILING'",
    ).id,
    registration = "ctr/subcontractors/" + firm;
  // Two doors to one number are not open at the same time.
  await maker(
    registration + "/changes",
    "POST",
    { fields: { address: "New yard" } },
    422,
  );
  await finance(changes + id + "/check", "POST", { name: "Krishna Piling" });
  await act(id, "lakshmi.v");
  await act(id, "suresh.b");
  const form = await finance(registration + "?projectId=NH44-B");
  // The number was typed on the partner master: its last digits are enough here.
  assert.equal(form.fields.accountNumber, "•••• 0472");
  assert.equal(form.fields.bank, "State Bank of India");
  assert.equal(
    (await head(registration + "?projectId=NH44-B")).fields.accountNumber,
    "000002600472",
  );
  assert.ok(form.history.some((h) => /Partner master PCR-/.test(h.reason)));
  // The maker of the registration sends the hidden number back untouched.
  const q = await maker(
    registration + "/changes",
    "POST",
    { fields: { address: "New yard", accountNumber: "•••• 0472" } },
    201,
  );
  assert.ok(q.requestId);
  assert.equal(
    (await head(registration + "?projectId=NH44-B")).proposed.accountNumber,
    "000002600472",
  );
  await maker(
    root + "PILING/banks",
    "POST",
    {
      reason: "Another account of the firm",
      bank: bank({ proof: { fileId: paper("anand.k", "NH44-B") } }),
    },
    409,
  );
});

test("a registration writes the master, and what the master knows is not typed again", async () => {
  const maker = await as("sunil.t"),
    d = withCtr(withMdm(deps)),
    admin = actor("gopal.r"),
    draft = writePage(
      d,
      admin,
      "partners",
      {
        projectId: "LVR-A",
        fields: {
          code: "FORM",
          name: "Form Works",
          kind: "Subcontractor",
          city: "Hyderabad",
        },
      },
      "create",
    ),
    wf = workflow(d);
  let step = writePage(d, admin, "partners", draft, "submit");
  for (const who of ["lakshmi.v", "suresh.b"])
    step = wf.transition(
      actor(who),
      step.taskId,
      "act",
      { action: "approve" },
      crypto.randomUUID(),
    );
  const change = createChange(
    d,
    actor("sunil.t"),
    "FORM",
    {
      reason: "Papers of the firm",
      statutory: {
        legalName: "Form Works LLP",
        pan: "DEMFW0044A",
        gstins: [{ gstin: "36DEMFW0044A1Z4" }],
        msme: {
          no: "UDYAM-TS-00-0000044",
          category: "MICRO",
          certifiedOn: "2024-01-01",
        },
      },
      bank: bank({
        holder: "Form Works LLP",
        accountNumber: "000007770044",
        proof: { fileId: paper("sunil.t") },
      }),
    },
    crypto.randomUUID(),
  );
  checkChange(d, actor("lakshmi.v"), change.id, { name: "Form Works LLP" });
  await act(change.id, "lakshmi.v");
  await act(change.id, "suresh.b");
  const made = await maker(
      "ctr/subcontractors",
      "POST",
      { projectId: "LVR-A", partner: "FORM", fields: { name: "Form Works" } },
      201,
    ),
    { proposed } = await maker("ctr/subcontractors/" + made.id);
  assert.equal(proposed.pan, "DEMFW0044A");
  assert.equal(proposed.msmeCategory, "MICRO");
  assert.equal(proposed.gst[0].gstin, "36DEMFW0044A1Z4");
  assert.equal(proposed.accountNumber, "•••• 0044");
  assert.equal(proposed.ifsc, "SBIN0DEMO02");
  // A number of a supplier stops a registration too.
  await maker(
    "ctr/subcontractors",
    "POST",
    { projectId: "LVR-A", pan: "DEMCT0012A" },
    422,
  );
  assert.equal(
    one(
      "SELECT count(*) n FROM ctr_subcontractor_requests WHERE json_extract(proposal,'$.accountNumber') IS NOT NULL",
    ).n,
    0,
  );
});

test("a new name of the partner keeps its tax details, and the GSTIN has one door", async () => {
  const admin = await as("gopal.r"),
    url = "mdm/pages/partners",
    { rows } = await admin(url + "?projectId=LVR-A&search=DTT"),
    live = await admin(url + "/record?id=" + rows[0].id);
  assert.equal(live.fields.statutory, undefined);
  const edit = (fields) => ({
    ...live,
    fields: { ...live.fields, ...fields },
    reason: "The firm changed its name",
    reasonType: "CORRECTION",
  });
  await admin(url, "PUT", edit({ gstin: "36DEMOA0004A1Z7" }), 422);
  const draft = await admin(url, "PUT", edit({ name: "Deccan Steel Traders" })),
    submitted = await admin(url + "/submit", "POST", draft);
  let task = submitted.taskId;
  for (const who of ["lakshmi.v", "suresh.b"])
    task = (
      await (
        await as(who)
      )("workflow/tasks/" + task + "/act", "POST", {
        action: "approve",
      })
    ).taskId;
  const now = await admin(root + "DTT/statutory");
  assert.equal(now.partner.name, "Deccan Steel Traders");
  assert.equal(now.statutory.pan, "DEMOA0004A");
});
