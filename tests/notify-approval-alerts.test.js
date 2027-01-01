import assert from "node:assert/strict";
import { randomUUID as key } from "node:crypto";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { config as served } from "./helpers/auth.js";
import { actor, db, login } from "./helpers/catchup.js";
import { demoFiles } from "./helpers/seeded.js";
import { seedApprovalAlerts } from "../seeds/demo/approvalAlerts.js";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { seedPayables } from "../seeds/demo/payables.js";
import { seedPayments } from "../seeds/demo/payments.js";
import { seedPostings } from "../seeds/demo/postings.js";
import { clearLine } from "../src/server/modules/fin/paymentRuns.js";
import { membersOf } from "../src/server/modules/msg/conversations.js";
import { store } from "../src/server/modules/updates/store.js";
import { shortLine } from "../src/server/platform/notify/approval-alerts/cards.js";
import {
  dueAt,
  openAlerts,
  postWaiting,
} from "../src/server/platform/notify/approval-alerts/queue.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
// The alerts of final approvals in the group chats: who is told, what each reader
// sees, and what never leaves a group.
// The payments of the demo read the signatures of their approvers, so this file has
// a store of its own that no other test file empties.
const files = mkdtempDisposableSync(join(tmpdir(), "cls-alerts-"));
after(() => files.remove());
demoFiles(files.path);
served.fileRoot = files.path;
const config = { mode: "test", demo: true, password: "Alerts-test-1", fileRoot: files.path },
  lake = "LVR-A",
  road = "NH44-B",
  sys = { companyId: "CLS", userId: "system" };
let at = "2027-03-10T05:00:00.000Z";
const base = { db, config, clock: () => Date.parse(at) },
  deps = [withCtr, withQa, withInv, withProc, withFinance].reduce((d, add) => add(d), base),
  s = store(deps, sys),
  one = (sql, ...v) => db.prepare(sql).get(...v),
  all = (sql, ...v) => db.prepare(sql).all(...v);
const group = (kind, value) =>
  one(
    `SELECT * FROM msg_conversations WHERE kind=? AND ${{ PROJECT: "project_id", DEPARTMENT: "department", CUSTOM: "title", PERSONAL: "owner_id" }[kind]}=? AND deleted_at IS NULL`,
    kind,
    value,
  );
const paper = (type, no) => one("SELECT * FROM wf_instances WHERE doc_type=? AND doc_no=?", type, no);
const told = (d, cycle = d.cycle) =>
  all(
    "SELECT c.kind,coalesce(c.title,c.department,c.project_id,c.owner_id) name FROM ntf_approval_posts p JOIN msg_conversations c ON c.id=p.conversation_id WHERE p.instance_id=? AND p.cycle=? ORDER BY name",
    d.id,
    cycle,
  ).map((r) => r.name);
const sessions = new Map();
async function as(who) {
  if (!sessions.has(who)) sessions.set(who, await login(who));
  return sessions.get(who);
}
const cardsOf = async (who, c, docNo) =>
  (await (await as(who))("msg/conversations/" + c.id + "/messages")).messages
    .flatMap((m) => m.cards ?? [])
    .filter((x) => !docNo || x.docNo === docNo);
