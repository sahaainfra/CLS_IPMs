import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { hseDesk } from "../seeds/demo/hse.js";
import { seedHseBudget } from "../seeds/demo/hseMoney.js";
import { seedHsePpe } from "../seeds/demo/hsePpe.js";
import { seedTwoProjects } from "../seeds/demo/two-projects.js";
import { credit } from "../src/server/modules/ctr/billSources.js";
import { storesAdjustments } from "../src/server/modules/ctr/materialClaims.js";
import { entry } from "../src/server/modules/ctr/subBills.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withHse } from "../src/server/modules/hse/index.js";
import { saveClause } from "../src/server/modules/hse/client.js";
import { putSettings } from "../src/server/modules/hse/options.js";
import { closePiece, confirmPpe, getSlip, issuePpe, ppeRegister, startIssue } from "../src/server/modules/hse/ppe.js";
import { kitStates, listKits, ppeMissing, saveItem, saveKit } from "../src/server/modules/hse/ppeKits.js";
import { hseRoutes } from "../src/server/modules/hse/routes.js";
import { hseScope } from "../src/server/modules/hse/service.js";
import { workRows } from "../src/server/modules/hse/today.js";
import { oneIssue } from "../src/server/modules/inv/issueRead.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { withQa } from "../src/server/modules/qa/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { store } from "../src/server/modules/updates/store.js";
import { migrateDown, migrateUp, openDatabase } from "../src/server/platform/db/index.js";
const deps = withHse(withQa(withCtr(withSite(withEngg(withInv({ ...base, clock })))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  fails = (fn, status, message) => {
    let error;
    db.exec("SAVEPOINT f");
    try {
      fn();
    } catch (e) {
      error = e;
    }
    db.exec("ROLLBACK TO f; RELEASE f");
    assert.ok(error, "refused");
    assert.deepEqual([error.status, error.message], [status, message]);
  },
  undone = (fn) => {
    const before = clock();
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
      advance(before - clock());
    }
  },
  scope = (projectId, who) => hseScope(deps, actor(who), projectId, "hse.worker.view", "ff.hse.p2106"),
  start = (projectId = bridge, who = "farhan.s") => call(startIssue, who, { projectId }),
  kind = (ppe, projectId = bridge) => one("SELECT id FROM hse_ppe_items WHERE project_id=? AND ppe=?", projectId, ppe).id,
  stock = (ppe, projectId = bridge) =>
    one("SELECT k.quantity_milli n FROM inv_stock k JOIN hse_ppe_items p ON p.item_id=k.item_id WHERE p.project_id=? AND p.ppe=?", projectId, ppe).n,
  count = (table, where = "1") => one(`SELECT count(*) n FROM ${table} WHERE ${where}`).n,
  welder = ["Helmet", "Safety shoes", "Face shield", "Apron", "Welding gloves"],
  give = (codes, list, more = {}, who = "farhan.s", k = key()) =>
    call(
      issuePpe,
      who,
      {
        projectId: bridge,
        storeId: start().stores[0].id,
        workers: codes.map((code) => ({ code, ack: "CARD", items: list.map((ppe) => ({ ppeItemId: kind(ppe) })) })),
        ...more,
      },
      undefined,
      k,
    ),
  // What the next bill of an order takes back.
  bill = (reference) => {
    const s = store(deps, actor("mounika.s")),
      o = s.one("SELECT * FROM ctr_work_orders WHERE company_id=? AND reference=?", s.c, reference),
      out = [];
    storesAdjustments({ deps, actor: actor("mounika.s"), s, o, projectId: o.project_id }, new Set(), (code, name, amount, source) =>
      out.push([code, name, amount, source]),
    );
    return out;
  },
  option = (projectId, value) =>
    call(putSettings, "venkat.s", { key: "hse.opt.ppe_recovery", projectId, value, reason: "For this test" });
let desk,
  shot = 0;
const photo = (who, project) =>
  desk.photo(who, project, "ppe-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "));
test.before(() => {
  now("2026-12-18T05:10:00Z");
  desk = hseDesk(db, { mode: "test", demo: true });
  assert.equal(seedHsePpe(db, { mode: "test", demo: true }), 1);
});

test("the scenario of December: 46 pieces free of cost, 24 recovered at the issue rate", () => {
  const view = call(ppeRegister, "naveen.t", { projectId: "all" });
  assert.deepEqual(
    view.projects.map((p) => [p.code, p.issued, p.amountPaise, p.due, p.overdue]),
    [
      [lake, 46, 3864000, 14, 0],
      [bridge, 24, 1920000, 6, 0],
    ],
  );
  assert.equal(view.total, 70);
  // By party and item, with the amount.
  assert.deepEqual(view.projects[1].month.map((x) => [x.party, x.ppe, x.count, x.amountPaise]), [
    ["Krishna Piling", "Cut-resistant gloves", 6, 108000],
    ["Krishna Piling", "Full-body harness", 3, 924000],
    ["Krishna Piling", "Helmet", 6, 252000],
    ["Krishna Piling", "Safety shoes", 6, 588000],
    ["Krishna Piling", "Vest", 3, 48000],
  ]);
  // Free of cost by the term of WOP-0001, on the next bill by the one of WOP-0002.
  assert.equal(count("hse_ppe_recoveries", "project_id='LVR-A'"), 0);
  assert.equal(bill("WOP-0002").reduce((n, x) => n + x[2], 0), 1920000);
  assert.deepEqual([...new Set(bill("WOP-0002").map((x) => x[0] + " " + x[1]))], ["MATERIAL PPE issued"]);
  // Money only for the right to see it.
  const engineer = call(ppeRegister, "farhan.s", { projectId: bridge });
  assert.deepEqual([engineer.projects[0].amountPaise, engineer.rows[0].valuePaise, engineer.projects[0].issued], [null, null, 24]);
  assert.equal(seedHsePpe(db, { mode: "test", demo: true }), 0);
  assert.throws(() => seedHsePpe(db, { mode: "test", demo: false }), /Demo seeding disabled/);
});
test("one entry makes one slip of Stores and a row for each piece; the stock and the posting move once", () =>
  undone(() => {
    const before = { slips: count("inv_issue_slips"), helmets: stock("Helmet"), queue: count("core_posting_queue", "event_name='inv.issue.posted'"), memos: count("core_posting_queue", "event_name='hse.post.ppe_recovery'") },
      slip = give(["KRP-W-001", "KRP-W-002"], welder);
    assert.match(slip.reference, /^ISS-\d+$/);
    assert.deepEqual([slip.count, slip.workers.length, slip.confirmed, slip.party, slip.workOrder, slip.term], [10, 2, true, "Krishna Piling", "WOP-0002", "RECOVER"]);
    assert.equal(count("inv_issue_slips"), before.slips + 1);
    assert.equal(stock("Helmet"), before.helmets - 2000);
    assert.equal(count("inv_stock_moves", `doc_id='${slip.id}'`), 5);
    assert.equal(count("core_posting_queue", "event_name='inv.issue.posted'"), before.queue + 1);
    // One memo for each recovered line, never a second posting of the issue.
    assert.equal(count("core_posting_queue", "event_name='hse.post.ppe_recovery'"), before.memos + 5);
    // 2 × (420 + 980 + 640 + 760 + 340).
    const paper = oneIssue(deps, actor("yadagiri.m"), slip.id);
    assert.deepEqual([paper.kindLabel, paper.state, paper.lines.length, one("SELECT amount_paise n FROM inv_issue_slips WHERE id=?", slip.id).n], ["PPE to workers", "POSTED", 5, 628000]);
    assert.equal(one("SELECT sum(value_paise) n FROM hse_ppe_issues WHERE slip_id=?", slip.id).n, 628000);
    assert.equal(bill("WOP-0002").filter((x) => x[3] === slip.reference).reduce((n, x) => n + x[2], 0), 628000);
    // The kit is complete now.
    assert.equal(start().workers.find((w) => w.code === "KRP-W-001").complete, true);
  }));
test("the cost goes to the safety budget at the WBS of the work, and the bill takes it back from there", () =>
  undone(() => {
    const lineOf = (slip) => one("SELECT * FROM inv_issues WHERE slip_id=?", slip.id),
      first = give(["KRP-W-003"], ["Helmet"]);
    // The standard demo has no budget line for PPE: the slip says so.
    assert.deepEqual([first.notInBudget, lineOf(first).budget_line_id, lineOf(first).cost_code, lineOf(first).wbs_code.startsWith(bridge)], [true, null, null, true]);
    seedHseBudget(db, { mode: "test", demo: true });
    now("2026-12-18T05:10:00Z");
    const slip = give(["KRP-W-003"], ["Apron"]),
      line = lineOf(slip),
      s = store(deps, actor("mounika.s")),
      o = s.one("SELECT * FROM ctr_work_orders WHERE company_id=? AND reference='WOP-0002'", s.c),
      g = { deps, actor: actor("mounika.s"), s, o, projectId: bridge, bill: { id: "test-bill", reference: "SRA-TEST" } };
    assert.deepEqual([slip.notInBudget, line.cost_code, !!line.budget_line_id], [false, "SOH-HSE", true]);
    storesAdjustments(g, new Set(), (code, name, amount, source, extra) => {
      if (source === slip.reference) assert.equal(credit(g, { code, amount, ...extra }).posted, 76000);
    });
    const back = one("SELECT * FROM bud_cost_entries WHERE doc_no='SRA-TEST'");
    assert.deepEqual([back.wbs_code, back.cost_code, back.item, back.amount_paise], [line.wbs_code, "SOH-HSE", "Personal protective equipment", -76000]);
  }));
test("the term of the work order and the option decide what is recovered", () => {
  undone(() => {
    option(bridge, "LOST");
    const slip = give(["KRP-W-001"], ["Helmet"]);
    assert.equal(bill("WOP-0002").some((x) => x[3] === slip.reference), false);
  });
  // An order that says nothing: nothing is recovered at the issue.
  undone(() => {
    db.prepare("UPDATE ctr_work_orders SET order_detail=json_remove(order_detail,'$.terms.ppeIssue') WHERE reference='WOP-0002'").run();
    const slip = give(["KRP-W-001"], ["Helmet"]);
    assert.deepEqual([slip.term, bill("WOP-0002").some((x) => x[3] === slip.reference)], [null, false]);
    // From the limit of a free issue the Project Manager has a say: through the term.
    db.prepare("UPDATE inv_stock SET value_paise=quantity_milli*20000 WHERE item_id=(SELECT item_id FROM hse_ppe_items WHERE id=?)").run(kind("Apron"));
    fails(() => give(["KRP-W-001"], ["Apron"]), 422, "The work order says nothing about PPE. For this value the order needs the term first");
  });
  // Material on charge, and of the free-issue list, comes back that way: not twice.
  for (const [table, more] of [["ctr_wo_chargeable", { handling_bp: 0 }], ["ctr_wo_free_issue", { allowance_bp: 0 }]]) undone(() => {
    const s = store(deps, { companyId: "CLS", userId: "test" }),
      o = one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0002'"),
      item = one("SELECT item_id,name FROM hse_ppe_items p JOIN mdm_items i ON i.id=p.item_id WHERE p.id=?", kind("Helmet"));
    s.save(table, { project_id: bridge, work_order_id: o.id, item_id: item.item_id, name: item.name, unit: "no.", ...more });
    const slip = give(["KRP-W-001"], ["Helmet"]);
    assert.equal(bill("WOP-0002").some((x) => x[3] === slip.reference), false);
  });
});
test("lost or damaged equipment is always recovered, once, with a photo and a reason", () => {
  const piece = (code, ppe) =>
    one("SELECT x.* FROM hse_ppe_issues x JOIN hse_workers w ON w.id=x.worker_id WHERE w.code=? AND x.ppe=? AND x.state='GIVEN'", code, ppe);
  undone(() => {
    // Free of cost, and lost all the same.
    const x = piece("BHV-W-087", "Helmet"),
      body = { version: x.version, state: "LOST", reason: "Fell into the shaft" };
    fails(() => call(closePiece, "anil.r", body, { id: x.id }), 422, "Add a photo");
    fails(() => call(closePiece, "anil.r", { ...body, reason: "", photoIds: [photo("anil.r", lake)] }, { id: x.id }), 422, "Give a reason");
    fails(() => call(closePiece, "raju.b", body, { id: x.id }), 403, "Safety access denied");
    const done = call(closePiece, "anil.r", { ...body, photoIds: [photo("anil.r", lake)] }, { id: x.id });
    assert.deepEqual([done.word, done.recovery.word], ["Lost", "Recoverable"]);
    assert.deepEqual(bill("WOP-0001").filter((l) => l[0] === "MATERIAL" && l[1].startsWith("PPE")).map((l) => [l[1], l[2]]), [["PPE lost", 42000]]);
    fails(() => call(closePiece, "anil.r", { ...body, version: x.version + 1, photoIds: [photo("anil.r", lake)] }, { id: x.id }), 409, "This piece is closed already");
  });
  undone(() => {
    // Recovered at its issue: a loss does not charge it again.
    const x = piece("KRP-W-004", "Helmet"),
      before = bill("WOP-0002").length;
    call(closePiece, "farhan.s", { version: x.version, state: "DAMAGED", reason: "Cracked shell", photoIds: [photo("farhan.s", bridge)] }, { id: x.id });
    assert.equal(bill("WOP-0002").length, before);
    // Lost before its day: the new one needs no reason of its own.
    give(["KRP-W-004"], ["Helmet"]);
  });
});
test("what Stores takes back into stock is not charged", () =>
  undone(() => {
    const [first] = bill("WOP-0002");
    db.prepare("UPDATE inv_issues SET returned_milli=quantity_milli WHERE id=(SELECT issue_line_id FROM hse_ppe_recoveries r JOIN inv_issues i ON i.id=r.issue_line_id JOIN inv_issue_slips h ON h.id=i.slip_id WHERE h.reference=? LIMIT 1)").run(first[3]);
    assert.equal(bill("WOP-0002").length, 4);
  }));
test("a replacement before its day needs a reason; on its day it does not", () => {
  undone(() => {
    fails(() => give(["KRP-W-004"], ["Helmet"]), 422, "KRP-W-004: Helmet is not due yet. Give a reason");
    const slip = call(issuePpe, "farhan.s", {
      projectId: bridge,
      storeId: start().stores[0].id,
      workers: [{ code: "KRP-W-004", items: [{ ppeItemId: kind("Helmet"), reason: "The chin strap broke" }] }],
    });
    assert.deepEqual([slip.confirmed, slip.workers[0].items[0].reason], [false, "The chin strap broke"]);
    const old = one("SELECT x.* FROM hse_ppe_issues x JOIN hse_workers w ON w.id=x.worker_id WHERE w.code='KRP-W-004' AND x.ppe='Helmet' AND x.state='RETURNED'");
    assert.equal(old.close_reason, "Replaced on " + slip.reference);
    // The worker confirms later, by the card.
    fails(() => call(confirmPpe, "farhan.s", { code: "KRP-W-005", how: "CARD" }, { id: slip.id }), 422, "This worker is not on the slip");
    assert.equal(call(confirmPpe, "farhan.s", { code: "krp-w-004", how: "CARD" }, { id: slip.id }).confirmed, true);
    assert.ok(one("SELECT acknowledged_at FROM inv_issue_slips WHERE id=?", slip.id).acknowledged_at);
  });
  undone(() => {
    now("2026-12-22T05:10:00Z");
    assert.equal(give(["KRP-W-004"], ["Cut-resistant gloves"]).count, 1);
    now("2026-12-24T05:10:00Z");
    assert.equal(call(ppeRegister, "farhan.s", { projectId: bridge, list: "overdue" }).total, 5);
  });
});
test("a signature is kept with the piece, and an entry without signal keeps its time", () =>
  undone(() => {
    const file = photo("farhan.s", bridge),
      body = {
        projectId: bridge,
        storeId: start().stores[0].id,
        photoIds: [file],
        offline: { madeAt: "2026-12-18T03:00:00Z" },
        workers: [{ code: "KRP-W-001", ack: "SIGN", signature: 0, items: [{ ppeItemId: kind("Helmet") }] }],
      };
    fails(() => call(issuePpe, "farhan.s", { ...body, photoIds: [] }), 422, "KRP-W-001: the worker signs first");
    const slip = call(issuePpe, "farhan.s", body),
      row = one("SELECT * FROM hse_ppe_issues WHERE slip_id=?", slip.id);
    assert.deepEqual([row.signature_file_id, row.acknowledged_how, row.acknowledged_at, row.entered_offline], [file, "SIGN", "2026-12-18T03:00:00.000Z", 1]);
  }));
test("what an issue refuses", () => {
  const workers = [{ code: "KRP-W-001", items: [{ ppeItemId: kind("Helmet") }] }],
    storeId = start().stores[0].id,
    body = { projectId: bridge, storeId, workers },
    tank = one("SELECT id FROM inv_stores WHERE project_id=? AND kind='FUEL'", bridge).id,
    refuse = (more, message, status = 422) => fails(() => call(issuePpe, "farhan.s", { ...body, ...more }), status, message);
  refuse({ workers: [] }, "Name the workers");
  refuse({ workers: [{ code: "NOBODY-1", items: [] }] }, "This card is not known at this site");
  refuse({ workers: [...workers, ...workers] }, "A worker is there twice");
  refuse({ workers: [{ code: "KRP-W-001", items: [] }] }, "KRP-W-001: choose the equipment");
  refuse({ workers: [{ code: "KRP-W-001", items: [{ ppeItemId: kind("Helmet", lake) }] }] }, "Choose the equipment");
  refuse({ workers: [...workers, { code: "CLS-W-231", items: workers[0].items }] }, "One slip is for the workers of one firm");
  refuse({ storeId: tank }, "Choose a store");
  refuse({ workOrderId: one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'").id }, "Choose the work order");
  // More than the store has: nothing moves, no row is left.
  const all = one("SELECT count(*) n FROM hse_ppe_issues").n;
  undone(() => {
    db.prepare("UPDATE inv_stock SET quantity_milli=1000 WHERE item_id=(SELECT item_id FROM hse_ppe_items WHERE id=?)").run(kind("Face shield"));
    fails(() => give(["KRP-W-001", "KRP-W-002"], ["Face shield"]), 422, "Welding face shield: only 1.000 no. is free. In stock 1.000, on hold 0.000, reserved 0.000");
  });
  assert.equal(one("SELECT count(*) n FROM hse_ppe_issues").n, all);
  // Another project, and people without the right.
  fails(() => call(issuePpe, "anil.r", body), 403, "Safety access denied");
  fails(() => call(issuePpe, "yadagiri.m", body), 403, "Safety access denied");
});
test("own workers: the slip goes to the work that is chosen", () =>
  undone(() => {
    const body = { projectId: bridge, storeId: start().stores[0].id, workers: [{ code: "CLS-W-231", ack: "CARD", items: [{ ppeItemId: kind("Helmet") }] }] };
    fails(() => call(issuePpe, "farhan.s", body), 422, "Choose the work");
    const slip = call(issuePpe, "farhan.s", { ...body, wbsCode: one("SELECT code FROM proj_wbs WHERE project_id=? ORDER BY code DESC LIMIT 1", bridge).code });
    assert.deepEqual([slip.party, slip.workOrder, one("SELECT kind FROM inv_issue_slips WHERE id=?", slip.id).kind], [null, null, "WBS"]);
  }));
test("the kit of a trade, with the mask only where the contract asks for it", () => {
  const page = (who = "naveen.t") => call(listKits, who, { projectId: bridge });
  assert.deepEqual(page().kits.map((k) => k.trade), ["", "Piling crew", "Welder"]);
  assert.equal(page("farhan.s").names, undefined);
  fails(() => call(saveKit, "farhan.s", { projectId: bridge, trade: "Helper", ppe: ["Helmet"] }), 403, "Safety access denied");
  fails(() => call(saveKit, "naveen.t", { projectId: bridge, trade: "Helper", ppe: ["Cap"] }), 422, "Choose the equipment");
  fails(() => call(saveKit, "naveen.t", { projectId: bridge, trade: "Helper", ppe: ["Helmet"], clausePpe: ["Dust mask"] }), 422, "Name the clause of the contract that asks for it");
  fails(() => call(saveKit, "naveen.t", { projectId: bridge, trade: "welder", ppe: ["Helmet"] }), 409, "This record changed. Compare both versions.");
  undone(() => {
    const clause = call(saveClause, "naveen.t", { projectId: bridge, source: "Special conditions", clauseNo: "37", asks: "Masks for every worker who loads, unloads and carries material and debris" });
    call(saveKit, "naveen.t", { projectId: bridge, trade: "Rigger", ppe: ["Helmet"], clausePpe: ["Dust mask"], clauseId: clause.id });
    const state = () => [...kitStates(scope(bridge, "farhan.s"), [{ id: "x", trade: "rigger" }]).values()][0].kit.map((k) => k.ppe);
    assert.deepEqual(state(), ["Helmet", "Dust mask"]);
    db.prepare("UPDATE hse_contract_clauses SET deleted_at='2026-12-18' WHERE id=?").run(clause.id);
    assert.deepEqual(state(), ["Helmet"]);
  });
  const helmet = page().items.find((x) => x.ppe === "Helmet");
  fails(() => call(saveItem, "naveen.t", { projectId: bridge, ppe: "Helmet", itemId: helmet.itemId, replaceDays: 0, version: helmet.version }), 422, "Write after how many days it is replaced");
  undone(() => {
    const x = call(saveItem, "naveen.t", { projectId: bridge, ppe: "Helmet", itemId: helmet.itemId, size: "M", replaceDays: 300, version: helmet.version });
    assert.deepEqual([x.items.find((i) => i.id === helmet.id).size, x.items.find((i) => i.id === helmet.id).replaceDays], ["M", 300]);
    assert.equal(count("core_audit", `record_id='${helmet.id}'`) > 1, true);
  });
});
test("a permit asks for its equipment from who has it, once the project keeps it", () => {
  const g = scope(bridge, "farhan.s"),
    crew = ["KRP-W-001", "KRP-W-004"].map((c) => one("SELECT * FROM hse_workers WHERE code=?", c)),
    type = { ppe_json: JSON.stringify(["Helmet", "Full-body harness", "Insulated gloves"]) };
  // Insulated gloves are not entered for this project: they are not asked for.
  assert.deepEqual([...ppeMissing(g, type, crew).values()], [["Helmet: not issued", "Full-body harness: not issued"], []]);
});
test("who works here today without the whole kit, and what is due stands on My work", () => {
  const { withoutKit } = call(ppeRegister, "farhan.s", { projectId: bridge }).projects[0];
  // 61 were let in; six of the piling crew lack nothing but the vest of three of them.
  assert.ok(withoutKit.count > 0 && withoutKit.count <= 61);
  assert.deepEqual(withoutKit.rows.find((x) => x.code === "KRP-W-007").missing, ["Vest"]);
  assert.equal(withoutKit.rows.some((x) => x.code === "KRP-W-004"), false);
  const [row] = workRows(deps, actor("farhan.s"), bridge).filter((x) => x.link?.startsWith("/hse/ppe-register"));
  assert.match(row.title, /6/);
});
test("the register: its lists, the party and the state of the recovery", () => {
  const read = (more, who = "naveen.t") => call(ppeRegister, who, { projectId: bridge, ...more });
  assert.deepEqual(read({}).counts, { all: 24, due: 6, overdue: 0, closed: 0, recovery: 24 });
  assert.equal(read({ list: "recovery" }).rows[0].recovery.word, "Recoverable");
  assert.equal(read({ q: "krp-w-004" }).total, 5);
  assert.equal(read({ subcontractorId: "OWN" }).total, 0);
  assert.equal(read({ size: 10, page: 3 }).rows.length, 4);
  fails(() => read({ list: "nothing" }), 422, "Choose a list");
  const slip = read({}).rows[0].slipId;
  assert.equal(call(getSlip, "farhan.s", {}, { id: slip }).reference, read({}).rows[0].slip);
  fails(() => call(getSlip, "anil.r", {}, { id: slip }), 404, "Record not found");
});
test("rights over HTTP: 403 without the right, and every read answers", async () => {
  const farhan = await login("farhan.s"),
    keeper = await login("yadagiri.m");
  for (const [method, path] of hseRoutes.filter(([, p]) => p.startsWith("/hse/ppe")))
    await keeper(path.slice(1).replace(":id", "x"), method.toUpperCase(), method === "get" ? undefined : { projectId: bridge }, 403);
  for (const path of ["hse/ppe-register", "hse/ppe-kits", "hse/ppe-issues/start"]) {
    assert.ok(await farhan(path + "?projectId=" + bridge), path);
    await farhan(path + "?projectId=" + lake, "GET", undefined, 403);
  }
});
test("the next bill of Krishna Piling shows the recovery with the material, for the whole amount", () =>
  undone(() => {
    // Whatever is on it: the last bill needs no new measurement.
    const draft = entry(deps, { actor: actor("mounika.s"), body: { projectId: bridge, workOrderId: "WOP-0002", kind: "FINAL", lineIds: [] }, params: {} }, key(), true),
      ppe = draft.rows.filter((x) => x.name === "PPE issued");
    assert.deepEqual([ppe.length, ppe.reduce((n, x) => n + x.amount, 0), [...new Set(ppe.map((x) => x.kind + " " + x.code))]], [5, 1920000, ["DEDUCT MATERIAL"]]);
  }));
test("the migration goes back on a database in use and comes again", () => {
  const dir = mkdtempSync(join(tmpdir(), "ppe-")),
    own = openDatabase(join(dir, "x.db"));
  try {
    migrateUp(own);
    const there = () => own.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'hse_ppe_%' AND type='table'").get().n;
    seedTwoProjects(own, { NODE_ENV: "test", ERP_DEMO_SEED: "true", DEMO_PASSWORD: "Sample-CLS-Local-482" }, join(dir, "files"));
    seedHsePpe(own, { mode: "test", demo: true });
    assert.equal(there(), 4);
    for (let i = 0; i < 400 && there(); i++) migrateDown(own);
    migrateUp(own);
    assert.equal(there(), 4);
  } finally {
    own.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
