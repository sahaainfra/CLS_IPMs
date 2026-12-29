import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import {
  all,
  bridge,
  check as checkReceipt,
  decide,
  inside,
  itemRow,
  lake,
  moment,
  photo,
  postIt,
  receive,
  refuses,
  row,
  stock,
  storeId,
  use,
  vendorId,
} from "./helpers/receipts.js";
import { listGrns, oneGrn } from "../src/server/modules/inv/grns.js";
import {
  changeHold,
  holdRule,
  listHolds,
  releaseLine,
} from "../src/server/modules/inv/holds.js";
import { changeNeedsTest } from "../src/server/modules/inv/needsTest.js";
import { readPage, writePage } from "../src/server/modules/mdm/pages.js";
import { store } from "../src/server/modules/updates/store.js";
const now = moment("2026-12-18T06:00Z"),
  s = store(now, actor("ramesh.p")),
  steel = "TMT Fe550D · Reinforcement",
  cement = "Cement OPC 53 grade";
const change = (who, body) =>
  changeHold(now, actor(who), {
    reason: "Agreed with the client today",
    projectId: lake,
    ...body,
  });
const rows = (projectId = lake) =>
  Object.fromEntries(
    listHolds(now, actor("ramesh.p"), projectId).rows.map((r) => [
      r.code,
      r.hold,
    ]),
  );
// A load of steel without an order, posted by the Storekeeper.
const load = (deliveredMilli = 5000) => {
  const { id } = receive(now, "naresh.p", {
    storeId: storeId("LVR-MS"),
    withoutOrder: true,
    kind: "PO_TO_COME",
    vendorId: vendorId("DTT"),
    lines: [{ itemCode: itemRow(steel).code, deliveredMilli }],
  });
  photo(now, "naresh.p", id);
  return postIt(now, "naresh.p", id);
};
const release = (who, grn, body) =>
  releaseLine(now, actor(who), grn.id, grn.lines[0].id, body);
const word = (grn) =>
  oneGrn(now, actor("ramesh.p"), grn.id).lines[0].qualityState;
