// One tracker for every test: cube sets, the tests of a lot and those that are due
// by quantity or by days. The database groups, counts and pages the rows; nothing
// of the state is worked out in the browser.
import {
  acceptance,
  managerAfter,
  testGroups,
  testKinds,
  testStages,
} from "../../../shared/qaTests.js";
import {
  cardView,
  costView,
  gradeStrength,
  requestStates,
  sampleCreate,
  testCreate,
  testEnter,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { may, nameOf } from "../site/service.js";
import { offset, store, today } from "../updates/store.js";
import { workflow } from "../../platform/workflow/service.js";
import { qualityBudget } from "./budget.js";
import { equipmentIn, listEquipment } from "./labEquipment.js";
import { isOptional, lineOf, lotRoutes, lotWord } from "./lots.js";
import { labelsOn, scanNeeded } from "./cubeLabels.js";
import { laboratoriesOf } from "./contractRules.js";
import { optionOf } from "./options.js";
import { waitingWith } from "./papers.js";
import { pointsOf } from "./pourCards.js";
import { oneOf, qaProjects, qaRecord, qaScope } from "./service.js";
import { filesOf, photosShown } from "./testFiles.js";
import { cubeRule } from "./testPlans.js";
import { answerWith, isMissed, kinds, numberOf, stageOf } from "./testSteps.js";
const limit = 30;
// ---------- the rows ----------
// Sets of one pour with the same age and the same stage are one row. A missed test
// is one whose sample was not taken, or whose time passed, and that has no result.
const missedSql = (t) =>
  `(?2>coalesce(${t}.last_on,${t}.due_on) AND ${t}.sent_back IS NULL)`;
const rowsSql = `WITH raw AS (
 SELECT 'cube' kind,t.id,t.project_id,t.paper,t.due_on,t.last_on,t.passed,t.laboratory_id,t.lab_reference,t.mean_milli,t.tested_on,t.report_file_id,t.ncr_id,
  CASE WHEN t.state='PLANNED' AND t.sent_on IS NOT NULL THEN 'SENT' ELSE t.state END stage,
  (t.state='PLANNED' AND t.sent_on IS NULL AND ${missedSql("t")}) missed,
  0 optional,t.missed_reason IS NOT NULL closing,'CUBES' material,NULL title,t.age_days,s.grade,s.location place,c.reference doc,s.pour_card_id card_id,
  c.cube_sets_planned planned,c.state card_state,NULL lot_id,1 sets,coalesce(s.pour_card_id,s.location) source
 FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id LEFT JOIN qa_pour_cards c ON c.id=s.pour_card_id
 WHERE t.company_id=?1 AND t.project_id IN (SELECT value FROM json_each(?3)) AND t.deleted_at IS NULL
 UNION ALL
 SELECT CASE t.kind WHEN 'LOT' THEN 'material' WHEN 'PERIODIC' THEN 'periodic' ELSE 'cube' END,t.id,t.project_id,t.paper,t.due_on,t.last_on,t.passed,t.laboratory_id,t.lab_reference,NULL,t.tested_on,t.report_file_id,coalesce(t.ncr_id,l.ncr_id),
  t.state,
  (t.kind='NOT_CAST' AND t.state='PLANNED') OR (t.state IN ('PLANNED','SAMPLED') AND ${missedSql("t")}),
  coalesce(l.state='OPEN' AND g.quality_state='NO_REPORT' AND t.contract=0 AND t.state IN ('PLANNED','SAMPLED','SENT'),0),
  t.missed_reason IS NOT NULL,t.material,t.title,NULL,c.grade,coalesce(i.name,c.location),coalesce(l.reference,c.reference,t.reference),t.pour_card_id,
  NULL,NULL,t.lot_id,t.sets,t.id
 FROM qa_tests t LEFT JOIN qa_material_lots l ON l.id=t.lot_id LEFT JOIN inv_grn_lines g ON g.id=l.grn_line_id
  LEFT JOIN mdm_items i ON i.id=t.item_id LEFT JOIN qa_pour_cards c ON c.id=t.pour_card_id
 WHERE t.company_id=?1 AND t.project_id IN (SELECT value FROM json_each(?3)) AND t.state<>'CANCELLED' AND t.deleted_at IS NULL
),seen AS (
 SELECT kind,min(id) id,project_id,paper,due_on,max(last_on) last_on,min(passed) passed,sum(passed=0) weak,laboratory_id,max(lab_reference) lab_reference,
  CAST(round(avg(mean_milli)) AS INTEGER) mean_milli,max(tested_on) tested_on,count(laboratory_id)>count(report_file_id) no_file,max(ncr_id) ncr_id,stage,
  missed AND optional=0 missed,optional,closing,material,title,age_days,grade,place,doc,card_id,planned,card_state,lot_id,sum(sets) sets
 FROM raw GROUP BY kind,project_id,source,grade,age_days,due_on,stage,paper,missed,optional,closing,laboratory_id
),x AS (
 SELECT *,CASE WHEN stage IN ('APPROVED','MISSED') THEN 'DONE' WHEN optional THEN 'OPTIONAL' WHEN paper='SENT' AND closing THEN 'WAITING' WHEN missed THEN 'MISSED'
   WHEN due_on=?2 THEN 'TODAY' WHEN paper='SENT' THEN 'WAITING' WHEN due_on<=(SELECT value FROM json_each(?4) WHERE key=project_id) THEN 'OVERDUE'
   WHEN due_on<?2 THEN 'TODAY' WHEN due_on<=date(?2,'+7 days') THEN 'WEEK' ELSE 'LATER' END bucket FROM seen)`;
const order = `CASE bucket ${Object.keys(testGroups)
  .map((k, i) => `WHEN '${k}' THEN ${i}`)
  .join(" ")} END,CASE WHEN bucket='DONE' THEN due_on END DESC,due_on,project_id,doc,title,id`;
// The day from which a test counts as overdue, for each project.
const overdueDays = (s, projects, day) =>
  Object.fromEntries(
    projects.map((p) => [
      p.code,
      offset(day, -Math.max(1, optionOf(s, p.code, "qa.test_overdue_days"))),
    ]),
  );
// The driver binds by position only, so a parameter that stands twice is given twice.
const numbered = (sql, values) => {
  const list = [];
  return [
    sql.replace(/\?(\d+)/g, (_, n) => {
      list.push(values[n - 1]);
      return "?";
    }),
    ...list,
  ];
};
function book(deps, actor, projects) {
  const s = store(deps, actor),
    day = today(deps),
    base = [
      s.c,
      day,
      JSON.stringify(projects.map((p) => p.code)),
      JSON.stringify(overdueDays(s, projects, day)),
    ];
  return {
    s,
    day,
    all: (rest, ...args) => s.all(...numbered(rowsSql + rest, [...base, ...args])),
    one: (rest, ...args) => s.one(...numbered(rowsSql + rest, [...base, ...args])),
  };
}
const holders = (deps, actor, s) => {
  const memo = new Map();
  return (r) => {
    if (r.paper === "SENT") {
      const g = { deps, actor, s, projectId: r.project_id };
      return waitingWith(g, routeKind(r) === "cube" ? kinds.cube.type : kinds.material.type, r.id);
    }
    if (["APPROVED", "MISSED"].includes(r.stage)) return [];
    if (r.stage === "SENT")
      return [s.one("SELECT name FROM mdm_catalog WHERE company_id=? AND id=?", s.c, r.laboratory_id)?.name].filter(Boolean);
    const role = r.missed ? "QCE" : "LABTECH",
      key = role + r.project_id;
    if (!memo.has(key))
      memo.set(key, (s.role(role, r.project_id) ?? s.role("QCE", r.project_id))?.name ?? null);
    return [memo.get(key)].filter(Boolean);
  };
};
// Cube sets that were not cast stand among the cubes, but their row is a test.
const routeKind = (r) => (r.kind === "cube" && r.title === null ? "cube" : "material");
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const shape = (r, day, held) => ({
  id: routeKind(r) + "_" + r.id,
  kind: r.kind,
  projectId: r.project_id,
  title: r.title,
  ageDays: r.age_days,
  grade: r.grade,
  place: r.place,
  doc: r.doc,
  lotId: r.lot_id,
  material: r.material,
  // While the pour goes on its sets are still being cast.
  stage: r.card_state === "POURING" && r.stage === "PLANNED" ? "SAMPLED" : r.stage,
  group: r.bucket,
  missed: !!r.missed,
  closing: !!r.closing,
  optional: !!r.optional,
  dueOn: r.optional ? null : r.due_on,
  lateDays: r.optional || r.due_on >= day || ["DONE", "WAITING"].includes(r.bucket) ? 0 : days(r.due_on, day),
  sets: r.sets,
  setsPlanned: r.planned,
  weakSets: r.weak ?? 0,
  meanMilli: r.mean_milli,
  passed: r.passed === null ? null : !!r.passed,
  labReference: r.lab_reference,
  noFile: !!r.no_file && !!r.tested_on,
  with: held(r),
});
export function getTracker(deps, { actor, query: q }) {
  const projects = qaProjects(deps, actor, q?.projectId, testView, testFlag),
    b = book(deps, actor, projects),
    kind = q.kind ? oneOf(String(q.kind), testKinds, "Choose the test") : "",
    state = q.state ? String(q.state) : "",
    due = q.due ? oneOf(String(q.due), testGroups, "Choose the time") : "",
    material = q.material ? String(q.material) : "",
    text = String(q.q ?? "").trim().toLowerCase(),
    start = Number(q.offset ?? 0);
  check(!state || Object.hasOwn(testStages, state) || state === "MISSED", 422, "Choose a state");
  check(text.length <= 80 && material.length <= 40, 422, "The text is too long");
  check(Number.isSafeInteger(start) && start >= 0, 422, "Check the page");
  // Approved tests are history: they show when they are asked for.
  const where = ` FROM x WHERE (?5='' OR kind=?5) AND (CASE ?6 WHEN '' THEN bucket<>'DONE' OR ?7='DONE' WHEN 'MISSED' THEN missed OR stage='MISSED' ELSE stage=?6 AND NOT missed END)
     AND (?7='' OR bucket=?7) AND (?8='' OR material=?8) AND (?9='' OR instr(lower(coalesce(title,'')||' '||coalesce(place,'')||' '||coalesce(doc,'')||' '||coalesce(grade,'')||' '||coalesce(lab_reference,'')),?9)>0)`,
    args = [kind, state, due, material, text],
    counts = b.one(
      ` SELECT coalesce(sum(due_on=?2 AND stage<>'APPROVED' AND optional=0),0) today,coalesce(sum(bucket='OVERDUE'),0) overdue,
         coalesce(sum((missed OR stage='MISSED') AND substr(last_on,1,7)=substr(?2,1,7)),0) missed,coalesce(sum(paper='SENT'),0) waiting FROM x`,
    ),
    held = holders(deps, actor, b.s);
  return {
    projects,
    day: b.day,
    counts: { ...counts },
    total: b.one(" SELECT count(*) n" + where, ...args).n,
    offset: start,
    limit,
    rows: b
      .all(" SELECT *" + where + ` ORDER BY ${order} LIMIT ?10 OFFSET ?11`, ...args, limit, start)
      .map((r) => shape(r, b.day, held)),
    materials: b.all(" SELECT DISTINCT material FROM x ORDER BY 1").map((r) => r.material),
    canEnter: projects.some((p) => may({ actor, projectId: p.code }, testEnter)),
    // Cubes with QR labels are found with the camera.
    canScan: projects.some((p) => may({ actor, projectId: p.code }, testEnter) && labelsOn({ deps, s: b.s, projectId: p.code })),
  };
}
// ---------- what needs a person ----------
// For My day, My work and the portal of Quality (ERP-106), each time worked out
// anew: the laboratory and the Quality Engineer see what is due, what has no result
// and no report; the Quality Manager what is overdue, missed or failed; the Project
// Manager what is overdue three days longer.
export function testAlerts(g, roles) {
  const project = { code: g.projectId },
    b = book(g.deps, g.actor, [project]),
    works = roles.some((r) => ["QCE", "LABTECH"].includes(r)),
    decides = roles.includes("QCMGR"),
    leads = roles.includes("PM"),
    later = offset(overdueDays(b.s, [project], b.day)[g.projectId], -managerAfter),
    held = holders(g.deps, g.actor, b.s);
  if (!works && !decides && !leads) return [];
  return b
    .all(
      ` SELECT * FROM x WHERE bucket NOT IN ('DONE','OPTIONAL') AND (due_on<=date(?2,'+1 day') OR passed=0) ORDER BY due_on,doc,title,id LIMIT 200`,
    )
    .flatMap((r) => {
      const open = ["PLANNED", "SAMPLED", "SENT"].includes(r.stage) && r.paper === "NONE",
        kind =
          r.missed && r.paper === "NONE"
            ? "MISSED"
            : r.passed === 0
              ? "FAILED"
              : r.tested_on && r.no_file && b.day > r.tested_on
                ? "NO_REPORT"
                : !open
                  ? null
                  : r.bucket === "OVERDUE"
                    ? "OVERDUE"
                    : r.due_on < b.day
                      ? "NO_RESULT"
                      : r.due_on === b.day
                        ? "DUE_TODAY"
                        : "DUE_TOMORROW",
        wanted =
          kind &&
          (works ||
            (decides && ["MISSED", "FAILED", "OVERDUE"].includes(kind)) ||
            (leads && (["MISSED"].includes(kind) || (kind === "OVERDUE" && r.due_on <= later))));
      return wanted ? [{ alert: kind, ...shape(r, b.day, held) }] : [];
    });
}
// What is to be tested on the coming days, the next seven or those of one day.
export function testsDue(g, { from, to }) {
  const b = book(g.deps, g.actor, [{ code: g.projectId }]),
    held = holders(g.deps, g.actor, b.s);
  return b
    .all(
      " SELECT * FROM x WHERE bucket NOT IN ('DONE','OPTIONAL','WAITING') AND stage IN ('PLANNED','SAMPLED') AND due_on BETWEEN ?5 AND ?6 ORDER BY due_on,doc,title,id LIMIT 100",
      from,
      to,
    )
    .map((r) => shape(r, b.day, held));
}
// ---------- one test ----------
const person = (g, id) => (id ? nameOf(g.s, id) : null);
const canAct = (g, type, id) =>
  workflow(g.deps).protocol(g.actor, { docType: type, docId: id })?.canAct ?? [];
const stateOfLot = (g, id) => {
  const lot = g.s.find("qa_material_lots", id);
  return lotWord(lot, lineOf(g, lot).quality_state);
};
// lotState is given when the whole lot is shown.
export function testRow(g, t, lotState = null) {
  const kind = t.sample_id ? "cube" : "material",
    stage = stageOf(t),
    missed = isMissed(t, g.day),
    enters = may(g, testEnter),
    lot = t.lot_id ? (lotState ?? stateOfLot(g, t.lot_id)) : null,
    optional = t.lot_id ? isOptional(t, lot) : false,
    free = enters && t.paper === "NONE" && !missed && lot !== "REJECTED",
    late = missed || (stage === "SENT" && g.day > (t.last_on ?? t.due_on)),
    acts = t.paper === "SENT" ? canAct(g, kinds[kind].type, t.id) : [];
  // The package for an outside laboratory that holds this test (ERP-109).
  const sample =
    g.s.one(
      `SELECT x.id,x.reference FROM qa_external_tests e JOIN qa_external_samples x ON x.id=e.external_id WHERE e.company_id=? AND ${kind === "cube" ? "e.cube_test_id" : "e.test_id"}=? AND e.deleted_at IS NULL AND x.deleted_at IS NULL`,
      g.s.c,
      t.id,
    ) ?? null;
  return {
    id: kind + "_" + t.id,
    sample: sample && { ...sample },
    recordId: t.id,
    version: t.version,
    reference: numberOf(g, kind, t),
    kind: t.kind ?? "CUBE",
    title: t.title ?? null,
    standard: t.standard ?? null,
    lab: t.place === "LAB",
    stage,
    missed,
    closing: t.missed_reason !== null,
    optional,
    later: !!t.later,
    dueOn: optional ? null : t.due_on,
    lastOn: t.last_on,
    lateDays: !optional && ["PLANNED", "SAMPLED", "SENT"].includes(stage) && t.due_on < g.day ? days(t.due_on, g.day) : 0,
    limits: t.limits_json ? JSON.parse(t.limits_json) : [],
    values: t.values_json ? JSON.parse(t.values_json) : {},
    sampledOn: t.sampled_on ?? null,
    sampledBy: person(g, t.sampled_by),
    sentOn: t.sent_on,
    laboratory: t.laboratory_id
      ? g.s.one("SELECT name FROM mdm_catalog WHERE company_id=? AND id=?", g.s.c, t.laboratory_id)?.name
      : null,
    labReference: t.lab_reference,
    testedOn: t.tested_on,
    testedBy: person(g, t.tested_by),
    machine: t.equipment_id ? g.s.find("qa_lab_equipment", t.equipment_id)?.reference : null,
    passed: t.passed === null ? null : !!t.passed,
    remark: t.remark,
    sentBack: t.sent_back,
    checkedBy: person(g, t.checked_by),
    checkedAt: t.checked_at,
    approvedBy: person(g, t.approved_by),
    approvedAt: t.approved_at,
    missedReason: t.missed_reason,
    ncrNo: t.ncr_id ? g.s.find("qa_ncrs", t.ncr_id)?.reference : null,
    hasReport: !!t.report_file_id,
    with:
      t.paper === "SENT" ? waitingWith(g, kinds[kind].type, t.id) : [],
    canSample: free && kind === "material" && stage === "PLANNED",
    canSend: free && !sample && stage === (kind === "cube" ? "PLANNED" : "SAMPLED"),
    canEnter:
      free &&
      (kind === "cube"
        ? ["PLANNED", "SENT"].includes(stage) && t.due_on <= g.day
        : stage === "SENT" || (stage === "SAMPLED" && t.place === "SITE")),
    mustScan: kind === "cube" && scanNeeded(g, t),
    canReport: enters && !!t.laboratory_id && ["SENT", "TESTED", "CHECKED"].includes(stage),
    canApprove: acts.includes("approve"),
    canReturn: acts.includes("return"),
    canMissed: enters && late && t.paper === "NONE",
  };
}
const withFiles = (g, kind, t) => ({
  ...testRow(g, t),
  ...filesOf(g, kinds[kind].table, t.id, t.report_file_id, "report"),
  photos: t.sample_photo_ids_json ? photosShown(g, JSON.parse(t.sample_photo_ids_json)) : [],
});
// The element that a cube set or a sample belongs to: what had to be cleared before
// the pour, and the tests that come after it. These never hold the pour.
function elementOf(g, cardId) {
  const card = cardId && may(g, cardView) ? g.s.find("qa_pour_cards", cardId) : null;
  if (!card) return null;
  return {
    reference: card.reference,
    title: card.title,
    element: card.element,
    location: card.location,
    wbsCode: card.wbs_code,
    grade: card.grade,
    setsPlanned: card.cube_sets_planned,
    before: pointsOf(g, card.id).map((p) => ({
      id: p.id,
      title: p.title,
      purpose: p.purpose,
      request: p.request_no,
      word: ["DONE", "WAIVED"].includes(p.state)
        ? "Cleared"
        : p.request_state
          ? requestStates[p.request_state]
          : "Not asked",
    })),
    after: g.s
      .all(
        `SELECT t.age_days,t.due_on,count(*) sets,sum(t.state='APPROVED') done,sum(t.passed=0) weak FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id
         WHERE t.company_id=? AND s.pour_card_id=? AND t.deleted_at IS NULL GROUP BY 1,2 ORDER BY 1,2`,
        g.s.c,
        card.id,
      )
      .map((r) => ({ ageDays: r.age_days, dueOn: r.due_on, sets: r.sets, done: r.done, weak: r.weak ?? 0 })),
  };
}
const choices = (g) => ({
  machines: equipmentIn(g),
  laboratories: laboratoriesOf(g),
});
function testPage(g, kind, row) {
  const base = {
    projectId: g.projectId,
    today: g.day,
    kind,
    ...(may(g, testEnter) && choices(g)),
  };
  if (kind === "material") {
    const lot = row.lot_id ? g.s.find("qa_material_lots", row.lot_id) : null;
    return {
      ...base,
      title: row.title,
      place: row.item_id ? g.s.find("mdm_items", row.item_id).name : null,
      lot: lot && {
        id: lot.id,
        reference: lot.reference,
        supplier: lot.supplier,
        receivedOn: lot.received_on,
      },
      sets: row.sets,
      element: elementOf(g, row.pour_card_id),
      tests: [withFiles(g, kind, row)],
    };
  }
  const sample = g.s.find("qa_cube_samples", row.sample_id),
    rule = cubeRule(g),
    fck = gradeStrength(sample.grade),
    // The other sets of the pour with the same age.
    sets = g.s.all(
      `SELECT t.*,s.reference sample_no,s.cast_at,s.wbs_code FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id
       WHERE t.company_id=? AND t.project_id=? AND coalesce(s.pour_card_id,s.location)=? AND s.grade=? AND t.age_days=? AND t.due_on=? AND t.deleted_at IS NULL ORDER BY s.cast_at,s.reference`,
      g.s.c,
      g.projectId,
      sample.pour_card_id ?? sample.location,
      sample.grade,
      row.age_days,
      row.due_on,
    );
  return {
    ...base,
    title: null,
    ageDays: row.age_days,
    grade: sample.grade,
    place: sample.location,
    wbsCode: sample.wbs_code,
    fckMilli: fck,
    limitMilli: fck === null ? null : fck - rule.dropMilli,
    ruleConfirmed: rule.confirmed,
    element: elementOf(g, sample.pour_card_id),
    tests: sets.map((t) => ({
      ...withFiles(g, kind, t),
      sampleId: t.sample_id,
      sampleNo: t.sample_no,
      castAt: t.cast_at,
      strengthsMilli: JSON.parse(t.strengths_json),
      cubes: JSON.parse(t.cubes_json),
      meanMilli: t.mean_milli,
    })),
  };
}
answerWith((g, _kind, row) => ({ ...testRow({ ...g, day: today(g.deps) }, row), id: row.id }));
export function getTest(deps, { actor, params }) {
  const kind = oneOf(params?.kind, kinds, "Choose the test"),
    { row, ...g } = qaRecord(deps, actor, kinds[kind].table, params.id, testView, testFlag);
  return testPage(g, kind, row);
}
// ---------- cubes by grade ----------
export function getCubes(deps, { actor, query: q }) {
  const projects = qaProjects(deps, actor, q?.projectId, testView, testFlag),
    s = store(deps, actor),
    grades = [];
  for (const p of projects) {
    const g = qaScope(deps, actor, p.code, testView, testFlag),
      rule = cubeRule(g),
      // The last 40 sets of each grade and age, in the order of the pours.
      results = s.all(
        `SELECT * FROM (SELECT t.id,t.age_days,t.mean_milli,t.state,t.ncr_id,s.grade,s.location,s.cast_at,s.reference,
          row_number() OVER (PARTITION BY s.grade,t.age_days ORDER BY s.cast_at DESC,s.reference DESC) n
          FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id
          WHERE t.company_id=? AND t.project_id=? AND t.age_days IN (7,28) AND t.mean_milli IS NOT NULL AND t.deleted_at IS NULL) WHERE n<=40 ORDER BY cast_at,reference`,
        s.c,
        p.code,
      );
    for (const [grade, rows] of [...Map.groupBy(results, (r) => r.grade)].sort()) {
      const fck = gradeStrength(grade),
        full = rows.filter((r) => r.age_days === 28),
        early = rows.filter((r) => r.age_days === 7);
      grades.push({
        projectId: p.code,
        grade,
        fckMilli: fck,
        marginMilli: rule.marginMilli,
        limitMilli: fck === null ? null : fck - rule.dropMilli,
        group: rule.group,
        confirmed: rule.confirmed,
        ...acceptance(fck === null ? [] : full.map((r) => r.mean_milli), fck, rule),
        early: early.length
          ? Math.round(early.reduce((n, r) => n + r.mean_milli, 0) / early.length)
          : null,
        results: full.map((r) => ({
          id: "cube_" + r.id,
          reference: r.reference,
          place: r.location,
          meanMilli: r.mean_milli,
          approved: r.state === "APPROVED",
          ncrNo: r.ncr_id ? s.find("qa_ncrs", r.ncr_id)?.reference : null,
        })),
      });
    }
  }
  return {
    projects,
    grades,
    due: getTracker(deps, { actor, query: { projectId: q?.projectId, kind: "cube" } }),
    // Cubes are cast at the pour card, or here for a pour that needs none.
    canCast: projects.some((p) => may({ actor, projectId: p.code }, sampleCreate)),
  };
}
// ---------- done against required ----------
export function getCompliance(deps, { actor, query: q }) {
  const projects = qaProjects(deps, actor, q?.projectId, testView, testFlag),
    b = book(deps, actor, projects),
    month = String(q?.month ?? b.day.slice(0, 7));
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= b.day.slice(0, 7), 422, "Check the month");
  const rows = b
    .all(
      ` SELECT project_id,material,CASE WHEN age_days IS NOT NULL THEN age_days ELSE coalesce(title,'') END test,age_days,sum(sets) asked,
         sum(CASE WHEN stage='APPROVED' THEN sets ELSE 0 END) done,sum(CASE WHEN missed OR stage='MISSED' THEN sets ELSE 0 END) missed,sum(coalesce(weak,0)) failed
        FROM x WHERE optional=0 AND substr(due_on,1,7)=?5 AND due_on<=?2 GROUP BY 1,2,3 ORDER BY 1,2,3`,
      month,
    )
    .map((r) => ({
      projectId: r.project_id,
      material: r.material,
      test: r.age_days ? null : r.test,
      ageDays: r.age_days,
      asked: r.asked,
      done: r.done,
      missed: r.missed,
      failed: r.failed,
      doneBp: Math.round((r.done * 10000) / r.asked),
    }));
  return { projects, month, rows };
}
// ---------- the laboratory ----------
function getLaboratory(deps, r) {
  const out = listEquipment(deps, r),
    s = store(deps, r.actor);
  return {
    ...out,
    // Orders and money only for those who see the cost of quality.
    costs: out.projects
      .filter((p) => may({ actor: r.actor, projectId: p.code }, costView))
      .map((p) => {
        const { heads } = qualityBudget(
          qaScope(deps, r.actor, p.code, costView, testFlag),
        );
        return {
          projectId: p.code,
          budget: heads.filter((h) => h.head !== "QC-CON"),
          orders: s
            .all(
              "SELECT t.*,p.name laboratory FROM qa_test_requests t LEFT JOIN mdm_catalog p ON p.id=t.laboratory_id WHERE t.company_id=? AND t.project_id=? AND t.deleted_at IS NULL ORDER BY t.due_on DESC,t.reference DESC LIMIT 20",
              s.c,
              p.code,
            )
            .map((t) => ({
              id: t.id,
              reference: t.reference,
              title: t.title,
              laboratory: t.laboratory,
              dueOn: t.due_on,
              state: t.state,
              amountPaise: t.amount_paise,
            })),
        };
      }),
    canOrder: out.projects.some((p) => may({ actor: r.actor, projectId: p.code }, testCreate)),
  };
}
export const routes = [
  ["get", "/qa/test-tracker", testView, getTracker],
  ["get", "/qa/test-compliance", testView, getCompliance],
  ["get", "/qa/concrete-acceptance", testView, getCubes],
  ["get", "/qa/lab-equipment", testView, getLaboratory],
  ["get", "/qa/tests/:kind/:id", testView, getTest],
  ...lotRoutes(testRow, choices),
];
