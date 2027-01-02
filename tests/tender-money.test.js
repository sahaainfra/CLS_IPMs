import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import { withBd } from "../src/server/modules/bd/index.js";
import { changeCredential, createCredential, credentialList, credentialRecord, endingCredentials, submitCredential } from "../src/server/modules/bd/credentials.js";
import { depositAgeing, depositList, depositRecord, settleDeposit } from "../src/server/modules/bd/deposits.js";
import { awardList, awardRecord, bidList, bidRecord, competitorList, competitorRecord, openingList, openingRecord } from "../src/server/modules/bd/results.js";
import { closeLost } from "../src/server/modules/bd/submissions.js";
import { tenderRecord } from "../src/server/modules/bd/tenderRead.js";
import { myDay } from "../src/server/modules/ui/myDay.js";
import { files } from "../src/server/modules/core/files/service.js";
// Ten in the morning of 20 December 2026 in India, unless a test says another time.
const at = (day = "2026-12-20", time = "10:00") =>
    withBd({ db, config: { mode: "test", demo: true }, clock: () => Date.parse(day + "T" + time + ":00+05:30") }),
  deps = at(),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  idOf = (ref) => one("SELECT id FROM tdr_tenders WHERE reference=?", ref).id,
  depositOf = (ref) => one("SELECT id FROM tdr_emd WHERE reference=?", ref).id,
  kavitha = actor("kavitha.j"),
  naveen = actor("naveen.r"),
  accounts = actor("lakshmi.v"),
  key = () => crypto.randomUUID(),
  crore = 1e9,
  refs = (x) => x.rows.map((r) => r.reference);
const undone = (run) => {
  db.exec("SAVEPOINT t");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO t");
    db.exec("RELEASE t");
  }
};
const fails = (status, run) => assert.throws(run, { status });
test("the register of EMD and fees: chips, search, the masked number and the days left", () => {
  const all = depositList(deps, accounts);
  assert.equal(all.counts.all, all.page.total);
  assert.equal(all.counts.emd + all.counts.fee, all.counts.all);
  for (const [chip, n] of Object.entries(all.counts)) assert.equal(depositList(deps, accounts, { chip }).page.total, n, chip);
  const bridge = (who) => depositList(deps, who, { q: "emd-0027" }).rows[0];
  // Who enters the instrument reads its number, everybody else its end.
  assert.equal(bridge(accounts).instrumentNo, "BG-HDFC-0458821");
  assert.equal(bridge(actor("anil.m")).instrumentNo, "••••8821");
  const line = bridge(accounts);
  assert.deepEqual(
    [line.tender, line.kind, line.form, line.amountPaise, line.validTo, line.daysLeft, line.refund, line.bucket],
    ["TDR-0018", "EMD", "BANK_GUARANTEE", 88.4 * 1e7, "2027-02-28", 70, "HELD", null],
  );
  assert.equal(depositList(at("2027-02-01"), accounts, { chip: "expiring" }).rows[0].reference, "EMD-0027");
  assert.ok(["WAITING", "MEMO"].includes(line.booked));
  fails(422, () => depositList(deps, accounts, { chip: "x" }));
  // The record of the tender hides the number in the same way.
  assert.equal(tenderRecord(deps, actor("anil.m"), idOf("TDR-0018")).deposits.find((d) => d.kind === "EMD").instrumentNo, "••••8821");
});
test("the same deposit for two people who have nothing to do with each other", () => {
  const id = depositOf("EMD-0027"),
    stranger = { ...naveen, userId: "nobody" };
  assert.equal(depositRecord(deps, accounts, id).reference, "EMD-0027");
  fails(404, () => depositRecord(deps, stranger, id));
  assert.equal(depositList(deps, stranger).page.total, 0);
  assert.equal(depositAgeing(deps, stranger).heldPaise, 0);
  assert.equal(files(deps).listFiles(accounts, "tdr_emd", id).length, 0);
  fails(403, () => files(deps).listFiles(stranger, "tdr_emd", id));
  for (const [run, arg] of [[bidList], [openingList], [awardList], [competitorList]]) assert.equal(run(deps, stranger, arg).page.total, 0);
});
test("a refund: due, late in its bucket, paid back once and sent to the books once", () =>
  undone(() => {
    const id = depositOf("EMD-0027"),
      enter = (day, b) => settleDeposit(at(day), accounts, id, b),
      events = () => one("SELECT count(*) n FROM wf_outbox WHERE event='bd.post.bg_released'").n,
      before = events();
    fails(403, () => settleDeposit(deps, naveen, id, { outcome: "REFUNDED", on: "2026-12-20" }));
    fails(422, () => enter("2026-12-20", { outcome: "REFUNDED", on: "2026-12-21" }));
    fails(422, () => enter("2026-12-20", { outcome: "REFUNDED", on: "2026-11-01" }));
    fails(422, () => enter("2026-12-20", { outcome: "FORFEITED", on: "2026-12-20" }));
    fails(409, () => enter("2026-12-20", { outcome: "TO_SECURITY", on: "2026-12-20" }));
    enter("2026-12-20", { outcome: "REFUND_DUE", on: "2026-12-22" });
    fails(409, () => enter("2026-12-20", { outcome: "REFUND_DUE", on: "2026-12-23" }));
    assert.equal(depositList(deps, accounts, { chip: "refund" }).page.total, 0);
    for (const [day, bucket] of [["2027-01-21", "0-30"], ["2027-01-22", "31-60"], ["2027-02-21", "61-90"], ["2027-03-23", "90+"]]) {
      const row = depositList(at(day), accounts, { chip: "refund" }).rows[0],
        ageing = depositAgeing(at(day), accounts);
      assert.deepEqual([row.reference, row.refund, row.bucket], ["EMD-0027", "REFUND_DUE", bucket], day);
      assert.deepEqual(ageing.buckets.filter((b) => b.count).map((b) => [b.key, b.paise]), [[bucket, 88.4 * 1e7]]);
      assert.equal(ageing.duePaise, 88.4 * 1e7);
    }
    enter("2026-12-30", { outcome: "REFUNDED", on: "2026-12-30" });
    fails(409, () => enter("2026-12-30", { outcome: "REFUNDED", on: "2026-12-30" }));
    assert.equal(events(), before + 1);
    const d = depositRecord(at("2026-12-30"), accounts, id);
    assert.deepEqual([d.refund, d.canSettle, d.outcomeOn, d.daysLeft], ["REFUNDED", false, "2026-12-30", null]);
    assert.equal(depositAgeing(at("2026-12-30"), accounts).buckets.some((b) => b.count), false);
  }));