// A paper of the test with its three steps.
function testPaper(project = lake, amount = 500000) {
  const f = workflow(deps),
    docId = key(),
    step = (who, p, action = "approve", body = {}) =>
      f.transition(actor(who), p.taskId, "act", { action, comment: "Checked the paper", ...body }, key());
  let p = f.submit(
    actor("kavitha.n"),
    { docType: "TEST_DOC", docId, docNo: "T-" + docId.slice(0, 4), projectId: project, amount },
    key(),
  );
  const chain = project === lake ? ["ramesh.p", "lakshmi.v", "mahesh.r"] : ["venkat.s", "lakshmi.v", "mahesh.r"];
  return {
    docId,
    get id() {
      return p.instanceId;
    },
    row: () => s.find("wf_instances", p.instanceId),
    back: () => (p = step(chain[0], p, "return")),
    again: () => (p = f.transition(actor("kavitha.n"), p.instanceId, "resubmit", {}, key())),
    first: () => (p = step(chain[0], p)),
    approve() {
      for (const who of chain) p = step(who, p);
      return p;
    },
    rejectAtEnd() {
      p = step(chain[0], p);
      p = step(chain[1], p);
      p = step(chain[2], p, "reject");
    },
    reject: () => (p = step(chain[0], p, "reject")),
  };
}
function route(groups, more = {}) {
  if (!one("SELECT 1 FROM ntf_approval_events WHERE doc_type='TEST_DOC'"))
    s.save("ntf_approval_events", {
      doc_type: "TEST_DOC",
      module: "test",
      title: "Work order",
      department: "ACCOUNTS",
      final_act: "APPROVED",
      sensitivity: "NORMAL",
    });
  const e = one("SELECT * FROM ntf_approval_events WHERE doc_type='TEST_DOC'");
  s.save("ntf_approval_events", { sensitivity: "NORMAL", post_rejected: 0, ...more }, e);
  for (const r of all("SELECT * FROM ntf_approval_routes WHERE doc_type='TEST_DOC' AND deleted_at IS NULL"))
    s.save("ntf_approval_routes", { deleted_at: at }, r);
  for (const g of groups)
    s.save("ntf_approval_routes", {
      doc_type: "TEST_DOC",
      group_kind: g.kind ?? "DEPARTMENT",
      department: g.department ?? null,
      conversation_id: g.conversation ?? null,
      project_id: g.project ?? null,
      show_amount: g.amount ?? 1,
      mode: g.mode ?? "INSTANT",
      active_from: g.from ?? "2026-12-01",
    });
}
before(() => {
  seedAccountsPeople(db, config);
  seedPostings(db, config);
  seedPayables(db, config);
  seedPayments(db, config);
});
test("without the groups of the company no alert is queued, and older approvals stay out", () => {
  const p = testPaper();
  p.approve();
  assert.ok(one("SELECT 1 FROM ntf_approval_alerts WHERE instance_id=?", p.id));
  assert.equal(one("SELECT count(*) n FROM ntf_approval_posts").n, 0);
  assert.ok(seedApprovalAlerts(db, config) > 0);
  assert.equal(seedApprovalAlerts(db, config), 0, "the second run writes nothing");
  assert.deepEqual(told(p.row()), []);
  const old = paper("PROC_RELEASE", "PO-0398");
  assert.deepEqual(told(old), []);
  const count = one("SELECT count(*) n FROM ntf_approval_events").n;
  openAlerts(deps, "CLS");
  assert.equal(one("SELECT count(*) n FROM ntf_approval_events").n, count);
});
test("the last approval of a purchase order posts one card to Lakeview, Purchase and Stores", async () => {
  const d = paper("PROC_RELEASE", "PO-0412");
  assert.deepEqual(told(d), [lake, "PURCHASE", "STORES"]);
  const messages = all("SELECT m.* FROM msg_messages m JOIN ntf_approval_posts p ON p.message_id=m.id WHERE p.instance_id=?", d.id);
  assert.equal(messages.length, 3);
  // The message names the paper and holds nothing of it.
  for (const m of messages) {
    assert.equal(m.body, null);
    const [card, ...more] = JSON.parse(m.cards_json);
    assert.equal(more.length, 0);
    assert.deepEqual(Object.keys(card).sort(), ["cycle", "docId", "docType", "eventId"]);
    assert.ok(!m.cards_json.includes("PO-0412") && !m.cards_json.includes(String(d.amount)));
  }
  const [card] = await cardsOf("ramesh.p", group("PROJECT", lake), "PO-0412");
  assert.equal(card.noAccess, false);
  assert.equal(card.title, "Purchase order");
  assert.equal(
    card.party,
    one("SELECT c.name n FROM proc_orders o JOIN mdm_catalog c ON c.id=o.vendor_id WHERE o.id=?", d.doc_id).n,
  );
  assert.equal(card.amountPaise, d.amount);
  assert.deepEqual(
    card.levels,
    all("SELECT actor_name n FROM wf_history WHERE instance_id=? AND cycle=? AND action='approve' ORDER BY ordinal", d.id, d.cycle).map((x) => x.n),
  );
  assert.equal(card.finalBy.name, card.levels.at(-1));
});
test("a retry and a second run of the job post nothing twice", () => {
  const d = paper("PROC_RELEASE", "PO-0412"),
    n = () => one("SELECT count(*) n FROM msg_messages").n,
    was = n();
  postWaiting(deps, "CLS");
  postWaiting(deps, "CLS");
  assert.equal(n(), was);
  const post = one("SELECT * FROM ntf_approval_posts WHERE instance_id=?", d.id);
  assert.throws(
    () =>
      s.save("ntf_approval_posts", {
        ...Object.fromEntries(
          Object.entries(post).filter(([k]) => !["id", "company_id", "created_at", "created_by", "updated_at", "updated_by", "version"].includes(k)),
        ),
      }),
    /UNIQUE/,
  );
});
test("a paper that was sent back and approved again posts cycle 2", async () => {
  route([{ department: "ACCOUNTS" }]);
  const p = testPaper();
  p.back();
  p.again();
  p.approve();
  const d = p.row();
  assert.equal(d.cycle, 2);
  assert.deepEqual(told(d), ["ACCOUNTS"]);
  assert.deepEqual(told(d, 1), []);
  assert.deepEqual(postWaiting(deps, "CLS"), { posted: 1, failed: 0 });
  const [card] = await cardsOf("lakshmi.v", group("DEPARTMENT", "ACCOUNTS"), d.doc_no);
  assert.equal(card.cycle, 2);
  assert.deepEqual(card.levels, ["Ramesh P", "Lakshmi V", "Mahesh R"]);
  // A kind of paper without a rule on its money shows no figure to anybody.
  assert.equal(card.amountPaise, null);
  assert.equal(card.hidesAmount, true);
});
test("a payroll run is told to HR and Payroll and to Management only, and no push carries its amount", async () => {
  const d = one("SELECT * FROM wf_instances WHERE doc_type='HR_PAYROLL' AND status='APPROVED'"),
    hr = group("DEPARTMENT", "HR_PAYROLL");
  assert.deepEqual(told(d), ["HR_PAYROLL", "MANAGEMENT"]);
  const [card] = await cardsOf("swathi.g", hr, d.doc_no);
  assert.equal(card.amountPaise, d.amount);
  const post = one("SELECT * FROM ntf_approval_posts WHERE instance_id=? AND conversation_id=?", d.id, hr.id);
  assert.equal(shortLine(withAll(), actor("swathi.g"), post).amountPaise, null);
  // Nobody of the sites is in these groups, and a guess of the address says nothing.
  const site = await as("kiran.j");
  assert.deepEqual((await site("msg/conversations")).map((c) => c.kind + (c.project ?? c.title)), ["PROJECT" + lake, "DEPARTMENTSite"]);
  await site("msg/conversations/" + hr.id + "/messages", "GET", undefined, 404);
  await site("ntf/approval-mutes/" + hr.id, "PUT", { mode: "OFF" }, 404);
  await site(`approvals/HR_PAYROLL/${d.doc_id}`, "GET", undefined, 403);
  await site(`approvals/HR_PAYROLL/${d.doc_id}/card`, "GET", undefined, 200).then((x) => {
    assert.equal(x.noAccess, true);
    assert.ok(!JSON.stringify(x).includes(d.doc_no) && !("amountPaise" in x));
  });
});
// The resolvers of payroll live in the whole application: the server of the test has them.
let whole;
function withAll() {
  return (whole ??= { ...deps, workflowResolvers: { ...deps.workflowResolvers, HR_PAYROLL: { canView: () => true } } });
}
test("who may not open the paper sees its kind and No access, on the card and on the page", async () => {
  const d = paper("PROC_RELEASE", "PO-0412"),
    [card] = (await cardsOf("naresh.p", group("DEPARTMENT", "STORES"))).filter((x) => x.title === "Purchase order");
  // The storekeeper has no right on purchase orders.
  assert.equal(card.noAccess, true);
  assert.deepEqual(Object.keys(card).sort(), ["act", "id", "noAccess", "project", "title"]);
  const keeper = await as("naresh.p");
  await keeper(`approvals/PROC_RELEASE/${d.doc_id}`, "GET", undefined, 403);
  // A person of the other project learns not even the project.
  const other = (await cardsOf("yadagiri.m", group("DEPARTMENT", "STORES"))).find((x) => x.title === "Purchase order");
  assert.equal(other.noAccess, true);
  assert.equal(other.project, null);
  // The buyer of NH-44 is in Purchase, and a paper of Lakeview stays closed.
  const buyer = (await cardsOf("anand.k", group("DEPARTMENT", "PURCHASE"))).find((x) => x.title === "Purchase order");
  assert.equal(buyer.noAccess, true);
  assert.ok(!JSON.stringify(buyer).includes("PO-0412"));
  const road = await as("anand.k");
  await road(`approvals/PROC_RELEASE/${d.doc_id}`, "GET", undefined, 403);
});
test("the page of a purchase order shows who approved it and the records beside it", async () => {
  const d = paper("PROC_RELEASE", "PO-0412"),
    pm = await as("ramesh.p"),
    x = await pm(`approvals/PROC_RELEASE/${d.doc_id}`),
    labels = x.linked.nodes.map((n) => n.label);
  assert.equal(x.paper.docNo, "PO-0412");
  assert.equal(x.paper.amountPaise, one("SELECT amount_paise n FROM proc_orders WHERE id=?", d.doc_id).n);
  assert.equal(x.paper.page, "/proc/orders");
  assert.ok(x.paper.wbs.length);
  for (const label of ["Indent", "Comparison of quotes", "Budget line", "Purchase order"]) assert.ok(labels.includes(label), label);
  assert.equal(x.linked.nodes.find((n) => n.own).no, "PO-0412");
  assert.deepEqual(
    x.posted.map((g) => g.title ?? g.project).sort(),
    [lake, "Purchase", "Stores"],
  );
  // The Project Manager is not in Stores, so there is no way back into it.
  assert.equal(x.posted.find((g) => g.title === "Stores").group, null);
  assert.ok(x.posted.find((g) => g.project === lake).group);
  const names = x.history[0].rows.filter((r) => r.action === "approve").map((r) => r.name);
  assert.equal(names.at(-1), x.signOff.authorisedBy.name);
  // The same paper by the name that the chain of the money has for it.
  assert.equal((await pm(`approvals/PROC_ORDER/${d.doc_id}`)).paper.docNo, "PO-0412");
  await pm("approvals/PROC_ORDER/not-there", "GET", undefined, 404);
  await pm("approvals/NO_SUCH_PAPER/x", "GET", undefined, 404);
});
test("a payment run is told at its release, without its amount in the projects", async () => {
  const d = paper("FIN_PAYMENT", "PRP/26-27/0001"),
    projects = JSON.parse(one("SELECT projects FROM fin_pay_runs WHERE id=?", d.doc_id).projects);
  assert.deepEqual(told(d), ["ACCOUNTS", ...projects, "MANAGEMENT"].sort());
  assert.equal(one("SELECT act FROM ntf_approval_posts WHERE instance_id=?", d.id).act, "RELEASED");
  // The run that waits for its second approval told nobody.
  assert.deepEqual(told(paper("FIN_PAYMENT", "PRP/26-27/0002")), []);
  const [inAccounts] = await cardsOf("naveen.k", group("DEPARTMENT", "ACCOUNTS"), d.doc_no);
  assert.equal(inAccounts.amountPaise, d.amount);
  const [inProject] = await cardsOf("naveen.k", group("PROJECT", lake), d.doc_no);
  assert.equal(inProject.amountPaise, null);
  assert.equal(inProject.hidesAmount, true);
  assert.deepEqual(inProject.about, { text: "{n} bills", values: { n: 1, count: 1 } });
  const site = (await cardsOf("ramesh.p", group("PROJECT", lake))).find((x) => x.title === "Payment run");
  assert.equal(site.noAccess, true);
  // The card of one group follows the route of that group, also when it is asked alone.
  const acc = await as("naveen.k"),
    to = `approvals/FIN_PAYMENT/${d.doc_id}/card`;
  assert.equal((await acc(to + "?group=" + group("PROJECT", lake).id)).amountPaise, null);
  assert.equal((await acc(to)).amountPaise, d.amount);
});
test("the page of a payment run lists its bills, the journal and the bank line, each with its own right", async () => {
  const d = paper("FIN_PAYMENT", "PRP/26-27/0001"),
    line = one("SELECT * FROM fin_pay_lines WHERE run_id=? AND state='PAID'", d.doc_id);
  if (!line.cleared_on) clearLine({ ...deps, clock: () => Date.parse("2026-12-19T06:00:00Z") }, actor("naveen.k"), line.id, { reference: "UTR-T-1", day: "2026-12-19" });
  const acc = await as("naveen.k"),
    x = await acc(`approvals/FIN_PAYMENT/${d.doc_id}`),
    of = (label) => x.linked.nodes.filter((n) => n.label === label),
    bill = one("SELECT * FROM fin_ap_bills WHERE id=?", line.source_id),
    journal = one("SELECT * FROM fin_journals WHERE source_type='FIN_PAYMENT_LINE' AND source_id=?", line.id);
  assert.equal(x.paper.amountPaise, one("SELECT sum(paid_paise) n FROM fin_pay_lines WHERE run_id=? AND state='PAID'", d.doc_id).n);
  assert.deepEqual(of("Supplier bill").map((n) => [n.no, n.amountPaise]), [[bill.number, bill.total_paise]]);
  assert.deepEqual(of("Payment").map((n) => n.amountPaise), [line.paid_paise]);
  assert.ok(of("Journal").some((n) => n.no === journal.number && n.amountPaise === journal.debit_paise));
  assert.equal(of("Bank").length, 1);
  assert.equal(of("Bank")[0].amountPaise, line.paid_paise);
  // A bill opens its own approval.
  const to = of("Supplier bill")[0].to,
    next = await acc(`approvals/${to.docType}/${to.docId}`);
  assert.equal(next.paper.docNo, bill.number);
  assert.ok(next.linked.nodes.some((n) => n.label === "Payment"));
  // The Project Manager may open the bill. Payment and journal say their kind only.
  const pm = await (await as("ramesh.p"))(`approvals/${to.docType}/${to.docId}`),
    shut = pm.linked.nodes.filter((n) => n.hidden);
  assert.deepEqual([...new Set(shut.map((n) => n.label))].sort(), ["Journal", "Payment"]);
  for (const n of shut) assert.deepEqual(Object.keys(n).sort(), ["hidden", "key", "label"]);
});
test("a pour card opens its inspection requests, its drawing and its cubes, and each leads back", async () => {
  const d = paper("QA_POUR_CARD", "PC-0047"),
    who = await as("murali.d"),
    x = await who(`approvals/QA_POUR_CARD/${d.doc_id}`),
    request = x.linked.nodes.find((n) => n.label === "Inspection request");
  assert.ok(request && x.linked.nodes.some((n) => n.label === "Drawing for construction"));
  const back = await who(`approvals/${request.to.docType}/${request.to.docId}`);
  assert.ok(back.linked.nodes.some((n) => n.no === "PC-0047"));
});
test("collected cards make one message at the full hour and one in the evening", async () => {
  assert.equal(dueAt("HOURLY", "2026-12-18T04:42:00Z"), "2026-12-18T05:30:00.000Z");
  assert.equal(dueAt("EVENING", "2026-12-18T04:42:00Z", "18:00"), "2026-12-18T12:30:00.000Z");
  assert.equal(dueAt("EVENING", "2026-12-18T12:30:00Z", "18:00"), "2026-12-19T12:30:00.000Z");
  at = "2027-03-11T04:40:00.000Z";
  route([{ department: "ACCOUNTS", mode: "HOURLY" }]);
  const papers = [testPaper(), testPaper(road)];
  for (const p of papers) p.approve();
  const n = () => one("SELECT count(*) n FROM msg_messages WHERE kind='DIGEST'").n,
    was = n();
  assert.deepEqual(postWaiting(deps, "CLS"), { posted: 0, failed: 0 });
  at = "2027-03-11T05:30:00.000Z";
  assert.deepEqual(postWaiting(deps, "CLS"), { posted: 2, failed: 0 });
  assert.equal(n(), was + 1);
  const { messages } = await (await as("lakshmi.v"))("msg/conversations/" + group("DEPARTMENT", "ACCOUNTS").id + "/messages");
  const last = messages.find((m) => m.createdAt === at);
  assert.equal(last.kind, "DIGEST");
  assert.deepEqual(last.cards.map((c) => c.docNo).sort(), papers.map((p) => p.row().doc_no).sort());
});
test("a rejection is told only where the company asks for it, and only at the last step", () => {
  route([{ department: "ACCOUNTS" }]);
  const quiet = testPaper();
  quiet.rejectAtEnd();
  assert.deepEqual(told(quiet.row()), []);
  route([{ department: "ACCOUNTS" }], { post_rejected: 1 });
  const early = testPaper();
  early.reject();
  assert.deepEqual(told(early.row()), []);
  const late = testPaper();
  late.rejectAtEnd();
  assert.deepEqual(told(late.row()), ["ACCOUNTS"]);
  assert.equal(one("SELECT act FROM ntf_approval_posts WHERE instance_id=?", late.id).act, "REJECTED");
  assert.equal(one("SELECT count(*) n FROM ntf_approval_alerts WHERE instance_id=?", late.id).n, 0);
  postWaiting(deps, "CLS");
});
test("a group that cannot be reached fails, waits longer each time and is tried again by a person", async () => {
  const custom = s.save("msg_conversations", { kind: "CUSTOM", title: "Group of the test" });
  s.save("msg_members", { conversation_id: custom, user_id: "CLS:ramesh.p" });
  route([{ kind: "CUSTOM", conversation: custom }, { department: "ACCOUNTS" }]);
  const p = testPaper();
  p.approve();
  const c = s.find("msg_conversations", custom);
  s.save("msg_conversations", { deleted_at: at }, c);
  assert.deepEqual(postWaiting(deps, "CLS"), { posted: 1, failed: 1 });
  const post = () => one("SELECT * FROM ntf_approval_posts WHERE instance_id=? AND conversation_id=?", p.id, custom);
  assert.equal(post().state, "FAILED");
  assert.equal(post().failure, "The group is closed");
  const first = Date.parse(post().due_at) - Date.parse(at);
  at = post().due_at;
  postWaiting(deps, "CLS");
  assert.ok(Date.parse(post().due_at) - Date.parse(at) > first);
  const head = await as("lakshmi.v"),
    log = await head("ntf/approval-posts?status=FAILED");
  assert.equal(log.sums.failed, 1);
  assert.equal(log.rows[0].failure, "The group is closed");
  // The Procurement Manager does not touch the papers of Accounts.
  await (await as("rajesh.b"))(`ntf/approval-posts/${post().id}/retry`, "POST", {}, 403);
  await head(`ntf/approval-posts/${post().id}/retry`, "POST", {});
  assert.equal(post().state, "QUEUED");
  await head(`ntf/approval-posts/${post().id}/retry`, "POST", {}, 409);
  s.save("msg_conversations", { deleted_at: null }, one("SELECT * FROM msg_conversations WHERE id=?", custom));
  at = new Date(Date.now() + 60000).toISOString();
  assert.equal(postWaiting(deps, "CLS").posted, 1);
  assert.equal(post().state, "POSTED");
});
test("each person mutes the cards of a group, and the muting never tells an amount", async () => {
  const c = group("PROJECT", lake),
    pm = await as("ramesh.p"),
    amount = paper("PROC_RELEASE", "PO-0412").amount,
    shown = async (who, no = "PO-0412") => (await cardsOf(who, c, no)).length;
  assert.equal(await shown("ramesh.p"), 1);
  await pm("ntf/approval-mutes/" + c.id, "PUT", { mode: "BELOW", belowPaise: amount });
  assert.equal(await shown("ramesh.p"), 1);
  await pm("ntf/approval-mutes/" + c.id, "PUT", { mode: "BELOW", belowPaise: amount + 1 });
  assert.equal(await shown("ramesh.p"), 0);
  await pm("ntf/approval-mutes/" + c.id, "PUT", { mode: "OFF" });
  assert.equal((await cardsOf("ramesh.p", c)).length, 0);
  assert.equal((await pm("msg/conversations")).find((x) => x.id === c.id).alerts.mode, "OFF");
  await pm("ntf/approval-mutes/" + c.id, "PUT", { mode: "ON" });
  assert.equal(await shown("ramesh.p"), 1);
  await pm("ntf/approval-mutes/" + c.id, "PUT", { mode: "BELOW" }, 422);
  await pm("ntf/approval-mutes/" + c.id, "PUT", { mode: "BELOW", belowPaise: -5 }, 422);
  await pm("ntf/approval-mutes/" + c.id, "PUT", { mode: "SOMETIMES" }, 422);
  // A site engineer may not see the amount: a limit above it must not hide the card.
  const site = await as("harish.m"),
    closed = async () => (await cardsOf("harish.m", c)).filter((x) => x.title === "Purchase order").length;
  const was = await closed();
  assert.ok(was > 0);
  await site("ntf/approval-mutes/" + c.id, "PUT", { mode: "BELOW", belowPaise: amount * 10 });
  assert.equal(await closed(), was);
  // Two people of the demo muted the whole group, and the log counts them.
  assert.equal(one("SELECT muted FROM ntf_approval_posts p WHERE instance_id=? AND conversation_id=?", paper("PROC_RELEASE", "PO-0412").id, c.id).muted, 2);
});
test("the head of a group keeps the confidential cards", async () => {
  route([{ department: "ACCOUNTS" }], { sensitivity: "CONFIDENTIAL" });
  const p = testPaper(),
    c = group("DEPARTMENT", "ACCOUNTS"),
    no = p.row().doc_no;
  p.approve();
  postWaiting(deps, "CLS");
  for (const who of ["lakshmi.v", "naveen.k"]) await (await as(who))("ntf/approval-mutes/" + c.id, "PUT", { mode: "OFF" });
  assert.deepEqual((await cardsOf("lakshmi.v", c)).map((x) => x.docNo).filter((x) => x === no), [no]);
  assert.equal((await cardsOf("naveen.k", c)).length, 0);
  for (const who of ["lakshmi.v", "naveen.k"]) await (await as(who))("ntf/approval-mutes/" + c.id, "PUT", { mode: "ON" });
  route([{ department: "ACCOUNTS" }]);
});
test("a person follows a kind of paper, and gets only the papers that the person may open", async () => {
  s.save("ntf_approval_follows", { user_id: "CLS:mahesh.r", doc_type: "TEST_DOC" });
  s.save("ntf_approval_follows", { user_id: "CLS:srikanth.m", doc_type: "TEST_DOC" });
  const p = testPaper(lake);
  p.approve();
  // Srikanth works at NH-44 only.
  assert.deepEqual(told(p.row()), ["ACCOUNTS", "CLS:mahesh.r"]);
  postWaiting(deps, "CLS");
  const mine = group("PERSONAL", "CLS:mahesh.r"),
    director = await as("mahesh.r");
  assert.ok((await director("msg/conversations")).some((c) => c.id === mine.id));
  await (await as("ramesh.p"))("msg/conversations/" + mine.id + "/messages", "GET", undefined, 404);
  const list = await director("ntf/approval-follows/PROC_RELEASE", "PUT", { following: true });
  assert.equal(list.find((x) => x.docType === "PROC_RELEASE").following, true);
  await director("ntf/approval-follows/PROC_RELEASE", "PUT", { following: false });
  await director("ntf/approval-follows/NOTHING", "PUT", { following: true }, 404);
});
test("phone messages wait in a queue only when the switch is on, and nothing sends them", async () => {
  const n = () => one("SELECT count(*) n FROM ntf_push_queue").n;
  assert.equal(n(), 0);
  const boss = await as("ravi.s"),
    put = (b, status) => boss("ntf/approval-settings", "PUT", b, status),
    usual = { phonePush: false, headsKeep: true, eveningAt: "18:00" };
  assert.equal((await boss("ntf/approval-events")).settings.phonePush, false);
  await (await as("lakshmi.v"))("ntf/approval-settings", "PUT", usual, 403);
  await put({ ...usual, eveningAt: "25:00" }, 422);
  await put({ ...usual, phonePush: true });
  const p = testPaper();
  p.approve();
  postWaiting(deps, "CLS");
  const people = membersOf(s, group("DEPARTMENT", "ACCOUNTS")).length + 1;
  assert.equal(n(), people - 1, "everybody of both groups but the person who approved");
  assert.ok(all("SELECT * FROM ntf_push_queue").every((x) => x.state === "WAITING"));
  await put(usual);
});
test("the groups of a paper are changed with a reason, by the head of its department", async () => {
  const boss = await as("ravi.s"),
    buyer = await as("rajesh.b"),
    url = "ntf/approval-routes/",
    to = (group, more = {}) => ({ kind: "DEPARTMENT", group, showAmount: true, mode: "INSTANT", ...more }),
    event = async (type) => (await boss("ntf/approval-events")).events.find((e) => e.docType === type);
  const was = await event("PROC_RELEASE");
  assert.deepEqual(was.routes.filter((r) => !r.project).map((r) => r.group ?? r.kind), ["PROJECT", "PURCHASE", "STORES"]);
  await buyer(url + "PROC_RELEASE", "PUT", { groups: [to("PURCHASE")] }, 422);
  await buyer(url + "FIN_PAYMENT", "PUT", { groups: [to("ACCOUNTS")], reason: "Less to read" }, 403);
  await (await as("kiran.j"))(url + "PROC_RELEASE", "PUT", { groups: [], reason: "No" }, 403);
  await buyer(url + "PROC_RELEASE", "PUT", { groups: [to("PURCHASE"), to("PURCHASE")], reason: "Twice" }, 422);
  await buyer(url + "PROC_RELEASE", "PUT", { groups: [to("NOBODY")], reason: "Wrong" }, 422);
  const now = await buyer(url + "PROC_RELEASE", "PUT", {
    groups: [{ kind: "PROJECT", showAmount: false, mode: "INSTANT" }, to("PURCHASE")],
    reason: "Stores reads the receipt",
  });
  assert.deepEqual(now.routes.filter((r) => !r.project).map((r) => [r.group ?? r.kind, r.showAmount]), [["PROJECT", false], ["PURCHASE", true]]);
  assert.equal(now.reason, "Stores reads the receipt");
  assert.ok(one("SELECT 1 FROM core_audit WHERE entity='ntf_approval_events' AND after_json LIKE '%Stores reads the receipt%'"));
  // The route of the other project stays.
  assert.ok(now.routes.some((r) => r.project === road && r.kind === "CUSTOM"));
  // A card that was posted before keeps what its group was promised then.
  const [card] = await cardsOf("ramesh.p", group("PROJECT", lake), "PO-0412");
  assert.ok(card.amountPaise > 0);
});
test("a head of one project changes the alerts of that project only", async () => {
  // Murali D leads Quality at both sites; here he keeps Lakeview.
  const row = one("SELECT * FROM iam_assignments WHERE user_id='CLS:murali.d' AND project_id=? AND deleted_at IS NULL", road);
  db.prepare("UPDATE iam_assignments SET deleted_at=? WHERE id=?").run(at, row.id);
  const head = await as("murali.d"),
    b = { groups: [{ kind: "DEPARTMENT", group: "QUALITY", showAmount: false, mode: "INSTANT" }], reason: "Quality reads it" };
  await head("ntf/approval-routes/QA_POUR_CARD", "PUT", b, 403);
  await head("ntf/approval-routes/QA_POUR_CARD", "PUT", { ...b, projectId: road }, 403);
  const now = await head("ntf/approval-routes/QA_POUR_CARD", "PUT", { ...b, projectId: lake });
  assert.deepEqual(now.routes.filter((r) => r.project).map((r) => [r.project, r.group]), [[lake, "QUALITY"]]);
  db.prepare("UPDATE iam_assignments SET deleted_at=NULL WHERE id=?").run(row.id);
});
test("a fault of the alerts never stops an approval", () => {
  route([{ department: "ACCOUNTS" }]);
  const p = testPaper(),
    error = console.error,
    said = [];
  console.error = (...words) => said.push(words.join(" "));
  db.exec("CREATE TEMP TRIGGER no_posts BEFORE INSERT ON ntf_approval_posts BEGIN SELECT RAISE(ABORT,'fault of the test'); END");
  try {
    p.approve();
  } finally {
    db.exec("DROP TRIGGER no_posts");
    console.error = error;
  }
  assert.equal(p.row().status, "APPROVED");
  assert.ok(one("SELECT 1 FROM ntf_approval_alerts WHERE instance_id=?", p.id));
  assert.deepEqual(told(p.row()), []);
  assert.ok(said.some((x) => x.includes("fault of the test")));
});
test("a paper on one person never gets an open group", async () => {
  const boss = await as("ravi.s");
  for (const g of [
    { kind: "PROJECT", showAmount: false, mode: "INSTANT" },
    { kind: "DEPARTMENT", group: "SITE", showAmount: false, mode: "INSTANT" },
    { kind: "CUSTOM", group: group("CUSTOM", "NH-44 · steel suppliers follow-up").id, showAmount: false, mode: "INSTANT" },
  ])
    await boss("ntf/approval-routes/HR_PAYROLL", "PUT", { groups: [g], reason: "Tell everybody" }, 422);
  // A new kind of paper of payroll starts as personal.
  await boss("ntf/approval-routes/PAY_DECLARATIONS", "PUT", { department: "HR_PAYROLL", groups: [{ kind: "PROJECT", showAmount: false, mode: "INSTANT" }], reason: "New" }, 422);
});
test("a kind of paper without a group stands under Not routed until it gets one", async () => {
  const boss = await as("ravi.s"),
    list = async () => (await boss("ntf/approval-events")).unrouted.map((x) => x.docType);
  assert.ok((await list()).includes("PLAN_WEEKLY"));
  await boss("ntf/approval-routes/PLAN_WEEKLY", "PUT", { groups: [], reason: "New" }, 422);
  await boss("ntf/approval-routes/PLAN_WEEKLY", "PUT", {
    department: "SITE",
    groups: [{ kind: "DEPARTMENT", group: "SITE", showAmount: false, mode: "EVENING" }],
    reason: "The sites read the plan of the week",
  });
  assert.ok(!(await list()).includes("PLAN_WEEKLY"));
  await boss("ntf/approval-routes/PLAN_WEEKLY", "PUT", { groups: [], reason: "Not any more" });
  assert.ok((await list()).includes("PLAN_WEEKLY"));
  await boss("ntf/approval-routes/NO_SUCH_PAPER", "PUT", { department: "SITE", groups: [], reason: "New" }, 404);
});
test("a group with a list of its own", async () => {
  const head = await as("rajesh.b"),
    made = await head("ntf/approval-groups", "POST", { title: "Cement", members: ["CLS:rajesh.b", "CLS:sunil.t"] }, 201),
    c = made.groups.find((g) => g.title === "Cement");
  assert.deepEqual(c.members.map((m) => m.name), ["Rajesh B", "Sunil T"]);
  await head("ntf/approval-groups", "POST", { title: "Cement", members: ["CLS:rajesh.b"] }, 409);
  await head("ntf/approval-groups", "POST", { title: "Nobody", members: [] }, 422);
  // The consultant of the client has the portal only.
  await head("ntf/approval-groups", "POST", { title: "Outside", members: ["CLS:sanjay.m"] }, 422);
  await (await as("lakshmi.v"))("ntf/approval-groups/" + c.id, "PUT", { title: "Mine", members: ["CLS:lakshmi.v"] }, 403);
  await (await as("sunil.t"))("msg/conversations/" + c.id + "/messages");
  await head("ntf/approval-groups/" + c.id, "PUT", { title: "Cement", members: ["CLS:rajesh.b"] });
  await (await as("sunil.t"))("msg/conversations/" + c.id + "/messages", "GET", undefined, 404);
  await head("ntf/approval-groups/" + c.id, "PUT", { close: true });
  await head("msg/conversations/" + c.id + "/messages", "GET", undefined, 404);
});
test("the log hides the number of a paper that its reader may not open, and both reports print", async () => {
  const buyer = await as("rajesh.b"),
    log = await buyer("ntf/approval-posts?from=2026-12-17&to=2026-12-18&size=100");
  assert.equal(log.sums.total, log.rows.length);
  assert.ok(log.rows.some((r) => r.docNo === "PO-0412"));
  const run = log.rows.find((r) => r.title === "Payment run");
  assert.equal(run.docNo, null);
  assert.equal(run.docId, null);
  await buyer("ntf/approval-posts?from=2026-12-19&to=2026-12-18", "GET", undefined, 422);
  await (await as("kiran.j"))("ntf/approval-posts", "GET", undefined, 403);
  for (const k of ["approval-alerts-log", "approval-not-routed"])
    for (const format of ["xlsx", "pdf"]) {
      const file = await buyer(`ntf/approval-reports/${k}/file?format=${format}&from=2026-12-17&to=2026-12-18`);
      assert.ok(file.length > 1000, k + format);
    }
  await (await as("kiran.j"))("ntf/approval-reports/approval-alerts-log/file?format=pdf", "GET", undefined, 403);
});
test("the thread of a project keeps its photos and receipts as they were", async () => {
  const pm = await as("ramesh.p"),
    media = await pm("msg/media?projectId=" + lake);
  assert.ok(Array.isArray(media.messages) && media.members.includes("Ramesh P"));
  const columns = (t) => all(`SELECT name FROM pragma_table_info('${t}')`).map((c) => c.name);
  assert.deepEqual(columns("msg_media"), ["id", "company_id", "project_id", "request_key", "file_id", "code", "created_at", "created_by", "updated_at", "updated_by", "deleted_at", "version"]);
  assert.ok(columns("msg_receipts").includes("read_at"));
});
test("an approval with conditions and lines held says so on the card", async () => {
  route([{ department: "ACCOUNTS" }]);
  const p = testPaper();
  p.approve();
  const d = p.row();
  s.save("wf_conditions", { instance_id: d.id, cycle: d.cycle, owner_id: "CLS:ramesh.p", due: "2027-04-01", body: "Send the test report" });
  s.save("wf_held_drafts", { instance_id: d.id, cycle: d.cycle, maker: "CLS:kavitha.n", lines: JSON.stringify([{ id: 1, description: "Cement, second lot", amountPaise: 4500 }]) });
  postWaiting(deps, "CLS");
  const [card] = await cardsOf("naveen.k", group("DEPARTMENT", "ACCOUNTS"), d.doc_no);
  assert.deepEqual(card.conditions, [{ text: "Send the test report", due: "2027-04-01", owner: "Ramesh P" }]);
  assert.deepEqual(card.held, ["Cement, second lot"]);
});
