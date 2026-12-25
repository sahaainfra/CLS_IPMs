import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login as signIn } from "./helpers/catchup.js";
import {
  applyMapping,
  previewMapping,
  proposeCodes,
  saveRules,
} from "../src/server/modules/fin/wbsMapping.js";
import { store } from "../src/server/modules/updates/store.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
const kavitha = actor("kavitha.n"),
  nh = "NH44-B";
function tried(run) {
  db.exec("SAVEPOINT wbs_test");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO wbs_test; RELEASE wbs_test");
  }
}
// The project without its open revision.
const free = (run) =>
  tried(() => {
    db.exec(`UPDATE bud_documents SET state='WITHDRAWN' WHERE project_id='NH44-B' AND kind='BUDGET' AND state='SUBMITTED';
      UPDATE core_revisions SET status='CANCELLED' WHERE project_id='NH44-B' AND entity_type='bud.budget' AND status='SUBMITTED'`);
    return run();
  });
const line = (category, resource, wbs_code = nh + ".01", more = {}) => ({
  id: resource,
  project_id: nh,
  category,
  resource,
  wbs_code,
  cost_code: "OLD",
  ...more,
});
const code = (l, options) => {
  const [p] = proposeCodes(deps, kavitha, [l], options);
  return [p.to, p.rule];
};
test("each kind of line finds its cost code", () => {
  for (const [category, resource, to, rule] of [
    ["MATERIAL", "TMT Fe550D · Reinforcement", "MAT-STL", "CATEGORY STEEL"],
    ["MATERIAL", "Cement", "MAT-CEM", "CATEGORY CEMENT"],
    ["PLANT_CONCRETE", "RCC M35", "MAT-RMC", "CATEGORY PLANT_CONCRETE"],
    ["LABOUR", "Mason", "LAB-SKL", "RESOURCE"],
    ["LABOUR", "Beldar / mazdoor", "LAB-UNS", "RESOURCE"],
    ["LABOUR", "Unskilled labour", "LAB-UNS", "RESOURCE"],
    ["LABOUR", "Labour contractor, shuttering", "LAB-CON", "RESOURCE"],
    ["EQUIPMENT", "Diesel for cranes", "PLT-FUEL", "RESOURCE"],
    ["EQUIPMENT", "Equipment hire", "PLT-HIRE", "RESOURCE"],
    ["SUBCONTRACT", "Piling work", "SUB-CIV", "RESOURCE"],
    ["SUBCONTRACT", "Electrical work", "SUB-MEP", "RESOURCE"],
    ["OVERHEAD", "Site staff salaries", "SOH-STAFF", "RESOURCE"],
    ["OVERHEAD", "Electricity and water", "SOH-UTIL", "RESOURCE"],
    ["OTHER", "Other direct costs", "MAT-OTH", "RESOURCE"],
    ["CONTINGENCY", "Contingency", "", "NO_CODE"],
    ["RESERVE", "Escalation", "", "NO_CODE"],
    ["LABOUR", "Site labour", "OLD", "KEEP"],
    ["EQUIPMENT", "Needle vibrator", "OLD", "KEEP"],
  ])
    assert.deepEqual(code(line(category, resource)), [to, rule], resource);
});
test("our own machine is known by its number in the plant register", () => {
  for (const hired of [0, 1]) {
    const m = db
      .prepare(
        "SELECT code,project_id FROM plant_machines WHERE hired=? AND deleted_at IS NULL LIMIT 1",
      )
      .get(hired);
    if (m)
      assert.equal(
        code(line("EQUIPMENT", "Machine " + m.code), {
          project: m.project_id,
        })[0],
        hired ? "PLT-HIRE" : "PLT-OWN",
      );
  }
});
test("a rule of a WBS section comes before the others", () => {
  const rules = [
    { section: nh + ".03", appliesTo: "SUBCONTRACT", costCode: "SUB-MEP" },
    { section: "*", appliesTo: "ITEM:CEMENT", costCode: "MAT-OTH" },
    { section: nh + ".04", appliesTo: "*", costCode: "MAT-OTH" },
  ];
  const at = (l) => code(l, { rules });
  assert.deepEqual(at(line("SUBCONTRACT", "Piling", nh + ".03.002")), [
    "SUB-MEP",
    "OVERRIDE",
  ]);
  assert.equal(at(line("SUBCONTRACT", "Piling", nh + ".031"))[0], "SUB-CIV");
  assert.equal(at(line("MATERIAL", "Cement"))[0], "MAT-OTH");
  assert.equal(at(line("LABOUR", "Mason", nh + ".04"))[1], "OVERRIDE");
  // No rule puts a code on a site overhead by accident, or on the contingency.
  assert.equal(at(line("OVERHEAD", "Site staff", nh + ".04"))[0], "SOH-STAFF");
  assert.equal(at(line("CONTINGENCY", "Contingency", nh + ".04"))[0], "");
});
test("the preview agrees in total and keeps overheads clean", async () => {
  const d = await (
    await login("sravani.t")
  )("fin/wbs-mapping/preview", "POST", {
    projectId: nh,
  });
  assert.equal(d.totalPaise, 76_90_00_000_00);
  assert.equal(d.marginPct, 11.52);
  const add = (key) => d.heads.reduce((n, h) => n + h[key], 0);
  assert.equal(add("beforePaise"), d.totalPaise);
  assert.equal(add("afterPaise"), d.totalPaise);
  assert.deepEqual(
    [d.counts.lines, d.counts.change, d.counts.keep, d.counts.noCode],
    [18, 5, 11, 2],
  );
  for (const l of d.lines)
    if (["OTHER", "CONTINGENCY", "RESERVE"].includes(l.type))
      assert.doesNotMatch(l.to, /^(SOH|HOH)-/);
  const head = Object.fromEntries(
    d.heads.map((h) => [h.name, h.afterPaise / 1e9]),
  );
  assert.deepEqual(head, {
    // ₹35,00,000 went from the contingency to pile concrete.
    Material: 37.45,
    Labour: 11.4,
    Plant: 10.9,
    Subcontract: 10.2,
    "Site overheads": 5.1,
    Contingency: 1.04,
    Reserve: 0.81,
  });
  assert.equal(d.open.revision, 1);
  assert.equal(d.draft, null);
  await (
    await login("kiran.j")
  )("fin/wbs-mapping/preview", "POST", { projectId: nh }, 403);
});
test("an open revision is named and nothing is written", async () => {
  const send = await login("sravani.t"),
    lines = () => db.prepare("SELECT count(*) n FROM bud_lines").get().n,
    before = lines();
  for (const projectId of [nh, "LVR-A"])
    await send("fin/wbs-mapping/apply", "POST", { projectId }, 409);
  assert.equal(lines(), before);
  assert.throws(() => applyMapping(deps, kavitha, { projectId: nh }), {
    status: 409,
    message: /^BUD-\d+ Rev 1 is open\. Wait until Rev 1 is decided$/,
  });
  const other = await send("fin/wbs-mapping/preview", "POST", {
    projectId: "LVR-A",
  });
  assert.equal(other.open.revision, 1);
});
test("apply makes one draft, moves the lines and no money", () => {
  free(() => {
    const made = applyMapping(deps, kavitha, { projectId: nh });
    assert.equal(made.state, "DRAFT");
    assert.equal(made.totalPaise, 76_90_00_000_00);
    assert.equal(made.marginPct, 11.52);
    assert.equal(made.changed, 7);
    const codes = Object.fromEntries(
      db
        .prepare(
          "SELECT cost_code c,count(*) n FROM bud_lines WHERE budget_id=? AND deleted_at IS NULL GROUP BY 1",
        )
        .all(made.id)
        .map((r) => [r.c, r.n]),
    );
    assert.deepEqual(codes, {
      "": 2,
      "LAB-SKL": 1,
      "MAT-CEM": 1,
      "MAT-OTH": 3,
      "MAT-RMC": 3,
      "MAT-STL": 1,
      "PLT-HIRE": 2,
      "SOH-EST": 1,
      "SUB-CIV": 4,
    });
    // The same draft takes a changed rule. No second revision is made.
    const again = applyMapping(deps, kavitha, {
      projectId: nh,
      rules: [{ section: "*", appliesTo: "SUBCONTRACT", costCode: "SUB-MEP" }],
    });
    assert.equal(again.id, made.id);
    assert.equal(again.changed, 4);
    const view = previewMapping(deps, kavitha, { projectId: nh });
    assert.equal(view.draft.unchanged, true);
    // Another person's draft is an open revision.
    assert.throws(
      () => applyMapping(deps, actor("sravani.t"), { projectId: nh }),
      { status: 409 },
    );
  });
});
test("a draft whose total moved is not ready to send", () => {
  free(() => {
    const { id } = applyMapping(deps, kavitha, { projectId: nh });
    db.prepare(
      "UPDATE bud_lines SET amount_paise=amount_paise+100 WHERE id=(SELECT id FROM bud_lines WHERE budget_id=? LIMIT 1)",
    ).run(id);
    const { draft } = previewMapping(deps, kavitha, { projectId: nh });
    assert.equal(draft.unchanged, false);
  });
});
test("rules are kept for the project and checked", async () => {
  const put = await login("sravani.t"),
    rule = {
      section: nh + ".03",
      appliesTo: "SUBCONTRACT",
      costCode: "SUB-CIV",
    };
  const save = (rules, status) =>
    put("fin/wbs-mapping/rules", "PUT", { projectId: nh, rules }, status);
  assert.equal((await save([rule])).rules.length, 1);
  const { rules } = await put("fin/wbs-mapping/rules?projectId=" + nh);
  assert.deepEqual(
    rules.map((r) => [r.section, r.appliesTo, r.costCode]),
    [[nh + ".03", "SUBCONTRACT", "SUB-CIV"]],
  );
  for (const wrong of [
    { ...rule, section: "LVR-A.01" },
    { ...rule, appliesTo: "WATER" },
    { ...rule, costCode: "NOPE" },
    { ...rule, costCode: "HOH-ADMIN" },
    { ...rule, costCode: "SOH-EST" },
  ])
    await save([wrong], 422);
  await save([rule, rule], 422);
  await (
    await login("ramesh.p")
  )("fin/wbs-mapping/rules", "PUT", { projectId: "LVR-A", rules: [] }, 403);
  assert.deepEqual((await save([])).rules, []);
  tried(() =>
    assert.equal(
      saveRules(deps, kavitha, { projectId: nh, rules: [rule] }).rules.length,
      1,
    ),
  );
});