test("a tender that we lose asks for its earnest money back, a fee never comes back", () =>
  undone(() => {
    db.prepare("UPDATE tdr_awards SET state='REJECTED' WHERE tender_id=?").run(idOf("TDR-0018"));
    closeLost(deps, kavitha, idOf("TDR-0018"), { reason: "Price" });
    assert.equal(depositRecord(deps, accounts, depositOf("EMD-0027")).refund, "REFUND_DUE");
    const fee = one("SELECT id FROM tdr_emd WHERE kind='FEE' AND issued_on IS NOT NULL").id;
    fails(409, () => settleDeposit(deps, accounts, fee, { outcome: "REFUNDED", on: "2026-12-20" }));
    assert.equal(depositRecord(deps, accounts, fee).refund, null);
  }));
test("the library: the seven kinds, a new credential, its change and its approval", () => {
  const list = credentialList(deps, kavitha);
  assert.equal(list.counts.all, list.page.total);
  assert.equal(Object.entries(list.counts).reduce((n, [k, v]) => n + (k === "all" ? 0 : v), 0), list.counts.all);
  const towers = list.rows.find((r) => r.reference === "CR-0004");
  assert.deepEqual([towers.kind, towers.valuePaise, towers.life, towers.used], ["COMPLETED_WORK", 96 * crore, null, 1]);
  assert.deepEqual(credentialRecord(deps, kavitha, towers.id).tenders.map((t) => t.reference), ["TDR-0021"]);
  undone(() => {
    const fields = { kind: "MACHINERY", title: "Two tower cranes, own fleet", issuedOn: "2026-01-10", expiresOn: "2027-01-10" },
      { id } = createCredential(deps, naveen, fields, key());
    assert.equal(credentialRecord(deps, naveen, id).kind, "MACHINERY");
    assert.deepEqual(refs(credentialList(deps, naveen, { chip: "MACHINERY", q: "cranes" })), [credentialRecord(deps, naveen, id).reference]);
    assert.equal(credentialRecord(deps, naveen, id).life, "SOON");
    assert.equal(credentialRecord(at("2027-01-11"), naveen, id).life, "ENDED");
    fails(403, () => changeCredential(deps, kavitha, id, fields));
    fails(422, () => changeCredential(deps, naveen, id, { ...fields, expiresOn: "2025-01-10" }));
    fails(422, () => createCredential(deps, naveen, { ...fields, kind: "X" }, key()));
    changeCredential(deps, naveen, id, { ...fields, kind: "CERTIFICATE" });
    assert.equal(credentialRecord(deps, naveen, id).kind, "CERTIFICATE");
    submitCredential(deps, naveen, id, key());
    fails(409, () => changeCredential(deps, naveen, id, fields));
  });
  fails(403, () => credentialList(deps, accounts));
});
test("a credential that ends stands on My day while the option is on", () =>
  undone(() => {
    const id = one("SELECT id FROM tdr_credentials WHERE reference='CR-0007'").id;
    db.prepare("UPDATE tdr_credentials SET expires_on='2027-01-19' WHERE id=?").run(id);
    const names = (d, who) => endingCredentials(d, who).map((c) => c.reference + " " + c.life);
    assert.deepEqual(names(at("2026-12-19"), naveen), []);
    assert.deepEqual(names(deps, naveen), ["CR-0007 SOON"]);
    assert.deepEqual(names(at("2027-01-20"), naveen), ["CR-0007 ENDED"]);
    assert.deepEqual(names(deps, actor("vamsi.d")), []);
    const mine = myDay(deps, naveen).sections.filter((x) => x.code === "bd.credentials");
    assert.deepEqual(mine.map((x) => x.rows.length), [1]);
    db.exec("PRAGMA defer_foreign_keys=ON");
    db.prepare("INSERT INTO bd_options(id,company_id,created_at,created_by,updated_at,updated_by,key,value,reason,change_id) SELECT 'o',company_id,created_at,created_by,created_at,created_by,'bd.credentials.expiry_alerts','false','Test','none' FROM tdr_credentials WHERE id=?").run(id);
    assert.deepEqual(names(deps, naveen), []);
  }));
