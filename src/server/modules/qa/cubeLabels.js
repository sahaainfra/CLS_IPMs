// The QR labels of the cubes (qa.opt.cube_qr): one for each cube of a set at each age.
// They are made when the set is cast. At the test every cube is scanned: a result of
// cubes that were not scanned is refused.
import { sampleCreate, testEnter, testFlag, testView } from "../../../shared/qa.js";
import { cubesOfSet, labelSizes, labelTable, readCubeLabel } from "../../../shared/qaAdditions.js";
import { fullDate, longDateTime } from "../../../shared/longDate.js";
import { createFaces, renderPdf } from "../../../shared/print/renderPdf.js";
import { testsPath } from "../../../shared/qaTests.js";
import { printFonts } from "../../platform/print/fonts.js";
import { check } from "../eng/validators.js";
import { matrix } from "../inv/labels.js";
import { atomic, instant, today } from "../updates/store.js";
import { addition, needed } from "./additions.js";
import { oneOf, qaRecord } from "./service.js";
const option = "qa.opt.cube_qr",
  samples = "qa_cube_samples";
// A label for each cube of a set that has none yet.
export function makeLabels(g, sampleId) {
  for (const t of g.s.all(
    `SELECT id FROM qa_cube_tests t WHERE company_id=? AND sample_id=? AND state='PLANNED' AND deleted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM ${labelTable} l WHERE l.test_id=t.id AND l.deleted_at IS NULL) ORDER BY age_days`,
    g.s.c,
    sampleId,
  ))
    for (let no = 1; no <= cubesOfSet; no++)
      g.s.save(labelTable, { project_id: g.projectId, test_id: t.id, cube_no: no });
}
export const labelsAtCasting = (g, sampleId) => addition(g, option) && makeLabels(g, sampleId);
// What is printed: the sets of a pour, or one set that has no pour card.
function asked(deps, actor, { pourCardId, sampleId } = {}) {
  const table = sampleId && !pourCardId ? samples : "qa_pour_cards",
    { row, ...g } = qaRecord(deps, actor, table, pourCardId ?? sampleId, sampleCreate, testFlag);
  needed(g, option);
  const sets = g.s.all(
    `SELECT id FROM ${samples} WHERE company_id=? AND ${table === samples ? "id" : "pour_card_id"}=? AND deleted_at IS NULL ORDER BY cast_at,reference`,
    g.s.c,
    row.id,
  );
  check(sets.length, 409, "No cube set is cast yet");
  return { g, name: row.reference, sets: sets.map((x) => x.id) };
}
const labelsOf = (g, sets) =>
  g.s.all(
    `SELECT l.*,t.age_days,t.due_on,x.reference sample_no,x.grade,x.location,x.cast_at,c.reference card_no,
        (SELECT count(*) FROM ${samples} b WHERE b.company_id=x.company_id AND b.pour_card_id=x.pour_card_id AND b.deleted_at IS NULL AND (b.cast_at<x.cast_at OR (b.cast_at=x.cast_at AND b.reference<=x.reference))) set_no
       FROM ${labelTable} l JOIN qa_cube_tests t ON t.id=l.test_id JOIN ${samples} x ON x.id=t.sample_id LEFT JOIN qa_pour_cards c ON c.id=x.pour_card_id
      WHERE l.company_id=? AND t.state='PLANNED' AND x.id IN (SELECT value FROM json_each(?)) AND l.deleted_at IS NULL ORDER BY t.age_days,x.cast_at,x.reference,l.cube_no`,
    g.s.c,
    JSON.stringify(sets),
  );
