// The stages of a test: a sample is taken, sent to the laboratory, tested, checked
// by the Quality Engineer and approved by the Quality Manager. A cube test and a
// test of a material go the same way; the steps are taken online and in their
// order. A test whose time passed is never typed in afterwards: it is closed as
// missed, with a reason and the approval of the Quality Manager.
import {
  cubeTestType,
  failureTypes,
  judge,
  materialTestType,
  openStages,
  testsPath,
} from "../../../shared/qaTests.js";
import {
  gradeStrength,
  testEnter,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { dayOf, listOf, partnerOf, textOf } from "../engg/service.js";
import { photosOf, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant, today } from "../updates/store.js";
import { keepScans, scanned, scanNeeded } from "./cubeLabels.js";
import { equipmentOf } from "./labEquipment.js";
import { stopLot } from "./lots.js";
import { testFields } from "./ncrFields.js";
import { raiseNcr } from "./ncrWork.js";
import { optionOf } from "./options.js";
import { act, qaPaper, sendForApproval } from "./papers.js";
import { linkPhotos, oneOf, onlineOnly, qaRecord, qaScope } from "./service.js";
import { fileOf, linkFile } from "./testFiles.js";
import { cubeRule } from "./testPlans.js";
import { followed } from "./testFollowers.js";
import { witnessStop } from "./witness.js";
export const kinds = {
  cube: { table: "qa_cube_tests", type: cubeTestType },
  material: { table: "qa_tests", type: materialTestType },
};
// ---------- the stage ----------
// A cube test keeps its own row from the day of the pour. It is Planned until its
// cubes leave for a laboratory or are tested.
export const stageOf = (row) =>
  row.state === "PLANNED" && row.sent_on ? "SENT" : row.state;
// Its sample was never taken, or its time went by. A sample at a laboratory is
// overdue and not missed: its report may still come. A result that was sent back
// is corrected and stays in time.
export const isMissed = (row, day) =>
  row.kind === "NOT_CAST"
    ? openStages.includes(row.state)
    : ["PLANNED", "SAMPLED"].includes(stageOf(row)) &&
      day > (row.last_on ?? row.due_on) &&
      !row.sent_back;
const kindOf = (r) =>
  kinds[oneOf(r.params?.kind, kinds, "Choose the test")];
// answer: what the page shows after a step, given by the tracker.
let answer = (g, _kind, row) => ({ id: row.id, version: row.version });
export const answerWith = (fn) => (answer = fn);
const open = (deps, r, right) => {
  const k = kindOf(r),
    { row, ...g } = qaRecord(deps, r.actor, k.table, r.params.id, right, testFlag);
  return { g, row, ...k, kind: r.params.kind };
};
const page = (x) => answer(x.g, x.kind, x.g.s.find(x.table, x.row.id));
const start = (deps, r, right) => {
  const x = open(deps, r, right);
  onlineOnly(r.body);
  sameVersion(x.row, r.body ?? {}, () => page(x));
  return x;
};
const inTime = (x) => {
  check(x.row.paper === "NONE", 409, "This test waits for its approval");
  check(
    !isMissed(x.row, today(x.g.deps)),
    409,
    "The time of this test has passed. Close it as missed with a reason",
  );
};
const lotOpen = (x) =>
  check(
    !x.row.lot_id || x.g.s.find("qa_material_lots", x.row.lot_id).state !== "REJECTED",
    409,
    "This lot is rejected",
  );
export const numberOf = (g, kind, row) =>
  kind === "cube"
    ? g.s.find("qa_cube_samples", row.sample_id).reference + "/" + row.age_days
    : row.reference;
const submit = (x, key) =>
  sendForApproval(
    x.g,
    { type: x.type, id: x.row.id, number: numberOf(x.g, x.kind, x.row) },
    key,
  );
// ---------- sample and laboratory ----------
export function takeSample(deps, r) {
  const x = start(deps, r, testEnter),
    { g, row } = x,
    b = r.body ?? {};
  check(x.kind === "material", 409, "Cubes are cast at the pour card");
  inTime(x);
  lotOpen(x);
  check(row.state === "PLANNED", 409, "The sample is taken already");
  const lot = row.lot_id && g.s.find("qa_material_lots", row.lot_id),
    day = dayOf(b.sampledOn, "Check the date of the sample", { needed: true, latest: g.day }),
    photos = photosOf(g, b.photoIds);
  check(!lot || day >= lot.received_on, 422, "Check the date of the sample");
  check(photos.length, 422, "Add a photo of the sample");
  return atomic(deps.db, () => {
    g.s.save(
      x.table,
      {
        state: "SAMPLED",
        sampled_on: day,
        sampled_by: r.actor.userId,
        sample_photo_ids_json: JSON.stringify(photos),
      },
      row,
    );
    linkPhotos(g, x.table, row.id, photos);
    return page(x);
  });
}
export function sendSample(deps, r) {
  const x = start(deps, r, testEnter),
    { g, row } = x,
    b = r.body ?? {};
  inTime(x);
  lotOpen(x);
  check(
    stageOf(row) === (x.kind === "cube" ? "PLANNED" : "SAMPLED"),
    409,
    x.kind === "cube" ? "These cubes are sent already" : "Take the sample first",
  );
  const laboratory = partnerOf(g, b.laboratoryId, "Choose the laboratory");
  check(laboratory, 422, "Choose the laboratory");
  const day = dayOf(b.sentOn, "Check the date", { needed: true, latest: g.day });
  check(!row.sampled_on || day >= row.sampled_on, 422, "Check the date");
  return atomic(deps.db, () => {
    g.s.save(
      x.table,
      {
        ...(x.kind === "material" && { state: "SENT" }),
        sent_on: day,
        sent_by: r.actor.userId,
        laboratory_id: laboratory.id,
        lab_reference: textOf(b.labReference, "The text is too long", { most: 60 }),
      },
      row,
    );
    return page(x);
  });
}
// ---------- results ----------
const failedNcr = (x, fields, key) =>
  x.row.ncr_id ??
  (optionOf(x.g.s, x.g.projectId, "qa.opt.auto_ncr_on_test_fail")
    ? raiseNcr(
        x.g,
        {
          origin_kind: "TEST",
          origin_id: x.row.id,
          kind: "MATERIAL",
          severity: "MAJOR",
          ...fields,
        },
        key + "-ncr",
      ).id
    : null);
const dayTested = (x, b, least) => {
  const day = dayOf(b.testedOn, "Check the date of the test", {
    needed: true,
    latest: today(x.g.deps),
  });
  check(!least || day >= least, 422, "Check the date of the test");
  check(
    day <= (x.row.last_on ?? day),
    409,
    "The time of this test has passed. Close it as missed with a reason",
  );
  return day;
};
// own: false when the report belongs to the sample that carried several tests (ERP-109).
export function materialResult(deps, r, key, { own = true } = {}) {
  const x = start(deps, { ...r, params: { ...r.params, kind: "material" } }, testEnter),
    { g, row } = x,
    b = r.body;
  inTime(x);
  lotOpen(x);
  check(
    row.state === (row.place === "LAB" ? "SENT" : "SAMPLED") || row.state === "SENT",
    409,
    row.state === "SAMPLED"
      ? "Send the sample to the laboratory first"
      : row.state === "PLANNED"
        ? "Take the sample first"
        : "This result is entered already",
  );
  const limits = JSON.parse(row.limits_json),
    tested = dayTested(x, b, row.sampled_on),
    values = {};
  for (const l of limits) {
    const v = b.values?.[l.key];
    check(Number.isSafeInteger(v) && Math.abs(v) <= 1e9, 422, "Enter every value of the test");
    values[l.key] = v;
  }
  // Where the plan has a limit the figures decide. Without one the person says it.
  const passed = judge(limits, values) ?? b.passed;
  check(typeof passed === "boolean", 422, "Say whether the test passed");
  const equipmentId =
      row.state === "SENT" ? null : equipmentOf(g, b.equipmentId, tested, null),
    report = b.reportFileId ? fileOf(g, b.reportFileId) : row.report_file_id;
  return atomic(deps.db, () => {
    g.s.save(
      x.table,
      {
        state: "TESTED",
        paper: "SENT",
        tested_on: tested,
        tested_by: r.actor.userId,
        equipment_id: equipmentId,
        values_json: JSON.stringify(values),
        passed: Number(passed),
        report_file_id: report,
        remark: textOf(b.remark, "The text is too long", { most: 500 }),
        // A lot has its own choice between an NCR and a return.
        ...(!passed &&
          !row.lot_id && {
            ncr_id: failedNcr(
              x,
              {
                defect: `${row.reference} · ${row.title}: ${limits.map((l) => `${l.label} ${(values[l.key] / 1000).toFixed(2)} ${l.unit}`).join(", ") || "failed"}`,
                ...testFields.qa_tests(g, row),
              },
              key,
            ),
          }),
      },
      row,
    );
    if (b.reportFileId && own) linkFile(g, x.table, row.id, report, "REPORT");
    if (!passed && row.lot_id) stopLot(g, row.lot_id, row.reference + " · " + row.title);
    submit(x, key + "-send");
    if (own) followed(g, x.table, row.id);
    return page(x);
  });
}
// The three cubes of a set, as IS 516 reports them: size, weight, load and failure.
// The strength is the load on the face, the density the weight of the volume.
const cubeOf = (c, n) => {
  const size = (v) => {
      const mm = wholeOf(v, "Check the size of the cubes", { needed: true, most: 300 });
      check(mm >= 50, 422, "Check the size of the cubes");
      return mm;
    },
    [lengthMm, widthMm, heightMm] = [c?.lengthMm, c?.widthMm, c?.heightMm].map(size),
    weightG = wholeOf(c.weightG, "Check the weight of the cubes", { needed: true, most: 80000 }),
    loadN = wholeOf(c.loadN, "Check the load of the cubes", { needed: true, most: 5000000 });
  check(weightG > 0, 422, "Check the weight of the cubes");
  check(loadN > 0, 422, "Check the load of the cubes");
  return {
    no: n + 1,
    lengthMm,
    widthMm,
    heightMm,
    weightG,
    densityKg: Math.round((weightG * 1000000) / (lengthMm * widthMm * heightMm)),
    loadN,
    strengthMilli: Math.round((loadN * 1000) / (lengthMm * widthMm)),
    failure: oneOf(c.failure, failureTypes, "Choose the type of failure"),
  };
};
// Only the strengths, as an outside laboratory may give them, or cube by cube.
export function cubeResult(deps, r, key, { own = true } = {}) {
  const x = open(deps, { ...r, params: { ...r.params, kind: "cube" } }, testEnter),
    { g, row } = x,
    b = r.body;
  onlineOnly(b);
  const detail = b?.cubes === undefined ? null : listOf(b.cubes, "Enter the strength of the 3 cubes", 3),
    cubes = detail?.map(cubeOf) ?? [],
    values = detail ? cubes.map((c) => c.strengthMilli) : b?.strengthsMilli;
  check(
    Array.isArray(values) &&
      values.length === 3 &&
      values.every((v) => Number.isSafeInteger(v) && v > 0 && v <= 200000),
    422,
    "Enter the strength of the 3 cubes",
  );
  sameVersion(row, b, () => page(x));
  check(row.state === "PLANNED", 409, "This result is entered already");
  inTime(x);
  const tested = dayTested(x, b),
    sample = g.s.find("qa_cube_samples", row.sample_id);
  check(tested >= row.due_on, 422, "The cubes are not old enough on this day");
  const equipmentId = row.sent_on ? null : equipmentOf(g, b.equipmentId, tested, "COMPRESSION"),
    report = b.reportFileId ? fileOf(g, b.reportFileId) : row.report_file_id,
    mean = Math.round(values.reduce((a, v) => a + v, 0) / 3),
    fck = gradeStrength(sample.grade),
    limit = fck === null ? null : fck - cubeRule(g).dropMilli,
    // The earlier ages only show the way; the set is judged at 28 days.
    passed = row.age_days === 28 && limit !== null ? mean >= limit : null,
    scans = scanNeeded(g, row) ? scanned(g, row, b.labels) : [];
  return atomic(deps.db, () => {
    g.s.save(
      x.table,
      {
        strengths_json: JSON.stringify(values),
        cubes_json: JSON.stringify(cubes),
        mean_milli: mean,
        passed: passed === null ? null : Number(passed),
        tested_on: tested,
        tested_by: r.actor.userId,
        equipment_id: equipmentId,
        report_file_id: report,
        remark: textOf(b.remark, "The text is too long", { most: 500 }),
        state: "TESTED",
        paper: "SENT",
        ncr_id:
          passed === false
            ? failedNcr(
                x,
                {
                  defect: `28-day cube set ${sample.reference}: ${(mean / 1000).toFixed(2)} MPa, limit ${(limit / 1000).toFixed(2)} MPa`,
                  ...testFields.qa_cube_tests(g, row),
                },
                key,
              )
            : row.ncr_id,
      },
      row,
    );
    if (b.reportFileId && own) linkFile(g, x.table, row.id, report, "REPORT");
    keepScans(g, scans);
    submit(x, key + "-send");
    if (own) followed(g, x.table, row.id);
    return page(x);
  });
}
// The set is named by its sample and the age.
function sampleResult(deps, r, key) {
  const { row: sample, ...g } = qaRecord(deps, r.actor, "qa_cube_samples", r.params?.sampleId, testEnter, testFlag),
    test = g.s.one(
      "SELECT id FROM qa_cube_tests WHERE company_id=? AND sample_id=? AND age_days=? AND deleted_at IS NULL",
      g.s.c,
      sample.id,
      wholeOf(r.body?.ageDays, "Choose the age of the cubes", { needed: true }),
    );
  check(test, 422, "Choose the age of the cubes");
  return cubeResult(deps, { ...r, params: { id: test.id } }, key);
}
// The report of the laboratory, also after the result was typed. The one before it
// stays readable.
export function addReport(deps, r, _key, { own = true } = {}) {
  const x = start(deps, r, testEnter),
    { g, row } = x;
  check(
    row.laboratory_id && ["SENT", "TESTED", "CHECKED"].includes(stageOf(row)),
    409,
    "This test has no report of a laboratory",
  );
  const id = fileOf(g, r.body?.fileId);
  return atomic(deps.db, () => {
    g.s.save(x.table, { report_file_id: id }, row);
    if (own) {
      linkFile(g, x.table, row.id, id, "REPORT");
      followed(g, x.table, row.id);
    }
    return page(x);
  });
}
// ---------- the decisions ----------
export function decideTest(deps, r, key) {
  const x = start(deps, r, testView),
    b = r.body ?? {};
  check(["approve", "return"].includes(b.action), 422, "Choose Approve or Return");
  return atomic(deps.db, () => {
    act(x.g, x.type, x.row.id, { action: b.action, comment: b.comment }, key);
    return page(x);
  });
}
// The sets of one pour are decided together, each with its own paper.
export function decideTests(deps, r, key) {
  const items = listOf(r.body?.items, "Choose the tests", 50);
  check(items.length, 422, "Choose the tests");
  return atomic(deps.db, () => ({
    decided: items.map((i, n) =>
      decideTest(
        deps,
        {
          actor: r.actor,
          params: { kind: i?.kind, id: i?.id },
          body: { ...r.body, items: undefined, version: i?.version },
        },
        key + "-" + n,
      ),
    ).length,
  }));
}
export function closeMissed(deps, r, key) {
  const x = start(deps, r, testEnter),
    { g, row } = x,
    reason = textOf(r.body?.reason, "Give the reason in 10 letters or more", { needed: true, most: 500 });
  check(reason.length >= 10, 422, "Give the reason in 10 letters or more");
  check(row.paper === "NONE", 409, "This test waits for its approval");
  check(
    isMissed(row, g.day) || (stageOf(row) === "SENT" && g.day > (row.last_on ?? row.due_on)),
    409,
    "This test is not missed",
  );
  return atomic(deps.db, () => {
    g.s.save(x.table, { missed_reason: reason, paper: "SENT" }, row);
    submit(x, key + "-send");
    return page(x);
  });
}
// ---------- the approval engine ----------
const resolver = (deps, kind) => {
  const { table, type } = kinds[kind],
    scope = (d, actor, projectId) => qaScope(d, actor, projectId, testView, testFlag);
  return qaPaper(deps, {
    type,
    table,
    stateKey: "paper",
    scope,
    right: testView,
    flag: testFlag,
    waiting: "SENT",
    link: (x) =>
      `${testsPath}?${new URLSearchParams({ id: kind + "_" + x.doc_id, project: x.project_id })}`,
    context(actor, projectId, id) {
      const g = scope(deps, actor, projectId);
      return { missed: g.s.find(table, id).missed_reason !== null };
    },
    before(g, row, { step, action, body }) {
      onlineOnly(body);
      if (action !== "approve" || row.missed_reason) return;
      check(
        !row.laboratory_id || row.report_file_id,
        422,
        "Upload the report of the laboratory first",
      );
      if (step !== "QCE") return witnessStop(g, table, row);
      g.s.save(
        table,
        { state: "CHECKED", checked_by: g.actor.userId, checked_at: instant(g.deps) },
        row,
      );
      followed(g, table, row.id);
    },
    approved(g, row) {
      g.s.save(
        table,
        {
          state: row.missed_reason ? "MISSED" : "APPROVED",
          paper: "NONE",
          approved_by: g.actor.userId,
          approved_at: instant(g.deps),
        },
        row,
      );
      followed(g, table, row.id);
    },
    // A result that comes back is entered again; its NCR stays with it.
    returned(g, row, words) {
      g.s.save(
        table,
        row.missed_reason
          ? { paper: "NONE", missed_reason: null, remark: words }
          : {
              paper: "NONE",
              sent_back: words ?? "Taken back by the maker",
              state:
                kind === "cube" || !row.sampled_on
                  ? "PLANNED"
                  : row.sent_on
                    ? "SENT"
                    : "SAMPLED",
              passed: null,
              tested_on: null,
              tested_by: null,
              equipment_id: null,
              checked_by: null,
              checked_at: null,
              ...(kind === "cube"
                ? { strengths_json: "[]", cubes_json: "[]", mean_milli: null }
                : { values_json: "{}" }),
            },
        row,
      );
      followed(g, table, row.id);
    },
    send: () => check(false, 409, "Enter the result of this test again on its page"),
  });
};
export const testResolvers = (deps) => ({
  [cubeTestType]: resolver(deps, "cube"),
  [materialTestType]: resolver(deps, "material"),
});
// Results that were entered before this step existed go on their way too.
export function sendResult(deps, { actor, params }, key) {
  const x = open(deps, { actor, params }, testEnter);
  check(x.row.state === "TESTED" && x.row.paper === "NONE", 409, "This result is on its way");
  return atomic(deps.db, () => {
    x.g.s.save(x.table, { paper: "SENT" }, x.row);
    submit(x, key);
    return page(x);
  });
}
export const routes = [
  ["post", "/qa/tests/decide", testView, decideTests],
  ["post", "/qa/tests/:kind/:id/sample", testEnter, takeSample],
  ["post", "/qa/tests/:kind/:id/send", testEnter, sendSample],
  ["post", "/qa/tests/:kind/:id/report", testEnter, addReport],
  ["post", "/qa/tests/:kind/:id/decide", testView, decideTest],
  ["post", "/qa/tests/:kind/:id/missed", testEnter, closeMissed],
  ["post", "/qa/tests/:kind/:id/resend", testEnter, sendResult],
  ["post", "/qa/test-requests/:id/results", testEnter, materialResult],
  ["post", "/qa/cubes/:sampleId/results", testEnter, sampleResult],
];
