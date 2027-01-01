// Samples that go to an outside laboratory: packed and sealed, sent, at the laboratory,
// the report, the check and the approval, each step online with its person and time. A
// sample carries tests of the tracker, or stands for itself: cores for an NCR. Tests of
// the tracker keep their own steps and papers; this sample follows them.
import { contractFlag, testEnter } from "../../../shared/qa.js";
import {
  askedOf,
  awayStages,
  externalAlerts,
  externalPath,
  externalStages,
  externalType,
  externalView,
} from "../../../shared/qaContract.js";
import { cubeMaterial, managerAfter } from "../../../shared/qaTests.js";
import { check, valid } from "../eng/validators.js";
import { dayOf, listOf, partnerName, textOf } from "../engg/service.js";
import { may, nameOf, photosOf, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { approvedLab, laboratoriesOf, rulesOf } from "./contractRules.js";
import { post } from "./events.js";
import { raiseNcr } from "./ncrWork.js";
import { optionOf } from "./options.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import { indiaDay, linkPhotos, momentOf, nextNumber, oneOf, onlineOnly, qaProjects, qaRecord, qaScope } from "./service.js";
import { fileOf, filesOf, linkFile, photosShown } from "./testFiles.js";
import { addReport, cubeResult, decideTest, kinds, materialResult, numberOf, sendSample, stageOf } from "./testSteps.js";
import { testFollowers } from "./testFollowers.js";
import { missingWitness, onPaper } from "./witness.js";
export const external = "qa_external_samples",
  links = "qa_external_tests";
const limit = 30;
// ---------- the tests of a sample ----------
// A test that ended without a result, because its lot was rejected or its time went by,
// is not waited for any more.
const testsOf = (g, id) =>
  g.s
    .all("SELECT * FROM qa_external_tests WHERE company_id=? AND external_id=? AND deleted_at IS NULL ORDER BY rowid", g.s.c, id)
    .map((l) => {
      const kind = l.cube_test_id ? "cube" : "material";
      return { kind, row: g.s.find(kinds[kind].table, l.cube_test_id ?? l.test_id) };
    })
    .filter((t) => !["CANCELLED", "MISSED"].includes(t.row.state));
// A sample of the tracker is as far as the test that is furthest behind.
function follow(g, table, testId) {
  const link = g.s.one(
      `SELECT external_id FROM qa_external_tests WHERE company_id=? AND ${table === kinds.cube.table ? "cube_test_id" : "test_id"}=? AND deleted_at IS NULL`,
      g.s.c,
      testId,
    ),
    row = link && g.s.find(external, link.external_id);
  if (!row || !["SENT", "AT_LAB", "REPORT", "CHECKED"].includes(row.stage)) return;
  const tests = testsOf(g, row.id).map((t) => t.row);
  if (!tests.length) return;
  // The results were entered on the pages of the tests: the report is there.
  if (awayStages.includes(row.stage)) {
    if (!tests.every((t) => t.tested_on)) return;
    g.s.save(
      external,
      {
        stage: "REPORT",
        report_by: g.actor.userId,
        report_at: instant(g.deps),
        report_on: tests.map((t) => t.tested_on).sort().at(-1),
        report_file_id: tests.every((t) => t.report_file_id) ? tests[0].report_file_id : null,
        passed: Number(!tests.some((t) => t.passed === 0)),
        sent_back: null,
      },
      row,
    );
    accrue(g, g.s.find(external, row.id));
    return;
  }
  const back = tests.find((t) => t.sent_back && !t.tested_on),
    fields = back
      ? { stage: "AT_LAB", sent_back: back.sent_back, passed: null, checked_by: null, checked_at: null }
      : tests.every((t) => t.state === "APPROVED")
        ? { stage: "APPROVED", approved_by: g.actor.userId, approved_at: instant(g.deps), ...checkedOf(g, row) }
        : row.stage === "REPORT" && tests.every((t) => ["CHECKED", "APPROVED"].includes(t.state))
          ? { stage: "CHECKED", ...checkedOf(g, row) }
          : // The file of the report came on the pages of the tests.
            !row.report_file_id && tests.every((t) => t.report_file_id)
            ? { report_file_id: tests[0].report_file_id }
            : null;
  if (fields) g.s.save(external, fields, row);
}
const checkedOf = (g, row) =>
  row.checked_at ? {} : { checked_by: g.actor.userId, checked_at: instant(g.deps) };
testFollowers.add(follow);
// ---------- reading ----------
const lateOf = (row, day) =>
  awayStages.includes(row.stage) && row.expected_on < day
    ? Math.round((Date.parse(day) - Date.parse(row.expected_on)) / 86400000)
    : 0;
const alertOf = (row, day) =>
  lateOf(row, day)
    ? "OVERDUE"
    : awayStages.includes(row.stage) && row.expected_on === offset(day, 1)
      ? "DUE_TOMORROW"
      : row.stage === "REPORT" && !row.report_file_id
        ? "NO_FILE"
        : row.passed === 0 && row.stage !== "APPROVED"
          ? "FAILED"
          : null;
const brief = (g, row) => ({
  id: row.id,
  version: row.version,
  projectId: row.project_id,
  reference: row.reference,
  title: row.title,
  testAsked: row.test_asked,
  material: row.material,
  pieces: row.pieces,
  pieceUnit: row.piece_unit,
  element: row.element,
  ncrNo: row.ncr_id ? g.s.find("qa_ncrs", row.ncr_id)?.reference : null,
  laboratory: partnerName(g.s, row.laboratory_id),
  sealNo: row.seal_no,
  sentAt: row.sent_at,
  expectedOn: row.expected_on,
  reportOn: row.report_on,
  stage: row.stage,
  stageWord: externalStages[row.stage],
  passed: row.passed === null ? null : !!row.passed,
  lateDays: lateOf(row, today(g.deps)),
  alert: alertOf(row, today(g.deps)),
  // A late report is with the Quality Manager, and after some days with the Project Manager.
  told: lateOf(row, today(g.deps))
    ? ["QCMGR", ...(lateOf(row, today(g.deps)) > managerAfter ? ["PM"] : [])].map((r) => g.s.role(r, row.project_id)?.name).filter(Boolean)
    : [],
});
const orderOfSample = (g, row) => (row.request_id ? g.s.find("qa_test_requests", row.request_id) : null);
function samplePage(g, row) {
  const tests = testsOf(g, row.id),
    enters = may(g, testEnter),
    asked = orderOfSample(g, row),
    own = !tests.length,
    next =
      !["REPORT", "CHECKED"].includes(row.stage)
        ? []
        : own
          ? waitingWith(g, externalType, row.id)
          : [...new Set(tests.flatMap((t) => (t.row.paper === "SENT" ? waitingWith(g, kinds[t.kind].type, t.row.id) : [])))],
    decides = next.includes(g.actor.name),
    step = (stage, by, at, more) => ({ stage, word: externalStages[stage], by: nameOf(g.s, by), at, more: more || null });
  return {
    ...brief(g, row),
    today: g.day,
    sampledOn: row.sampled_on,
    steps: [
      step("PACKED", row.packed_by, row.packed_at, row.seal_no),
      step("SENT", row.sent_by, row.sent_at, row.carrier),
      step("AT_LAB", row.at_lab_by, row.at_lab_at, row.lab_receipt),
      step("REPORT", row.report_by, row.report_at, row.report_no),
      step("CHECKED", row.checked_by, row.checked_at),
      step("APPROVED", row.approved_by, row.approved_at),
    ],
    result: row.result,
    sentBack: row.sent_back,
    with: next,
    photos: photosShown(g, JSON.parse(row.photo_ids_json)),
    ...filesOf(g, external, row.id, row.report_file_id, "report"),
    order: asked && { reference: asked.reference, amountPaise: asked.amount_paise },
    tests: tests.map(({ kind, row: t }) => ({
      id: kind + "_" + t.id,
      kind,
      recordId: t.id,
      reference: numberOf(g, kind, t),
      title: kind === "cube" ? null : t.title,
      ageDays: t.age_days ?? null,
      dueOn: t.due_on,
      limits: t.limits_json ? JSON.parse(t.limits_json) : [],
      stage: stageOf(t),
      passed: t.passed === null ? null : !!t.passed,
    })),
    witnesses: witnessesOf(g, row, tests),
    missing: [...new Set(subjectsOf(row, tests).flatMap(([kind, id]) => missingWitness(g, "SAMPLE", kind, id)))],
    canSend: enters && row.stage === "PACKED",
    canCancel: enters && row.stage === "PACKED",
    canArrive: enters && row.stage === "SENT",
    canReport: enters && awayStages.includes(row.stage),
    canFile: enters && row.stage === "REPORT" && !row.report_file_id,
    canCheck: decides && row.stage === "REPORT" && !!row.report_file_id,
    canApprove: decides && row.stage === "CHECKED",
    canReturn: decides,
  };
}
// What was sampled for this package: the cube sets, the lots, or the sample itself.
const subjectsOf = (row, tests) =>
  tests.length
    ? [
        ...new Map(
          tests.map(({ kind, row: t }) =>
            kind === "cube"
              ? [t.sample_id, ["cube_sample", t.sample_id]]
              : t.lot_id
                ? [t.lot_id, ["lot", t.lot_id]]
                : [t.id, ["test", t.id]],
          ),
        ).values(),
      ]
    : [["external", row.id]];
const witnessesOf = (g, row, tests) =>
  subjectsOf(row, tests).flatMap(([kind, id]) =>
    g.s
      .all(
        "SELECT level,person,witnessed_at,way,state FROM qa_witnesses WHERE company_id=? AND what='SAMPLE' AND subject_kind=? AND subject_id=? AND state<>'REFUSED' AND deleted_at IS NULL ORDER BY witnessed_at",
        g.s.c,
        kind,
        id,
      )
      .map((w) => ({ level: w.level, person: w.person, at: w.witnessed_at, way: w.way, state: w.state })),
  );
export function getSample(deps, { actor, params }) {
  const { row, ...g } = qaRecord(deps, actor, external, params?.id, externalView, contractFlag);
  return samplePage(g, row);
}
export function listSamples(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, externalView, contractFlag),
    s = store(deps, actor),
    day = today(deps),
    stage = q.stage ? String(q.stage) : "",
    text = String(q.q ?? "").trim().toLowerCase(),
    start = Number(q.offset ?? 0),
    lists = {
      "": "1=1",
      AWAY: "x.stage IN ('SENT','AT_LAB')",
      OVERDUE: "x.stage IN ('SENT','AT_LAB') AND x.expected_on<?2",
      REPORTS: "x.stage IN ('REPORT','CHECKED')",
      DONE: "x.stage='APPROVED'",
    };
  check(Object.hasOwn(lists, stage), 422, "Choose a state");
  check(text.length <= 80, 422, "The text is too long");
  check(Number.isSafeInteger(start) && start >= 0, 422, "Check the page");
  const codes = JSON.stringify(projects.map((p) => p.code)),
    all = (where, ...args) => {
      const list = [s.c, day, codes, ...args],
        values = [];
      const sql = where.replace(/\?(\d+)/g, (_, n) => (values.push(list[n - 1]), "?"));
      return s.all(sql, ...values);
    },
    from =
      "FROM qa_external_samples x WHERE x.company_id=?1 AND x.project_id IN (SELECT value FROM json_each(?3)) AND x.deleted_at IS NULL",
    found = ` AND ${lists[stage]} AND (?4='' OR instr(lower(x.reference||' '||x.title||' '||x.test_asked||' '||x.seal_no||' '||coalesce(x.element,'')),?4)>0)`,
    [counts] = all(
      `SELECT coalesce(sum(x.stage IN ('SENT','AT_LAB') AND x.expected_on>=?2),0) sent,coalesce(sum(x.stage IN ('SENT','AT_LAB') AND x.expected_on<?2),0) overdue,
        coalesce(sum(x.stage IN ('REPORT','CHECKED')),0) reports ${from}`,
    ),
    share = shareRows(deps, actor, projects, q.month);
  return {
    projects,
    day,
    counts: { ...counts, short: share.filter((r) => r.short).length },
    share,
    total: all("SELECT count(*) n " + from + found, text)[0].n,
    offset: start,
    limit,
    rows: all(
      `SELECT x.* ${from + found} ORDER BY x.stage='APPROVED',CASE WHEN x.stage IN ('SENT','AT_LAB') AND x.expected_on<?2 THEN 0 ELSE 1 END,coalesce(x.sent_at,x.packed_at) DESC,x.reference DESC LIMIT ?5 OFFSET ?6`,
      text,
      limit,
      start,
    ).map((row) => brief({ deps, s }, row)),
    canPack: projects.filter((p) => may({ actor, projectId: p.code }, testEnter)),
  };
}
// ---------- what may go ----------
// The tests that are free to leave: cubes that nobody sent or tested, and samples of
// material that were taken. Those that the contract wants outside come first.
function freeTests(g) {
  const { outside } = rulesOf(g);
  return [
    ...g.s
      .all(
        `SELECT 'cube' kind,t.id,s.reference||'/'||t.age_days reference,s.location||' · '||s.grade title,t.due_on,'CUBES' material,CAST(t.age_days AS TEXT) test,s.location element
         FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE t.company_id=? AND t.project_id=? AND t.state='PLANNED' AND t.sent_on IS NULL AND coalesce(t.last_on,t.due_on)>=? AND t.deleted_at IS NULL ORDER BY t.due_on,s.reference LIMIT 200`,
        g.s.c,
        g.projectId,
        g.day,
      )
      .map((t) => ({ ...t })),
    ...g.s
      .all(
        `SELECT 'material' kind,t.id,t.reference,t.title,t.due_on,t.material,t.line_key test,coalesce(l.reference,t.reference) element
         FROM qa_tests t LEFT JOIN qa_material_lots l ON l.id=t.lot_id WHERE t.company_id=? AND t.project_id=? AND t.state='SAMPLED' AND t.paper='NONE' AND t.last_on>=? AND coalesce(l.state,'')<>'REJECTED' AND t.deleted_at IS NULL ORDER BY t.due_on,t.reference LIMIT 200`,
        g.s.c,
        g.projectId,
        g.day,
      )
      .map((t) => ({ ...t })),
  ]
    .map(({ due_on, ...t }) => ({
      ...t,
      dueOn: due_on,
      asked: outside.some((x) => x.material === t.material && ["ALL", t.test].includes(x.test)),
    }))
    .sort((a, b) => b.asked - a.asked);
}
export function getChoices(deps, { actor, query: q = {} }) {
  const g = qaScope(deps, actor, q.projectId, testEnter, contractFlag),
    { labs } = rulesOf(g);
  return {
    projectId: g.projectId,
    today: g.day,
    tests: freeTests(g),
    laboratories: laboratoriesOf(g)
      .filter((l) => !labs.length || labs.some((x) => x.partnerId === l.id && (!x.validTo || x.validTo >= g.day)))
      .map((l) => ({ ...l, days: labs.find((x) => x.partnerId === l.id)?.days ?? null })),
    orders: g.s
      .all(
        "SELECT id,reference,title,laboratory_id laboratoryId,samples,amount_paise amountPaise,ncr_id ncrId FROM qa_test_requests WHERE company_id=? AND project_id=? AND state='ORDERED' AND deleted_at IS NULL ORDER BY due_on,reference LIMIT 100",
        g.s.c,
        g.projectId,
      )
      .map((o) => ({ ...o })),
    ncrs: g.s
      .all(
        "SELECT id,reference,location FROM qa_ncrs WHERE company_id=? AND project_id=? AND status NOT IN ('CLOSED','CONCESSION_APPROVED') AND deleted_at IS NULL ORDER BY reference DESC LIMIT 100",
        g.s.c,
        g.projectId,
      )
      .map((n) => ({ ...n })),
  };
}
// ---------- pack ----------
const inProject = (g, table, id, message) => {
  if (!id) return null;
  const row = valid(id) && g.s.find(table, id);
  check(row?.project_id === g.projectId, 422, message);
  return row;
};
export function packSample(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, testEnter, contractFlag);
  onlineOnly(b);
  return atomic(deps.db, () => {
    const asked = listOf(b.tests, "Choose the tests", 50),
      tests = asked.map((t) => {
        const kind = oneOf(t?.kind, kinds, "Choose the test"),
          row = inProject(g, kinds[kind].table, t.id, "Choose the test");
        check(row, 422, "Choose the test");
        check(
          row.paper === "NONE" && stageOf(row) === (kind === "cube" ? "PLANNED" : "SAMPLED"),
          409,
          kind === "cube" ? "These cubes are sent already" : "Take the sample first",
        );
        return { kind, row };
      }),
      ncr = inProject(g, "qa_ncrs", b.ncrId, "Choose an NCR of this project"),
      request = inProject(g, "qa_test_requests", b.orderId, "Choose an order of this laboratory"),
      { partner } = approvedLab(g, b.laboratoryId, g.day),
      photos = photosOf(g, b.photoIds),
      materials = new Set(tests.map(({ kind, row }) => (kind === "cube" ? cubeMaterial : row.material))),
      sampledOn = tests.length
        ? null
        : dayOf(b.sampledOn, "Check the date of the sample", { needed: true, latest: g.day });
    check(new Set(asked.map((t) => t.id)).size === asked.length, 422, "Choose the tests");
    check(materials.size <= 1, 422, "One package holds samples of one material");
    check(!request || (request.state === "ORDERED" && (!request.laboratory_id || request.laboratory_id === partner.id)), 422, "Choose an order of this laboratory");
    check(photos.length, 422, "Add a photo of the sealed sample");
    const pieces = wholeOf(b.pieces, "Check the number of pieces", { needed: true, most: 1000 });
    check(pieces > 0, 422, "Check the number of pieces");
    const id = g.s.save(external, {
      project_id: g.projectId,
      reference: nextNumber(g, "TPS", key, { byServer: true }),
      title: textOf(b.title, "Write what is sent", { needed: true }),
      material: [...materials][0] ?? "OTHER",
      test_asked: textOf(b.testAsked, "Write the test that is asked for", { needed: true }),
      pieces,
      piece_unit: textOf(b.pieceUnit, "Write what the pieces are", { needed: true, most: 40 }),
      element: textOf(b.element, "The text is too long"),
      ncr_id: ncr?.id ?? null,
      request_id: request?.id ?? null,
      laboratory_id: partner.id,
      seal_no: textOf(b.sealNo, "Enter the number of the seal", { needed: true, most: 40 }),
      sampled_on: sampledOn ?? sampledDay(g, tests),
      photo_ids_json: JSON.stringify(photos),
      packed_by: actor.userId,
      packed_at: instant(deps),
    });
    for (const { kind, row } of tests) {
      check(
        !g.s.one(`SELECT 1 FROM qa_external_tests WHERE ${kind === "cube" ? "cube_test_id" : "test_id"}=? AND deleted_at IS NULL`, row.id),
        409,
        "This test is packed already",
      );
      g.s.save(links, {
        project_id: g.projectId,
        external_id: id,
        cube_test_id: kind === "cube" ? row.id : null,
        test_id: kind === "cube" ? null : row.id,
      });
    }
    linkPhotos(g, external, id, photos);
    // Who of the client was there when it was taken, with the signed page.
    for (const w of listOf(b.witnesses, "Check the witnesses", 6))
      for (const [kind, subject] of subjectsOf({ id }, tests))
        onPaper(g, { what: "SAMPLE", kind, id: subject, ...w });
    return samplePage(g, g.s.find(external, id));
  });
}
const sampledDay = (g, tests) =>
  tests
    .map(({ kind, row }) =>
      kind === "cube" ? indiaDay(g.s.find("qa_cube_samples", row.sample_id).cast_at) : row.sampled_on,
    )
    .sort()[0];
