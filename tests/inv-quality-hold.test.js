import test from "node:test";
import assert from "node:assert/strict";
import { login, actor } from "./helpers/catchup.js";
import {
  all,
  bridge,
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
      ["deepa.s", "ramesh.p"],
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
  assert.match(told, /deepa\.s/);
  assert.match(told, /naresh\.p|raju\.k/);
});
