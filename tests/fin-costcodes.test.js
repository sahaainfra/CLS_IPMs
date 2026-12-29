import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login as signIn } from "./helpers/catchup.js";
import { kinds } from "../src/server/modules/fin/kinds.js";
import {
  listCostCodes,
  overheadHeads,
} from "../src/server/modules/fin/service.js";
import { createBudgetService } from "../src/server/modules/bud/service.js";
import { store } from "../src/server/modules/updates/store.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
const propose = async (who, items, status = 202) =>
  (await login(who))(
    "fin/changes",
    "POST",
    { reason: "Costs to be seen apart", items },
    status,
  );
test("usage counts match the budgets in force", async () => {
  const get = await login("naveen.k"),
    { rows, defaults, counts } = await get("fin/cost-codes?withUsage=true");
  assert.deepEqual(counts, { heads: 6, codes: 20 });
  const inForce = db
    .prepare(
      `SELECT l.cost_code code,l.project_id project,count(*) n FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id
 WHERE d.kind='BUDGET' AND d.state='APPROVED' AND l.deleted_at IS NULL AND l.cost_code IS NOT NULL AND l.cost_code<>'' GROUP BY 1,2 ORDER BY 1,2`,
    )
    .all()
    .map((r) => [r.code, r.project, r.n]);
  const shown = rows.flatMap((r) =>
    r.usage.map((u) => [r.code, u.project, u.lines]),
  );
  assert.ok(inForce.length > 6);
  assert.deepEqual(shown.sort(), inForce.sort());
  // Every line with a WBS stands in one section.
  const labour = rows.find((r) => r.code === "LAB-SKL").usage[0];
  assert.equal(
    labour.sections.reduce((n, x) => n + x.lines, 0),
    labour.lines,
  );
  assert.deepEqual(defaults.codes.sort(), [
    "HOH-ADMIN",
    "LAB-SKL",
    "MAT-OTH",
    "PLT-HIRE",
    "SOH-EST",
    "SUB-CIV",
  ]);
  // BUD-0007 has two mapped subcontract lines in addition to the
  // contingency and reserve, which have no cost classification.
  const lakeview = defaults.projects.find((p) => p.project === "LVR-A");
  assert.deepEqual(
    [lakeview.lines, lakeview.onDefaults, lakeview.withoutClass],
    [28, 24, 2],
  );
  assert.ok(inForce.some(([code, project, count]) =>
    code === "LAB-CON" && project === "LVR-A" && count === 2
  ));
  const nh = defaults.projects.find((p) => p.project === "NH44-B");
  assert.deepEqual(
    [nh.onDefaults, nh.waiting.onDefaults, nh.withoutClass],
    [16, 11, 2],
  );
  assert.equal(
    (await get("fin/cost-codes")).rows.some((r) => "usage" in r),
    false,
  );
});
test("similar codes share a word with the name", async () => {
  const get = await login("sravani.t"),
    find = async (name) =>
      (
        await get("fin/cost-codes/similar?name=" + encodeURIComponent(name))
      ).rows.map((r) => r.code);
  assert.deepEqual((await find("Formwork subcontracts")).slice(0, 2).sort(), [
    "SUB-CIV",
    "SUB-MEP",
  ]);
  assert.ok((await find("Ready mix concrete")).includes("MAT-RMC"));
  assert.deepEqual(await find("Drone survey"), []);
  await get("fin/cost-codes/similar?name=", "GET", undefined, 422);
  await (
    await login("kiran.j")
  )("fin/cost-codes/similar?name=Steel", "GET", undefined, 403);
});
test("a code that a budget uses cannot be blocked", async () => {
  const { rows } = await (
      await login("naveen.k")
    )("fin/cost-codes?withUsage=true"),
    used = rows.find((r) => r.usage.length),
    free = rows.find((r) => !r.usedText && r.state === "ACTIVE");
  assert.match(used.usedText, /^Used by \d+ budget lines? on /);
  const block = (key) => [
    { kind: "COST_CODE", key, values: { state: "BLOCKED" } },
  ];
  await propose("sravani.t", block(used.code), 409);
  const s = store(deps, actor("sravani.t"));
  assert.throws(
    () =>
      kinds.COST_CODE.write(s, used.code, {
        ...kinds.COST_CODE.read(s, used.code),
        state: "BLOCKED",
      }),
    { status: 409, message: used.usedText },
  );
  const c = await propose("sravani.t", block(free.code));
  assert.equal(c.items[0].changes[0].new, "BLOCKED");
});
test("a new head needs a class, the class of the head above it", async () => {
  const head = (values) => [{ kind: "COST_HEAD", key: "5.12", values }];
  await propose("sravani.t", head({ name: "Survey", parent: "5" }), 422);
  await propose(
    "sravani.t",
    head({ name: "Survey", parent: "5", costClass: "DIRECT" }),
    422,
  );
  const c = await propose(
    "sravani.t",
    head({ name: "Survey", parent: "5", costClass: "SITE_OVERHEAD" }),
  );
  assert.equal(
    c.items[0].changes.find((x) => x.field === "costClass").new,
    "SITE_OVERHEAD",
  );
});
test("the class comes from the head and not from the code", () => {
  const lakshmi = actor("lakshmi.v"),
    s = store(deps, lakshmi);
  db.exec("SAVEPOINT class_test");
  try {
    kinds.COST_CODE.write(s, "SOH-BIA", {
      name: "Business development, company",
      head: "6.1",
      account: "560005",
      state: "ACTIVE",
    });
    const { rows } = listCostCodes(deps, lakshmi);
    const of = (code) => rows.find((r) => r.code === code).costClass;
    assert.equal(of("SOH-BIA"), "HEAD_OFFICE");
    assert.equal(of("SOH-EST"), "SITE_OVERHEAD");
    assert.equal(of("MAT-CEM"), "DIRECT");
    // The class is null on no head.
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM fin_cost_heads WHERE cost_class IS NULL",
        )
        .get().n,
      0,
    );
  } finally {
    db.exec("ROLLBACK TO class_test; RELEASE class_test");
  }
});
test("a head office code is refused on a project's overhead line", () => {
  const kavitha = actor("kavitha.n"),
    projectId = "NH44-B",
    s = store(deps, kavitha),
    service = createBudgetService({ deps, actor: kavitha, s, projectId });
  db.exec("SAVEPOINT overhead_test");
  try {
    const d = db
      .prepare(
        "SELECT * FROM bud_documents WHERE project_id=? AND reason_type='COST_CODE_MAPPING'",
      )
      .get(projectId);
    const line = db
      .prepare(
        "SELECT id FROM bud_lines WHERE budget_id=? AND category='OVERHEAD' LIMIT 1",
      )
      .get(d.id);
    const map = (costCode) =>
      service.mapCodes({ ...d, state: "DRAFT" }, [{ id: line.id, costCode }]);
    assert.throws(() => map("HOH-ADMIN"), {
      status: 422,
      message: "HOH-ADMIN is a head office code. Choose a site overhead code",
    });
    map("SOH-UTIL");
  } finally {
    db.exec("ROLLBACK TO overhead_test; RELEASE overhead_test");
  }
});
test("the site overhead heads are one list", async () => {
  const names = [
    "Staff",
    "Site set-up and camp",
    "Electricity and water",
    "Security",
    "Safety",
    "Quality testing",
    "Staff vehicles",
    "Liaison and business development",
    "Bank guarantee and insurance",
    "Phone, internet and other",
    "Closing costs",
  ];
  const list = overheadHeads(store(deps, actor("lakshmi.v")));
  assert.deepEqual(
    list.map((h) => h.name),
    names,
  );
  assert.deepEqual(
    list.slice(0, 4).map((h) => h.codes),
    [["SOH-STAFF"], ["SOH-EST"], ["SOH-UTIL"], []],
  );
  const page = await (await login("naveen.k"))("fin/cost-codes");
  assert.deepEqual(page.overheadHeads, list);
});