test("the company starts On for cement and steel only", () => {
  assert.deepEqual(rows(), { CEM: true, STL: true });
  assert.equal(holdRule(s, lake, "CEM").level, 3);
});
test("project and category decide before project, company and category, company", () => {
  inside(() => {
    const pd = (body) => change("mahesh.r", { projectId: null, ...body });
    pd({ categoryId: "STL", hold: false });
    assert.deepEqual(rows(), { CEM: true, STL: false });
    change("ramesh.p", { hold: true });
    assert.deepEqual(rows(), { CEM: true, STL: true });
    change("ramesh.p", { categoryId: "STL", hold: false });
    assert.deepEqual(rows(), { CEM: true, STL: false });
    assert.equal(holdRule(s, lake, "STL").level, 0);
    assert.equal(holdRule(s, bridge, "STL").level, 2);
    // Every change stays in the list with its person, time and reason.
    const { history } = listHolds(now, actor("ramesh.p"), lake);
    assert.deepEqual(
      history.map((r) => [r.by, r.category, r.company, r.hold]).slice(0, 3),
      [
        ["Ramesh P", "STL", false, false],
        ["Ramesh P", null, false, true],
        ["Mahesh R", "STL", true, false],
      ],
    );
    assert.ok(history.every((r) => r.on && r.reason));
  });
});
test("a project switched Off keeps cement and steel On", () => {
  inside(() => {
    change("ramesh.p", { hold: false });
    assert.deepEqual(rows(), { CEM: true, STL: true });
    assert.equal(
      listHolds(now, actor("ramesh.p"), lake).project_rule.hold,
      false,
    );
    change("ramesh.p", { categoryId: "STL", hold: false });
    change("ramesh.p", { hold: false });
    assert.deepEqual(rows(), { CEM: true, STL: false });
  });
});
test("Off posts No test report, which nothing calls passed", () => {
  inside(() => {
    change("ramesh.p", { categoryId: "STL", hold: false });
    const grn = load();
    assert.equal(word(grn), "NO_REPORT");
    const list = listGrns(now, actor("ramesh.p"), { projectId: lake }).rows[0];
    for (const text of [
      JSON.stringify(list),
      JSON.stringify(oneGrn(now, actor("ramesh.p"), grn.id)),
    ])
      assert.doesNotMatch(text, /passed/i);
    use(now, "LVR-MS", steel, stock("LVR-MS", steel)[0], "LVR-A.04.001");
    // A report that comes later changes the word.
    release("deepa.s", grn, { result: "PASSED", testReport: "ST-91" });
    assert.equal(word(grn), "PASSED");
  });
});
test("a failed test stops what is left and names the slips", () => {
  inside(() => {
    change("ramesh.p", { categoryId: "STL", hold: false });
    const grn = load();
    use(now, "LVR-MS", steel, 2000, "LVR-A.04.001", "ISS-0500");
    const failed = release("deepa.s", grn, {
      result: "FAILED",
      testReport: "ST-92",
    });
    assert.equal(failed.word, "Test failed: do not use");
    assert.deepEqual(
      failed.usedIn.map((u) => [u.docNo, u.wbsCode, u.quantityMilli]),
      [["ISS-0500", "LVR-A.04.001", 2000]],
    );
    const rest = () =>
      use(now, "LVR-MS", steel, stock("LVR-MS", steel)[0], "LVR-A.04.001");
    refuses(rest, 422, /3\.000 MT, Test failed: do not use/);
    change("ramesh.p", { categoryId: "STL", hold: false, releaseHeld: true });
    refuses(rest, 422, /Test failed/);
    refuses(
      () =>
        release("ramesh.p", grn, {
          result: "NO_REPORT",
          reason: "We need this steel now",
        }),
      409,
      /Nothing opens it/,
    );
    const told = all(
      "SELECT u.login,w.detail FROM ui_work_items w JOIN iam_users u ON u.id=w.user_id WHERE w.title LIKE 'Test failed%' ORDER BY u.login",
    );
    assert.deepEqual(
      told.map((t) => t.login),
      ["deepa.s", "murali.d", "ramesh.p"],
    );
    assert.match(told[1].detail, /ISS-0500 · LVR-A\.04\.001/);
  });
  inside(() => {
    // With the switch On, a failed line is stopped the same way.
    const grn = load();
    release("deepa.s", grn, { result: "FAILED", testReport: "ST-93" });
    refuses(
      () =>
        use(now, "LVR-MS", steel, stock("LVR-MS", steel)[0], "LVR-A.04.001"),
      422,
      /Test failed/,
    );
  });
});
test("one held line is released with a reason, never as passed", () => {
  inside(() => {
    const grn = load();
    assert.equal(word(grn), "HOLD");
    refuses(() => release("ramesh.p", grn, { reason: "short" }), 422, /reason/);
    refuses(
      () => release("naresh.p", grn, { reason: "We need this steel now" }),
      403,
      /./,
    );
    const done = release("ramesh.p", grn, {
      reason: "The mill certificate is with us",
    });
    assert.equal(done.word, "No test report");
    use(now, "LVR-MS", steel, stock("LVR-MS", steel)[0], "LVR-A.04.001");
  });
});
test("On to Off asks about the held lines; a failed one is never in the list", () => {
  inside(() => {
    const [first, second, bad] = [load(), load(), load()];
    release("deepa.s", bad, { result: "FAILED", testReport: "ST-94" });
    assert.equal(listHolds(now, actor("ramesh.p"), lake).heldLines, 2);
    assert.equal(
      change("ramesh.p", { categoryId: "STL", hold: false }).released,
      0,
    );
    assert.equal(word(first), "HOLD");
    assert.equal(
      change("ramesh.p", { categoryId: "STL", hold: false, releaseHeld: true })
        .released,
      2,
    );
    assert.deepEqual([first, second, bad].map(word), [
      "NO_REPORT",
      "NO_REPORT",
      "FAILED",
    ]);
    // On again acts on what comes from now on.
    change("ramesh.p", { categoryId: "STL", hold: true });
    assert.equal(word(first), "NO_REPORT");
    assert.equal(word(load()), "HOLD");
  });
});
test("a category and an item can be marked for a test", () => {
  inside(() => {
    const id = itemRow("20 mm aggregate").id;
    s.save(
      "mdm_item_profiles",
      { needs_test: 1 },
      s.find("mdm_item_profiles", id),
    );
    assert.deepEqual(rows(), { AGG: true, CEM: true, STL: true });
    assert.equal(itemRow(cement).code, "CEM-00019");
  });
});
test("only the PM of the project and the PD of the company change it", async () => {
  for (const who of ["naresh.p", "deepa.s", "sunil.t"])
    refuses(() => change(who, { hold: false }), 403, /./);
  refuses(
    () => change("ramesh.p", { projectId: bridge, hold: false }),
    403,
    /./,
  );
  refuses(() => change("ramesh.p", { projectId: null, hold: false }), 403, /./);
  refuses(
    () => change("ramesh.p", { hold: false, reason: "no" }),
    422,
    /10 letters/,
  );
  const ramesh = await login("ramesh.p"),
    kiran = await login("kiran.j");
  const body = {
    projectId: lake,
    categoryId: "CEM",
    hold: true,
    reason: "Government work asks for it",
  };
  await kiran("inv/quality-hold", "PUT", body, 403);
  await ramesh("inv/quality-hold", "PUT", body);
  const told = row(
    "SELECT group_concat(login) l FROM (SELECT u.login FROM ui_work_items w JOIN iam_users u ON u.id=w.user_id WHERE w.title LIKE 'Hold until test report%' ORDER BY u.login)",
  ).l;
  // The Quality Manager of both projects.
  assert.match(told, /murali\.d/);
  assert.match(told, /naresh\.p|raju\.k/);
});