// ---------- the steps ----------
// The moment of a step: now, or a time of this day or an earlier one that the person names.
const timeOf = (g, value, after) => {
  const at = value ? momentOf(value, "Check the date and the time") : instant(g.deps);
  check(at <= instant(g.deps) && (!after || at >= after), 422, "Check the date and the time");
  return at;
};
// One report answers every test of the package, so its file belongs to the package.
const whole = { own: false };
const steps = {
  // A package that was made by mistake is opened again; its tests are free.
  CANCEL({ g, row }) {
    check(row.stage === "PACKED", 409, "This sample is sent already");
    for (const l of g.s.all("SELECT * FROM qa_external_tests WHERE company_id=? AND external_id=? AND deleted_at IS NULL", g.s.c, row.id))
      g.s.save(links, { deleted_at: instant(g.deps) }, l);
    return { deleted_at: instant(g.deps) };
  },
  SENT(x, b) {
    const { g, row, tests } = x,
      at = timeOf(g, b.at, row.packed_at),
      day = indiaDay(at),
      { lab } = approvedLab(g, row.laboratory_id, day),
      // Cubes are tested on their day, so their report cannot come before it.
      from = [day, ...tests.map((t) => t.row).filter((t) => t.age_days).map((t) => t.due_on)].sort().at(-1),
      expected = dayOf(b.expectedOn, "Check the day of the report") ?? (lab?.days != null ? offset(from, lab.days) : null);
    check(row.stage === "PACKED", 409, "This sample is sent already");
    check(expected && expected >= from, 422, "Say when the report is expected");
    for (const { kind, row: t } of tests)
      sendSample(g.deps, {
        actor: g.actor,
        params: { kind, id: t.id },
        body: { version: t.version, laboratoryId: row.laboratory_id, sentOn: day, labReference: row.reference },
      });
    return {
      stage: "SENT",
      sent_by: g.actor.userId,
      sent_at: at,
      carrier: textOf(b.carrier, "Say who takes the sample", { needed: true, most: 120 }),
      expected_on: expected,
    };
  },
  AT_LAB(x, b) {
    const { g, row } = x;
    check(row.stage === "SENT", 409, "Only a sample that is sent can arrive");
    return {
      stage: "AT_LAB",
      at_lab_by: g.actor.userId,
      at_lab_at: timeOf(g, b.at, row.sent_at),
      lab_receipt: textOf(b.labReceipt, "The text is too long", { most: 60 }),
    };
  },
  // The report with its result. Its file may come later; nobody checks it before.
  REPORT(x, b, key) {
    const { g, row, tests } = x,
      on = dayOf(b.reportOn, "Check the date of the report", { needed: true, latest: g.day }),
      file = b.fileId ? fileOf(g, b.fileId) : null,
      fields = {
        stage: "REPORT",
        report_by: g.actor.userId,
        report_at: instant(g.deps),
        report_on: on,
        report_no: textOf(b.reportNo, "Enter the number of the report", { needed: true, most: 60 }),
        report_file_id: file,
        sent_back: null,
        ...(row.stage === "SENT" && { at_lab_by: g.actor.userId, at_lab_at: instant(g.deps) }),
      };
    check(awayStages.includes(row.stage), 409, "This sample is not at a laboratory");
    check(on >= indiaDay(row.sent_at), 422, "Check the date of the report");
    if (tests.length) {
      // A test that was sent back alone is entered again; the others keep their result.
      const waiting = tests.filter((t) => stageOf(t.row) === "SENT"),
        results = listOf(b.results, "Enter the result of every test", 50);
      let passed = true;
      for (const { kind, row: t } of waiting) {
        const r = results.find((v) => v?.id === t.id);
        check(r, 422, "Enter the result of every test");
        const body = { ...r, version: t.version, testedOn: r.testedOn ?? on, reportFileId: file ?? undefined };
        if (kind === "cube") cubeResult(g.deps, { actor: g.actor, params: { id: t.id }, body }, key + "-" + t.id, whole);
        else materialResult(g.deps, { actor: g.actor, params: { id: t.id }, body }, key + "-" + t.id, whole);
      }
      for (const t of testsOf(g, row.id)) if (t.row.passed === 0) passed = false;
      fields.passed = Number(passed);
      fields.result = textOf(b.result, "The text is too long", { most: 500 });
    } else {
      check(typeof b.passed === "boolean", 422, "Say whether the test passed");
      fields.passed = Number(b.passed);
      fields.result = textOf(b.result, "Write the result", { needed: true, most: 500 });
      fields.paper = "SENT";
      // The cores of an NCR belong to it already. Any other failure drafts one.
      if (!b.passed && !row.ncr_id && optionOf(g.s, g.projectId, "qa.opt.auto_ncr_on_test_fail"))
        fields.ncr_id = raiseNcr(
          g,
          {
            origin_kind: "TEST",
            origin_id: row.id,
            kind: "MATERIAL",
            severity: "MAJOR",
            defect: `${row.reference} · ${row.test_asked}: ${fields.result}`,
            location: row.element ?? row.title,
          },
          key + "-ncr",
        ).id;
    }
    return fields;
  },
  FILE(x, b) {
    const { g, row, tests } = x,
      file = fileOf(g, b.fileId);
    check(row.stage === "REPORT" && !row.report_file_id, 409, "This report has its file already");
    for (const { kind, row: t } of tests)
      if (["TESTED", "CHECKED"].includes(t.state))
        addReport(g.deps, { actor: g.actor, params: { kind, id: t.id }, body: { version: t.version, fileId: file } }, undefined, whole);
    return { report_file_id: file };
  },
};
// The test is done and the laboratory has not billed it: Accounts hears of it once for
// each order, with the amount of the order.
function accrue(g, row) {
  const order = orderOfSample(g, row);
  if (!order || order.state !== "ORDERED") return;
  g.s.save("qa_test_requests", { state: "DONE", done_on: g.day }, order);
  if (order.amount_paise)
    post(g, "testing_accrual", {
      type: "QA_TEST_REQUEST",
      id: order.id,
      number: order.reference,
      amountPaise: order.amount_paise,
    });
}
const decisions = { CHECKED: "approve", APPROVED: "approve", RETURN: "return" };
export function setStage(deps, r, key) {
  const b = r.body ?? {},
    decides = Object.hasOwn(decisions, b.to ?? ""),
    { row, ...g } = qaRecord(deps, r.actor, external, r.params?.id, decides ? externalView : testEnter, contractFlag);
  check(decides || Object.hasOwn(steps, b.to ?? ""), 422, "Choose the next step");
  onlineOnly(b);
  sameVersion(row, b, () => samplePage(g, row));
  const tests = testsOf(g, row.id);
  return atomic(deps.db, () => {
    if (decides) decide(g, row, tests, b, key);
    else {
      g.s.save(external, steps[b.to]({ g, row, tests }, b, key ?? "ext-" + row.id + row.version), row);
      const now = g.s.find(external, row.id);
      if (!now) return { id: null };
      if (["REPORT", "FILE"].includes(b.to) && now.report_file_id)
        linkFile(g, external, row.id, now.report_file_id, "REPORT");
      if (b.to === "REPORT") {
        accrue(g, now);
        if (!tests.length)
          sendForApproval(g, { type: externalType, id: row.id, number: row.reference }, (key ?? row.id) + "-send-" + row.version);
      }
    }
    return samplePage(g, g.s.find(external, row.id));
  });
}
// One press decides every test of the package, each on its own paper.
function decide(g, row, tests, b, key) {
  check(["REPORT", "CHECKED"].includes(row.stage), 409, "This report is not there yet");
  check(b.to === "RETURN" || row.stage === (b.to === "CHECKED" ? "REPORT" : "CHECKED"), 409, "Record changed");
  const step = { action: decisions[b.to], comment: b.comment };
  if (!tests.length) return act(g, externalType, row.id, step, key);
  const mine = tests.filter((t) => t.row.paper === "SENT" && (b.to !== "CHECKED" || t.row.state === "TESTED"));
  check(mine.length, 409, "This paper waits for nobody");
  for (const { kind, row: t } of mine)
    decideTest(
      g.deps,
      { actor: g.actor, params: { kind, id: t.id }, body: { ...step, version: g.s.find(kinds[kind].table, t.id).version } },
      key && key + "-" + t.id,
    );
}
export const externalResolver = (deps) =>
  qaPaper(deps, {
    type: externalType,
    table: external,
    stateKey: "paper",
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, externalView, contractFlag),
    right: externalView,
    flag: contractFlag,
    waiting: "SENT",
    link: (x) => externalPath + "?id=" + x.doc_id + "&project=" + x.project_id,
    before(g, row, { step, action, body }) {
      onlineOnly(body);
      if (action !== "approve") return;
      check(row.report_file_id, 422, "Upload the report of the laboratory first");
      if (step === "QCE")
        g.s.save(external, { stage: "CHECKED", checked_by: g.actor.userId, checked_at: instant(g.deps) }, row);
      else {
        const [missing] = missingWitness(g, "SAMPLE", "external", row.id);
        check(!missing, 422, "The contract asks for a witness first: " + missing);
      }
    },
    approved: (g, row) =>
      g.s.save(external, { stage: "APPROVED", paper: "NONE", approved_by: g.actor.userId, approved_at: instant(g.deps) }, row),
    // The report is asked for again; what was sent stays as it was.
    returned: (g, row, words) =>
      g.s.save(
        external,
        { stage: "AT_LAB", paper: "NONE", passed: null, checked_by: null, checked_at: null, sent_back: words ?? "Taken back by the maker" },
        row,
      ),
    send: () => check(false, 409, "Enter the report of this sample again on its page"),
  });