test("bids, openings and awards hold the figures of the records", () => {
  const bids = bidList(deps, kavitha).rows,
    towers = bids.find((b) => b.tender === "TDR-0021");
  assert.deepEqual([towers.state, towers.checked, towers.checks, towers.submittedAt], ["DRAFT", 3, 6, null]);
  assert.equal(bidRecord(deps, kavitha, towers.id).reference, "SUB-0021");
  const opening = openingList(deps, kavitha).rows.find((r) => r.tender === "TDR-0018");
  assert.deepEqual([opening.bidders, opening.rank, opening.quotePaise, opening.lowestPaise, opening.aboveMilli], [5, 1, 85.95 * crore, 85.95 * crore, 0]);
  assert.equal(openingRecord(deps, kavitha, idOf("TDR-0018")).bids.length, 5);
  fails(404, () => openingRecord(deps, kavitha, idOf("TDR-0027")));
  const { rows, counts } = awardList(deps, kavitha);
  assert.deepEqual({ ...counts }, { all: 4, won: 1, lost: 2, waiting: 1 });
  assert.deepEqual(rows.map((r) => [r.reference, r.outcome, r.handover]), [
    ["AW-0006", "WAITING", null],
    ["TDR-0019", "LOST", null],
    ["AW-0005", "WON", "SET_UP"],
    ["TDR-0011", "LOST", null],
  ]);
  const lost = rows.find((r) => r.reference === "TDR-0019");
  assert.deepEqual([lost.awardedTo, lost.reason, lost.valuePaise], ["Krishna Valley Infra", "Price", 21.5 * crore]);
  assert.equal(awardRecord(deps, kavitha, lost.id).outcome, "LOST");
  assert.equal(awardRecord(deps, kavitha, rows[0].id).loaNo, "NHAI/PIU-KNL/LOA/2026/112");
  for (const chip of ["won", "lost", "waiting"]) assert.equal(awardList(deps, kavitha, { chip }).rows.length, counts[chip]);
});
test("competitors: met, wins on both sides and the distance from the lowest bid", () => {
  const list = competitorList(deps, kavitha),
    firm = (name) => list.rows.find((r) => r.name === name),
    figures = (r) => [r.met, r.wins, r.ourWins, r.averageMilli];
  assert.deepEqual(figures(firm("Deccan Bridgeways")), [1, 0, 0, 1582]);
  // 2.000 % in Kondapur, 3.106 % in Kurnool, the lowest in Indore.
  assert.deepEqual(figures(firm("Krishna Valley Infra")), [3, 1, 0, 1702]);
  assert.deepEqual(figures(firm("Tungabhadra Constructions")).slice(0, 3), [3, 1, 1]);
  // A firm that did not qualify has no distance.
  assert.deepEqual(figures(firm("Nallamala Roads")), [1, 0, 0, null]);
  const one = competitorRecord(deps, kavitha, firm("Krishna Valley Infra").id);
  assert.deepEqual(one.bids.map((b) => b.tender), ["TDR-0018", "TDR-0019", "TDR-0011"]);
  assert.equal(competitorList(deps, kavitha, { from: "2026-12-01" }).rows.length, 4);
  assert.equal(competitorList(deps, kavitha, { to: "2026-06-01" }).rows.length, 2);
  assert.deepEqual(competitorList(deps, kavitha, { sector: "Bridges" }).rows.map((r) => r.met), [1, 1, 1, 1]);
  assert.ok(list.regions.some((r) => r.code === "MP" && r.name !== "MP"));
  assert.deepEqual(competitorList(deps, kavitha, { region: "MP" }).rows.map((r) => r.name), ["Krishna Valley Infra"]);
  fails(422, () => competitorList(deps, kavitha, { from: "2026-12-01", to: "2026-01-01" }));
});
test("every new address answers 403 to a person without its right", async () => {
  const as = await login("kiran.j");
  for (const path of ["credentials", "emd", "emd/ageing", "emd/x", "submissions", "bid-results", "competitors", "competitors/x", "awards", "awards/x"])
    await as("bd/" + path, "GET", undefined, 403);
});