// ---------- which materials need a test ----------
// A Quality Manager of one project alone.
const qualityManager = (projectId = lake, login = "padma.l") => {
  const old = row(
    "SELECT * FROM iam_assignments WHERE role_code='QCE' LIMIT 1",
  );
  const next = {
    ...old,
    id: "test-qcmgr-" + projectId,
    user_id: actor(login).userId,
    role_code: "QCMGR",
    project_id: projectId,
  };
  db.prepare(
    `INSERT INTO iam_assignments(${Object.keys(next).join()}) VALUES(${Object.keys(
      next,
    )
      .map(() => "?")
      .join()})`,
  ).run(...Object.values(next));
  return login;
};
const mark = (who, body) =>
  changeNeedsTest(now, actor(who), {
    projectId: lake,
    needsTest: true,
    reason: "The client asks for a test report",
    ...body,
  });
const tests = (who = "ramesh.p", find) =>
  listHolds(now, actor(who), lake, find).tests;
const bring = (name) => {
  const { id } = receive(now, "naresh.p", {
    storeId: storeId("LVR-YD"),
    withoutOrder: true,
    kind: "PO_TO_COME",
    vendorId: vendorId("SKA"),
    lines: [{ itemCode: itemRow(name).code, deliveredMilli: 5000 }],
  });
  photo(now, "naresh.p", id);
  postIt(now, "naresh.p", id);
  if (oneGrn(now, actor("ramesh.p"), id).state !== "POSTED")
    checkReceipt(now, "kiran.j", id);
  return oneGrn(now, actor("ramesh.p"), id);
};
test("the list names every category, and cement and steel start with a test", () => {
  const { categories, canEdit } = tests();
  assert.equal(canEdit, false);
  assert.deepEqual(
    categories.filter((c) => c.needsTest).map((c) => c.code).sort(),
    ["CEM", "STL"],
  );
  assert.equal(categories.find((c) => c.code === "AGG").needsTest, null);
});
test("only the Quality Manager of the project gives the mark", () =>
  inside(() => {
    for (const who of ["ramesh.p", "deepa.s", "naresh.p", "mahesh.r"])
      refuses(() => mark(who, { categoryId: "AGG" }), 403, /denied/);
    const far = qualityManager(bridge);
    refuses(() => mark(far, { categoryId: "AGG" }), 403, /denied/);
    const who = qualityManager();
    for (const [body, what] of [
      [{ categoryId: "AGG", reason: "short" }, /10 letters/],
      [{ categoryId: "AGG", needsTest: null }, /Choose Needs a test/],
      [{ categoryId: "ZZZ" }, /material of the list/],
      [{}, /material of the list/],
      [{ categoryId: "AGG", itemCode: itemRow("M-sand").code }, /of the list/],
      [{ categoryId: "CEM" }, /this mark already/],
    ])
      refuses(() => mark(who, body), 422, what);
  }));