// ---------- the share of the contract ----------
// The rules of the contract, and the shares of the options for what it does not name.
export function sharesOf(g) {
  const { outside } = rulesOf(g),
    extra = optionOf(g.s, g.projectId, "qa.opt.third_party")
      ? optionOf(g.s, g.projectId, "qa.tp_share")
          .map((x) => ({ material: x.material.trim().toUpperCase(), test: x.test.trim().toUpperCase(), shareBp: Math.round(x.share * 100), note: null }))
          .filter((x) => !outside.some((o) => o.material === x.material && o.test === x.test))
      : [];
  return [...outside, ...extra];
}
// What came of a material in the month: cube sets by the day of the pour, the tests of
// the lots by the day of the receipt that made them.
function asked(g, rule, from, to) {
  const cubes = rule.material === cubeMaterial,
    all = rule.test === "ALL";
  return cubes
    ? g.s.all(
        `SELECT s.id,s.reference||' · '||s.location title,min(t.due_on) due_on,min(CASE WHEN t.state='PLANNED' AND t.sent_on IS NULL THEN t.due_on END) open_on,
          max(t.sent_on IS NOT NULL) sent,(SELECT count(*) FROM qa_cube_tests o WHERE o.sample_id=s.id AND o.sent_on IS NOT NULL AND o.deleted_at IS NULL) gone
         FROM qa_cube_samples s JOIN qa_cube_tests t ON t.sample_id=s.id WHERE s.company_id=? AND s.project_id=? AND date(s.cast_at,'+330 minutes') BETWEEN ? AND ? AND (?=1 OR t.age_days=?) AND s.deleted_at IS NULL AND t.deleted_at IS NULL
         GROUP BY s.id ORDER BY s.cast_at,s.reference`,
        g.s.c,
        g.projectId,
        from,
        to,
        Number(all),
        Number(rule.test) || 0,
      )
    : g.s.all(
        `SELECT t.id,t.reference||' · '||t.title title,t.due_on,CASE WHEN t.state IN ('PLANNED','SAMPLED') THEN t.due_on END open_on,t.sent_on IS NOT NULL sent,0 gone
         FROM qa_tests t WHERE t.company_id=? AND t.project_id=? AND t.material=? AND (?=1 OR t.line_key=?) AND date(t.created_at,'+330 minutes') BETWEEN ? AND ? AND t.state<>'CANCELLED' AND t.deleted_at IS NULL ORDER BY t.created_at,t.reference`,
        g.s.c,
        g.projectId,
        rule.material,
        Number(all),
        rule.test,
        from,
        to,
      );
}
function shareRows(deps, actor, projects, value) {
  const day = today(deps),
    month = String(value ?? day.slice(0, 7));
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= day.slice(0, 7), 422, "Check the month");
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
  return projects.flatMap((p) => {
    const g = { deps, actor, s: store(deps, actor), projectId: p.code, day };
    return sharesOf(g).map((rule) => {
      const rows = asked(g, rule, month + "-01", last),
        sent = rows.filter((r) => r.sent).length,
        required = askedOf(rows.length, rule.shareBp),
        short = Math.max(0, required - sent);
      return {
        projectId: p.code,
        month,
        material: rule.material,
        test: rule.test,
        shareBp: rule.shareBp,
        note: rule.note,
        total: rows.length,
        required,
        sent,
        short,
        word: !rows.length ? "Nothing yet" : short ? "Short" : "On plan",
        // First a sample of which nothing went out yet, so that every pour has its share.
        next: short
          ? rows
              .filter((r) => !r.sent && r.open_on && r.open_on >= day)
              .sort((a, b) => a.gone - b.gone || a.open_on.localeCompare(b.open_on))
              .slice(0, short)
              .map((r) => ({ id: r.id, title: r.title, dueOn: r.open_on }))
          : [],
      };
    });
  });
}
export function getShare(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, externalView, contractFlag);
  return { projects, rows: shareRows(deps, actor, projects, q.month) };
}
// ---------- what needs a person ----------
// The people of the laboratory see every alert; the Quality Manager what is late or
// failed, the Project Manager what is late.
export function externalAlertsOf(g, roles) {
  const wants = (k, late) =>
    roles.some((r) => ["QCE", "LABTECH"].includes(r)) ||
    (roles.includes("QCMGR") && ["OVERDUE", "FAILED", "NO_FILE"].includes(k)) ||
    (roles.includes("PM") && k === "OVERDUE" && late > managerAfter);
  return g.s
    .all(
      "SELECT * FROM qa_external_samples WHERE company_id=? AND project_id=? AND stage IN ('SENT','AT_LAB','REPORT','CHECKED') AND deleted_at IS NULL ORDER BY expected_on,reference",
      g.s.c,
      g.projectId,
    )
    .map((row) => brief(g, row))
    .filter((x) => x.alert && wants(x.alert, x.lateDays))
    .map((x) => ({ ...x, alertWord: externalAlerts[x.alert] }));
}
export const routes = [
  ["get", "/qa/external-samples", externalView, listSamples],
  ["get", "/qa/external-samples/choices", testEnter, getChoices],
  ["get", "/qa/external-samples/:id", externalView, getSample],
  ["post", "/qa/external-samples", testEnter, packSample, 201],
  ["post", "/qa/external-samples/:id/stage", externalView, setStage],
  ["get", "/qa/external-share", externalView, getShare],
];
