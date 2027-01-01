// ERP-146: every registered billing type runs through the same checks. A new type is
// accepted only when it passes, and a type that answers in rupees does not.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import {
  eligibleLines,
  partsOf,
  planLines,
  progressOf,
  reportTables,
  typeOfPart,
  workDoneValueOf,
} from "../src/server/modules/bill/billLines.js";
import { contractRules } from "../src/server/modules/bill/options.js";
import { billScope } from "../src/server/modules/bill/service.js";
import {
  billable,
  billingTypes,
  lineProblems,
  registerBillingType,
  typeOf,
} from "../src/server/modules/bill/types/index.js";
import { boq } from "../src/server/modules/bill/types/boq/index.js";
import { store } from "../src/server/modules/updates/store.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  last = "2026-12-31",
  deps = withBill({ ...base, clock }),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  scope = (project) => billScope(deps, actor("harish.n"), project, "bill.home.view", "ff.bill.p2214"),
  add = (list, key) => list.reduce((n, x) => n + x[key], 0),
  draftOf = (project) =>
    one("SELECT id FROM bill_bills WHERE project_id=? AND state='DRAFT' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL", project)?.id;
// A part of each type with work that no bill has: the demo has the items of Lakeview and
// the stages of NH-44; the milestone and its part are made here.
const parts = {};
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  const g = scope(bridge),
    toll = s.save("proj_payment_parts", { project_id: bridge, name: "Toll plaza", basis: "Milestone payment", amount_paise: 1000000000 }),
    record = (code, on) => {
      const id = s.save("proj_records", {
        project_id: bridge, kind: "MILESTONE", reference: code, title: "Toll system " + code, description: "", state: "ACTIVE", due_on: "2026-12-15",
        category: "Contract", progress_state: "DONE", stage: 0, featured: 0, owner_id: actor("venkat.s").userId,
      });
      s.save("proj_milestones", { project_id: bridge, record_id: id, actual: on, contractual: 1, payment_linked: 1, basis: "Deliverable" });
      s.save("proj_milestone_payments", { project_id: bridge, record_id: id, amount_paise: 250000001 });
    };
  record("M-T1", "2026-12-15");
  record("M-T2", null);
  parts.BOQ = [scope(lake), partsOf(scope(lake)).find((p) => p.name === "Civil and structure")];
  parts.STAGE = [g, partsOf(g).find((p) => p.name === "Bridge works")];
  parts.MILESTONE = [g, partsOf(g).find((p) => p.id === toll)];
});
// What a type has to answer for a part. It throws with the words of the first problem.
function runs(key) {
  const [g, part] = parts[key],
    rules = contractRules(g),
    exceptId = draftOf(g.projectId),
    type = typeOf(key);
  assert.equal(typeOfPart(g, part).key, key);
  const master = type.masterOf(g, part);
  assert.equal(master.valuePaise, part.amount_paise, "the master has the value of the part, in paise");
  assert.ok(master.kind && Number.isSafeInteger(master.count) && Array.isArray(master.lines));
  for (const l of master.lines)
    assert.ok(l.code && l.description && l.uom && Number.isSafeInteger(l.valuePaise), "a line of the master: " + l.code);
  const lines = eligibleLines(g, rules, part, { to: last, exceptId });
  assert.ok(lines.length, "the part has work that no bill has");
  for (const l of lines) assert.deepEqual(lineProblems(l), [], l.code);
  assert.equal(new Set(lines.map((l) => [l.refId, l.rateX4, l.held?.no].join())).size, lines.length, "no work twice");
  // The bill saves the same figures: detail and total agree to the paisa.
  const plan = planLines(g, rules, {}, { to: last, exceptId }).lines.filter((l) => (l.fields.part_id ?? part.id) === part.id && type.kinds.includes(l.fields.item_kind));
  assert.equal(add(lines, "thisPaise"), plan.reduce((n, l) => n + l.fields.amount_paise, 0));
  assert.deepEqual(reportTables(g, rules, part, { to: last, exceptId })[0].rows.map((r) => r.code), lines.filter((l) => !l.held).map((l) => l.code));
  // Work done: a period and the one after it are the two together.
  const done = progressOf(g, part, last);
  assert.equal(done.type, key);
  for (const r of done.rows) assert.ok(r.code && r.uom && Number.isSafeInteger(r.valuePaise));
  assert.equal(
    workDoneValueOf(g, part, "2026-11-01", "2026-11-30") + workDoneValueOf(g, part, "2026-12-01", last),
    workDoneValueOf(g, part, "2026-11-01", last),
  );
  assert.equal(workDoneValueOf(g, part, "2000-01-01", last), done.valuePaise);
  return lines;
}
test("every registered type passes the same checks", () => {
  assert.deepEqual(billingTypes().map((t) => t.key), ["BOQ", "STAGE", "MILESTONE"]);
  for (const t of billingTypes()) {
    assert.ok(t.label && t.word && t.basis && t.flag && t.prompts.length, t.key);
    runs(t.key);
  }
});
test("a line says its money, its share and its gates in the common shape", () => {
  const [stage] = runs("STAGE"),
    [item] = runs("BOQ"),
    [milestone] = runs("MILESTONE");
  assert.deepEqual([stage.kind, stage.uom, stage.pctDoneBp, stage.cumPaise], ["STAGE", "%", 10000, stage.contractValuePaise]);
  assert.ok(stage.weightBp > 0 && stage.held.reason, "NH-44 has its two stages held, in words");
  assert.deepEqual([item.kind, item.rateX4 % 100, item.qtyTh > 0], ["BOQ", 0, true]);
  assert.deepEqual([milestone.thisPaise, milestone.prevPaise, milestone.held?.gate], [250000001, 0, "PROOF_MISSING"]);
  // Achieved only: the second milestone has no day yet.
  assert.equal(runs("MILESTONE").length, 1);
});
test("a type that answers in rupees is not accepted, and no bill takes its lines", () => {
  const [g, part] = parts.BOQ,
    rules = contractRules(g),
    x = { to: last, exceptId: draftOf(lake) },
    rupees = {
      ...boq,
      key: "RUPEES",
      picks: "rupees",
      label: "Cost plus",
      word: "Cost plus",
      basis: "Cost plus",
      kinds: ["AREA"],
      lines: (ctx, picked) =>
        boq.lines(ctx, picked).map((l) => ({
          ...l,
          fields: { ...l.fields, item_kind: "AREA", amount_paise: l.fields.amount_paise / 100, previous_paise: l.fields.previous_paise / 100 },
        })),
    },
    off = registerBillingType(rupees);
  try {
    s.save("proj_payment_parts", { basis: "Cost plus" }, s.find("proj_payment_parts", part.id));
    // The bills so far name the part as paid by its items; without them it is the new type.
    const bare = s.all("SELECT * FROM bill_client_bill_items WHERE part_id=? AND deleted_at IS NULL", part.id);
    db.prepare("UPDATE bill_client_bill_items SET deleted_at='test' WHERE part_id=?").run(part.id);
    try {
      const lines = eligibleLines(g, rules, part, x);
      assert.ok(lines.length && lines.every((l) => l.basis === "RUPEES"));
      assert.ok(lines.every((l) => lineProblems(l).includes("The quantity at the rate is the amount in paise")));
      assert.ok(!billable({ previous_paise: 0, amount_paise: 10.5 }) && !billable({ previous_paise: 0, amount_paise: 0 }));
      assert.throws(() => planLines(g, rules, {}, x), { status: 409, message: "The same work stands in two lines of the bill" });
    } finally {
      for (const i of bare) db.prepare("UPDATE bill_client_bill_items SET deleted_at=NULL WHERE id=?").run(i.id);
    }
  } finally {
    s.save("proj_payment_parts", { basis: "BOQ item rate" }, s.find("proj_payment_parts", part.id));
    off();
  }
  assert.equal(typeOf("RUPEES"), null);
  runs("BOQ");
});
test("an incomplete type, or one that stands in the way of another, is refused", () => {
  const { lines, ...half } = boq;
  assert.ok(lines);
  assert.throws(() => registerBillingType({ ...half, key: "HALF", basis: "Half", picks: "halves", kinds: ["X"] }), { status: 422 });
  assert.throws(() => registerBillingType(boq), { status: 409 });
  assert.throws(() => registerBillingType({ ...boq, key: "OTHER", picks: "x", kinds: ["AREA"] }), { status: 409 }, "one type for a basis of Step 11");
  assert.throws(() => registerBillingType({ ...boq, key: "OTHER", picks: "x", basis: "Other" }), { status: 409 }, "one type for a kind of line");
});
test("a new type needs its folder and its line, and the bill takes it", () => {
  const g = scope(bridge),
    rules = contractRules(g),
    part = s.save("proj_payment_parts", { project_id: bridge, name: "Site office", basis: "Annuity", amount_paise: 1200000 }),
    off = registerBillingType({
      key: "ANNUITY", label: "Annuity", word: "Annuity", basis: "Annuity", flag: "ff.bill.p2214", kinds: ["AREA"], billKind: "ANNUITY", picks: "months",
      masterOf: (_, p) => ({ kind: "ANNUITY", name: "12 months", valuePaise: p.amount_paise, count: 1, lines: [] }),
      progressOf: (_g, _p, date) => (date < "2026-12-31" ? [] : [{ code: "AN-12", uom: "month", qtyTh: 1000, pctDoneBp: null, valuePaise: 100000 }]),
      collect: ({ parts: all, ways }) => all.filter((p) => ways.get(p.id) === "ANNUITY"),
      chosen: () => [],
      again: () => [],
      lines: (_, picked) =>
        picked.map((p) => ({
          code: "AN-12",
          gates: [{ gate: "RFI", word: "NOT_NEEDED" }],
          fields: { item_kind: "AREA", part_id: p.id, item_code: "AN-12", description: "December", unit: "month", rate_paise: 100000, previous_milli: 0, this_milli: 1000, previous_paise: 0, amount_paise: 100000 },
        })),
      recordOf: () => ({}),
      worthOf: (_, l) => ({ contractValuePaise: l.fields.amount_paise * 12 }),
      refresh: () => null,
      ledgerLine: () => ({}),
    });
  parts.ANNUITY = [g, partsOf(g).find((p) => p.id === part)];
  try {
    const [line] = runs("ANNUITY");
    assert.deepEqual([line.basis, line.thisPaise, line.contractValuePaise], ["ANNUITY", 100000, 1200000]);
    assert.ok(planLines(g, rules, {}, { to: last, exceptId: draftOf(bridge) }).lines.some((l) => l.code === "AN-12"));
  } finally {
    s.save("proj_payment_parts", { deleted_at: "test" }, s.find("proj_payment_parts", part));
    off();
  }
});