test("a marked category is held from the next receipt, and a result frees it", () =>
  inside(() => {
    const who = qualityManager(),
      early = bring("M-sand");
    assert.equal(word(early), "NO_TEST");
    mark(who, { categoryId: "AGG" });
    const said = tests().categories.find((c) => c.code === "AGG");
    assert.deepEqual(
      [said.needsTest, said.by, said.reason],
      [true, "Padma L", "The client asks for a test report"],
    );
    // Who has to know has it on the list.
    for (const login of ["ramesh.p", "deepa.s"])
      assert.ok(
        row(
          "SELECT 1 FROM ui_work_items WHERE user_id=? AND title='Test before use · Aggregate and sand: Needs a test'",
          actor(login).userId,
        ),
      );
    // What came before keeps its word.
    assert.equal(word(early), "NO_TEST");
    refuses(
      () => release("deepa.s", early, { result: "FAILED", testReport: "A" }),
      409,
      /needs no test/,
    );
    const grn = bring("M-sand");
    assert.equal(word(grn), "HOLD");
    release("deepa.s", grn, { result: "PASSED", testReport: "SD-1" });
    assert.equal(word(grn), "PASSED");
    const bad = bring("M-sand");
    release("deepa.s", bad, { result: "FAILED", testReport: "SD-2" });
    assert.equal(word(bad), "FAILED");
  }));
test("an item may differ from its category, and goes back to it", () =>
  inside(() => {
    const who = qualityManager(),
      itemCode = itemRow(steel).code;
    assert.equal(tests(who, "fe550d").found[0].code, itemCode);
    mark(who, { itemCode, needsTest: false });
    assert.equal(word(load()), "NO_TEST");
    assert.deepEqual(
      tests().items.map((i) => [i.code, i.needsTest, i.categoryNeedsTest]),
      [[itemCode, false, true]],
    );
    mark(who, { itemCode, needsTest: null });
    assert.deepEqual(tests().items, []);
    assert.equal(word(load()), "HOLD");
  }));
test("the mark stays when the category is changed and approved", () =>
  inside(() => {
    const who = qualityManager(lake, "gopal.r"),
      find = () =>
        row(
          "SELECT * FROM mdm_catalog WHERE page='categories' AND code='AGG' AND project_id=? AND state='APPROVED'",
          lake,
        ),
      page = readPage(now, actor("padma.l"), "categories", {
        projectId: lake,
        id: find().id,
      }, true),
      open = writePage(
        now,
        actor("padma.l"),
        "categories",
        {
          projectId: lake,
          id: page.id,
          version: page.version,
          fields: { ...page.fields, name: "Aggregate, sand and dust" },
          reasonType: "CORRECTION",
          reason: "Stone dust is bought with them",
        },
        "edit",
      );
    writePage(
      now,
      actor("padma.l"),
      "categories",
      { projectId: lake, id: open.id, version: open.version },
      "submit",
    );
    // The mark comes while the change waits for its approval.
    mark(who, { categoryId: "AGG" });
    decide(now, "lakshmi.v", "MDM_CHANGE", open.id);
    decide(now, "suresh.b", "MDM_CHANGE", open.id);
    assert.equal(find().id, open.id);
    assert.equal(find().needs_test, 1);
    assert.equal(word(bring("M-sand")), "HOLD");
  }));
test("the page of the marks answers with the right and refuses without it", async () => {
  const pm = await login("ramesh.p"),
    far = await login("yadagiri.m");
  await far("inv/quality-hold?projectId=LVR-A", "GET", undefined, 403);
  await pm(
    "inv/needs-test",
    "PUT",
    {
      projectId: lake,
      categoryId: "AGG",
      needsTest: true,
      reason: "The client asks for a test report",
    },
    403,
  );
});
