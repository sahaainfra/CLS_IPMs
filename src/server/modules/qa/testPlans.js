// The test plan of each material of a project, and the acceptance of cubes. The
// page starts from examples. A plan works from the moment the Quality Manager has
// put it in force; every change is a new revision with its reason.
import {
  cubeMaterial,
  exampleCubes,
  examplePlans,
  frequencies,
  planEdit,
  testPlaces,
  windowOf,
} from "../../../shared/qaTests.js";
import { testFlag, testView } from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { categories, categoryOf } from "../inv/holds.js";
import { may, nameOf, sameVersion, wholeOf } from "../site/service.js";
import { atomic } from "../updates/store.js";
import { replayed } from "./lineSettings.js";
import { oneOf, onlineOnly, qaScope } from "./service.js";
export const plans = "qa_test_plans";
const code = /^[A-Z][A-Z0-9_]{0,39}$/;
export const inForce = (g) =>
  g.s.all(
    "SELECT * FROM qa_test_plans WHERE company_id=? AND project_id=? AND state='IN_FORCE' AND deleted_at IS NULL ORDER BY material",
    g.s.c,
    g.projectId,
  );
export const linesOf = (plan) =>
  JSON.parse(plan.lines_json).filter((l) => l.on);
// The plan of an item: one that names the item, or the one of its category.
export function planFor(g, item) {
  const rows = inForce(g).filter((p) => p.material !== cubeMaterial);
  if (!rows.length) return null;
  const category = categoryOf(g, item)?.code;
  return (
    rows.find((p) => JSON.parse(p.item_ids_json).includes(item.id)) ??
    (category && rows.find((p) => p.category_code === category)) ??
    null
  );
}
// The acceptance of cubes: the one of the Quality Manager, or the example.
export function cubeRule(g) {
  const plan = g.s.one(
    "SELECT * FROM qa_test_plans WHERE company_id=? AND project_id=? AND material=? AND state='IN_FORCE' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    cubeMaterial,
  );
  return {
    ...exampleCubes,
    ...(plan && JSON.parse(plan.rules_json)),
    confirmed: !!plan,
  };
}
const gradeKey = (grade) => /M\s?\d{2,3}/.exec(grade ?? "")?.[0].replace(" ", "") ?? "";
export const agesOf = (rule, grade, usual) => rule.ages[gradeKey(grade)] ?? usual;
// ---------- reading ----------
// The example of a material, with the changes that were approved before anybody put
// it in force.
export const exampleOf = (g, material) => {
  const e = examplePlans.find((x) => x.material === material);
  return e && { ...e, lines: replayed(g, "TEST", material, e.lines) };
};
const shown = (g, row, example) => {
  const plan = row
    ? {
        title: row.title,
        lines: JSON.parse(row.lines_json),
        certificate: row.certificate,
        certificateAccepts: !!row.certificate_accepts,
        windowDays: row.window_days,
        categoryCode: row.category_code,
        itemIds: JSON.parse(row.item_ids_json),
      }
    : {
        title: example.title,
        lines: example.lines,
        certificate: example.certificate,
        certificateAccepts: example.certificateAccepts === true,
        windowDays: windowOf,
        categoryCode: null,
        itemIds: [],
      };
  return {
    material: row?.material ?? example.material,
    unit: row ? JSON.parse(row.rules_json).unit : example.unit,
    ...plan,
    example: !row,
    version: row?.version ?? 0,
    revision: row?.revision ?? null,
    reason: row?.reason ?? null,
    by: row ? nameOf(g.s, row.created_by) : null,
    on: row?.created_at ?? null,
  };
};
function planPage(g) {
  const rows = inForce(g),
    own = rows.filter(
      (r) =>
        r.material !== cubeMaterial &&
        !examplePlans.some((e) => e.material === r.material),
    ),
    cubes = rows.find((r) => r.material === cubeMaterial),
    rule = cubeRule(g);
  return {
    projectId: g.projectId,
    canEdit: may(g, planEdit),
    plans: [
      ...examplePlans.map((e) =>
        shown(g, rows.find((r) => r.material === e.material), exampleOf(g, e.material)),
      ),
      ...own.map((r) => shown(g, r)),
    ],
    cubes: {
      marginMilli: rule.marginMilli,
      dropMilli: rule.dropMilli,
      group: rule.group,
      windowDays: rule.windowDays,
      ages: rule.ages,
      example: !cubes,
      version: cubes?.version ?? 0,
      reason: cubes?.reason ?? null,
      by: cubes ? nameOf(g.s, cubes.created_by) : null,
      on: cubes?.created_at ?? null,
    },
    categories: categories(g.s, g.projectId).map((c) => ({
      code: c.code,
      name: c.name,
    })),
  };
}
export const getPlans = (deps, { actor, query: q }) =>
  planPage(qaScope(deps, actor, q?.projectId, testView, testFlag));