// Writes that the labels went to the printer. Sets that were cast before the option was
// switched on get their labels here.
export function printLabels(deps, { actor, body: b = {} }) {
  const { g, sets } = asked(deps, actor, b);
  return atomic(deps.db, () => {
    for (const id of sets) makeLabels(g, id);
    const rows = labelsOf(g, sets),
      at = instant(deps);
    check(rows.length, 409, "These cubes are tested already");
    for (const { age_days: _a, due_on: _d, sample_no: _s, grade: _g, location: _l, cast_at: _c, card_no: _n, set_no: _o, ...row } of rows)
      g.s.save(
        labelTable,
        { printed_at: row.printed_at ?? at, printed_by: row.printed_by ?? actor.userId, prints: row.prints + 1 },
        row,
      );
    return { labels: rows.length, ...countOf(g, sets) };
  });
}
const countOf = (g, sets) => {
  const rows = labelsOf(g, sets);
  return {
    sets: new Set(rows.map((r) => r.sample_no)).size,
    ages: [...new Set(rows.map((r) => r.age_days))],
    printedAt: rows.every((r) => r.printed_at) ? (rows.map((r) => r.printed_at).sort()[0] ?? null) : null,
  };
};
// What the pour card says of its labels.
export const labelsOnCard = (g, cardId) => {
  if (!addition(g, option)) return null;
  const sets = g.s
      .all(`SELECT id FROM ${samples} WHERE company_id=? AND pour_card_id=? AND deleted_at IS NULL`, g.s.c, cardId)
      .map((x) => x.id),
    rows = labelsOf(g, sets);
  return { labels: rows.length, ...countOf(g, sets) };
};
const shortTime = (at) =>
  new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const sizes = {
  // width and height of a label, labels across and down, the page, the size of the code
  a4: { w: 70, h: 37, across: 3, down: 8, page: [210, 297], top: 5.5, left: 5, qr: 27, pt: 9, small: 8 },
  roll: { w: 50, h: 30, across: 1, down: 1, page: [50, 30], top: 4, left: 2, qr: 19, pt: 7.5, small: 7 },
};
export async function labelSheet(deps, { actor, query: q = {} }) {
  const { g, name, sets } = asked(deps, actor, q),
    size = oneOf(q.size ?? "a4", labelSizes, "Choose the size of the labels"),
    p = sizes[size],
    rows = labelsOf(g, sets);
  check(rows.length, 409, "These cubes are tested already");
  const [lib, { default: fontkit }, fonts] = await Promise.all([
      import("pdf-lib"),
      import("@pdf-lib/fontkit"),
      printFonts(),
    ]),
    faces = createFaces(fontkit, fonts),
    code = (r) => labelTable + ":" + r.id,
    fit = (text, pt, bold) => {
      const room = p.w - p.qr - p.left - 4;
      let out = text;
      while (out.length > 1 && faces.measure(out, pt, bold) * (25.4 / 72) > room) out = out.slice(0, -2) + "…";
      return out;
    },
    perPage = p.across * p.down,
    pages = Array.from({ length: Math.ceil(rows.length / perPage) }, (_, n) => ({
      w: p.page[0],
      h: p.page[1],
      ops: rows.slice(n * perPage, (n + 1) * perPage).flatMap((r, i) => {
        const x = (i % p.across) * p.w + p.left,
          y = Math.floor(i / p.across) * p.h + p.top,
          step = p.qr / 6.2,
          lines = [
            [[r.card_no, r.card_no ? "set " + r.set_no : r.sample_no].filter(Boolean).join(" · "), true],
            [`Cube ${r.cube_no} · ${r.age_days} days`, true],
            [`${r.grade} · ${r.sample_no}`],
            [r.location],
            ["Cast " + (size === "roll" ? shortTime(r.cast_at) : longDateTime(r.cast_at))],
            ["Test " + fullDate(r.due_on), true],
          ];
        return [
          { t: "qr", name: code(r), x, y, size: p.qr },
          ...lines.map(([words, bold = false], k) => ({
            t: "text",
            s: fit(words, bold ? p.pt : p.small, bold),
            x: x + p.qr + 2.5,
            y: y + step * (k + 0.8),
            pt: bold ? p.pt : p.small,
            bold,
            color: "#000000",
          })),
        ];
      }),
    }));
  return {
    fileName: `cube-labels-${name}-${today(deps)}.pdf`,
    bytes: Buffer.from(
      await renderPdf(
        { lib, fontkit, fonts, faces, qrs: Object.fromEntries(rows.map((r) => [code(r), matrix(code(r))])), title: "Cube labels · " + name },
        pages,
      ),
    ),
    faults: [...faces.missing],
  };
}
// ---------- the scan ----------
// Why this cube may not be tested now. setTest: the test whose result is being entered.
function checkCube(g, test, setTest) {
  check(test.state === "PLANNED", 409, "This cube is tested already");
  check(
    !setTest || setTest.id === test.id,
    422,
    setTest?.sample_id === test.sample_id ? "This cube is for another age" : "This cube is of another set",
  );
  check(g.day >= test.due_on, 409, "This cube is for another age: its day has not come");
}
export function byQr(deps, { actor, query: q = {} }) {
  const { row, ...g } = qaRecord(deps, actor, labelTable, readCubeLabel(q.code), testEnter, testFlag);
  needed(g, option);
  const test = g.s.find("qa_cube_tests", row.test_id),
    sample = g.s.find(samples, test.sample_id),
    card = sample.pour_card_id && g.s.find("qa_pour_cards", sample.pour_card_id);
  checkCube(g, test, q.testId ? (g.s.find("qa_cube_tests", String(q.testId)) ?? {}) : null);
  return {
    id: row.id,
    code: labelTable + ":" + row.id,
    cubeNo: row.cube_no,
    testId: test.id,
    test: "cube_" + test.id,
    projectId: g.projectId,
    sampleId: sample.id,
    sample: sample.reference,
    ageDays: test.age_days,
    dueOn: test.due_on,
    castAt: sample.cast_at,
    grade: sample.grade,
    location: sample.location,
    pourCard: card?.reference ?? null,
  };
}
// The result of a set that our own laboratory tests names the label of each of its cubes,
// in their order. Cubes at an outside laboratory come back as a report.
export const scanNeeded = (g, test) => !test.sent_on && !!addition(g, option);
export function scanned(g, test, codes) {
  check(
    Array.isArray(codes) && codes.length === cubesOfSet && codes.every((c) => readCubeLabel(c)),
    422,
    "Scan the cube label",
  );
  return codes.map((c, i) => {
    const row = g.s.find(labelTable, readCubeLabel(c));
    check(row?.project_id === g.projectId, 422, "Scan the cube label");
    checkCube(g, g.s.find("qa_cube_tests", row.test_id), test);
    check(row.cube_no === i + 1, 422, "Scan each cube of the set once");
    return row;
  });
}
export const keepScans = (g, rows) => {
  for (const row of rows)
    g.s.save(labelTable, { scanned_at: instant(g.deps), scanned_by: g.actor.userId }, row);
};
// Any scanner of the app opens the test of the cube.
export const labelFiles = (deps) => (actor, id) => {
  const { row, ...g } = qaRecord(deps, actor, labelTable, id, testView, testFlag);
  return {
    projectId: row.project_id,
    name: "Cube " + row.cube_no,
    canView: !!addition(g, option),
    canAttach: false,
    link: testsPath + "?" + new URLSearchParams({ id: "cube_" + row.test_id, project: row.project_id }),
  };
};
export const routes = [
  ["get", "/qa/cubes/by-qr", testEnter, byQr],
  ["get", "/qa/cubes/labels", sampleCreate, labelSheet],
  ["post", "/qa/cubes/labels", sampleCreate, printLabels, 201],
];