// ---------- writing ----------
const limit = (v) => {
  check(
    v === null || v === undefined || (Number.isSafeInteger(v) && Math.abs(v) <= 1e9),
    422,
    "Check the limits of the test",
  );
  return v ?? null;
};
function valueOf(v) {
  const key = String(v?.key ?? ""),
    least = limit(v?.least),
    most = limit(v?.most);
  check(code.test(key), 422, "Check the values of the test");
  check(
    least === null || most === null || least <= most,
    422,
    "Check the limits of the test",
  );
  return {
    key,
    label: textOf(v.label, "Name the value", { needed: true, most: 80 }),
    unit: textOf(v.unit, "Check the unit", { needed: true, most: 20 }),
    least,
    most,
  };
}
export function testLine(l, before = []) {
  const key = String(l?.key ?? ""),
    old = before.find((x) => x.key === key),
    frequency = oneOf(l?.frequency, frequencies, "Choose how often"),
    everyMilli = wholeOf(l.everyMilli, "Check the quantity") || null,
    everyDays = wholeOf(l.everyDays, "Check the days", { most: 366 }) || null,
    values = listOf(l.values, "Check the values of the test", 12).map(valueOf);
  check(code.test(key), 422, "Check the test");
  check(
    frequency !== "RUN" || everyMilli || everyDays,
    422,
    "Give the quantity or the days of this test",
  );
  check(
    new Set(values.map((v) => v.key)).size === values.length,
    422,
    "Check the values of the test",
  );
  // A locked test is never switched off, and nobody unlocks it by the way.
  check(!old?.locked || l.on !== false, 422, "This test is locked and stays on");
  return {
    key,
    title: textOf(l.title, "Write the test", { needed: true, most: 120 }),
    standard: textOf(l.standard, "Check the standard", { most: 120 }),
    frequency,
    everyMilli,
    everyDays: frequency === "RUN" ? everyDays : null,
    place: oneOf(l.place, testPlaces, "Choose the laboratory"),
    dueDays: wholeOf(l.dueDays, "Check the days", { needed: true, most: 180 }),
    values,
    locked: old?.locked ?? l.locked === true,
    on: l.on !== false,
    later: l.later === true,
    contract: l.contract === true,
    // Where an added test comes from stays with it.
    ...(old?.source && { source: old.source, addedBy: old.addedBy }),
    ...(old?.te && { te: old.te }),
  };
}
function cubesOf(b) {
  const ages = {};
  for (const [grade, list] of Object.entries(b.ages ?? {})) {
    check(
      /^M\d{2,3}$/.test(grade) &&
        Array.isArray(list) &&
        list.length > 0 &&
        list.every((n) => [7, 14, 21, 28, 56].includes(n)),
      422,
      "Check the test ages of the grade",
    );
    ages[grade] = [...new Set(list)].sort((a, c) => a - c);
  }
  const mpa = (v) =>
    wholeOf(v, "Check the strengths", { needed: true, most: 20000 });
  const group = wholeOf(b.group, "Check the number of sets", { needed: true, most: 10 });
  check(group > 0, 422, "Check the number of sets");
  return {
    marginMilli: mpa(b.marginMilli),
    dropMilli: mpa(b.dropMilli),
    group,
    ages,
  };
}
// Puts a plan in force, or its next revision. Lots that are there keep theirs.
export function putPlan(deps, { actor, body: b }) {
  const g = qaScope(deps, actor, b?.projectId, planEdit, testFlag),
    material = String(b.material ?? "").trim().toUpperCase(),
    cubes = material === cubeMaterial;
  onlineOnly(b);
  check(code.test(material), 422, "Choose the material");
  const reason = textOf(b.reason, "Give the reason in 10 letters or more", {
    needed: true,
    most: 500,
  });
  check(reason.length >= 10, 422, "Give the reason in 10 letters or more");
  return atomic(deps.db, () => {
    const rows = inForce(g),
      old = rows.find((r) => r.material === material),
      example = exampleOf(g, material);
    if (old) sameVersion(old, b, () => planPage(g));
    else check(!b.version, 409, "Record changed");
    const window = wholeOf(b.windowDays, "Check the days", { needed: true, most: 90 });
    check(window > 0, 422, "Check the days");
    const fields = {
      project_id: g.projectId,
      material,
      revision: old ? old.revision + 1 : 0,
      window_days: window,
      reason,
    };
    if (cubes)
      Object.assign(fields, {
        title: "Concrete cubes",
        rules_json: JSON.stringify({ ...cubesOf(b), windowDays: window }),
      });
    else {
      const before = old ? JSON.parse(old.lines_json) : (example?.lines ?? []),
        lines = listOf(b.lines, "Check the test", 30).map((l) => testLine(l, before)),
        certificate = textOf(b.certificate, "Check the certificate", { most: 80 }),
        items = listOf(b.itemIds, "Choose the items", 100),
        category = b.categoryCode || null;
      check(
        new Set(lines.map((l) => l.key)).size === lines.length &&
          before.every((x) => !x.locked || lines.some((l) => l.key === x.key)),
        422,
        "This test is locked and stays on",
      );
      check(lines.some((l) => l.on) || certificate, 422, "A plan needs a test or a certificate");
      check(
        b.certificateAccepts !== true || certificate,
        422,
        "Name the certificate that may accept a lot",
      );
      check(
        !category || categories(g.s, g.projectId).some((c) => c.code === category),
        422,
        "Choose a material of the list",
      );
      check(
        items.every((id) => g.s.find("mdm_items", String(id))?.project_id === g.projectId),
        422,
        "Choose the items",
      );
      // A test that no receipt asks for, like that of water, needs no material.
      check(
        category || items.length || lines.every((l) => l.frequency === "RUN" && !l.everyMilli),
        422,
        "Choose the category or the items of this plan",
      );
      const others = rows.filter((r) => r.material !== material);
      check(
        !category || !others.some((r) => r.category_code === category),
        409,
        "Another plan has this category. Choose the items here",
      );
      check(
        !others.some((r) => JSON.parse(r.item_ids_json).some((id) => items.includes(id))),
        409,
        "Another plan has one of these items",
      );
      Object.assign(fields, {
        title: textOf(b.title, "Write the title", { needed: true, most: 80 }),
        category_code: category,
        item_ids_json: JSON.stringify([...new Set(items)]),
        lines_json: JSON.stringify(lines),
        certificate,
        certificate_accepts: Number(b.certificateAccepts === true),
        // Quantities of the plan count only in this unit.
        rules_json: JSON.stringify({ unit: textOf(b.unit, "Check the unit", { most: 20 }) }),
      });
    }
    if (old) g.s.save(plans, { state: "REPLACED" }, old);
    g.s.save(plans, fields);
    return planPage(g);
  });
}
// The items that a plan can name.
export function findItems(deps, { actor, query: q }) {
  const g = qaScope(deps, actor, q?.projectId, testView, testFlag),
    text = String(q.q ?? "").trim();
  check(text.length <= 80, 422, "The text is too long");
  const like = "%" + text.toLowerCase().replace(/[\\%_]/g, "\\$&") + "%";
  return {
    items: g.s.all(
      "SELECT id,code,name FROM mdm_items WHERE company_id=? AND project_id=? AND in_use=1 AND deleted_at IS NULL AND (lower(name) LIKE ? ESCAPE '\\' OR lower(code) LIKE ? ESCAPE '\\') ORDER BY name LIMIT 30",
      g.s.c,
      g.projectId,
      like,
      like,
    ),
  };
}
export const routes = [
  ["get", "/qa/test-plans", testView, getPlans],
  ["get", "/qa/test-plans/items", testView, findItems],
  ["put", "/qa/test-plans", planEdit, putPlan],
];
