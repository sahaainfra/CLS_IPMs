// The quality file of an element (qa.opt.element_quality_file): everything that Quality
// has about one place, from its requests to its NCRs, and what is still open. Nothing is
// written here; each part is read from its own records, and only a part that this person
// may see elsewhere stands in the file. A zone (a tower, a pier) is a ZIP of its files.
import { createHash } from "node:crypto";
import {
  additionFlag,
  cardView,
  ncrDone,
  ncrStates,
  ncrView,
  openStates,
  pointKinds,
  purposes,
  reportView,
  requestStates,
  requestView,
  testView,
} from "../../../shared/qa.js";
import { elementReport } from "../../../shared/qaAdditions.js";
import { testStages } from "../../../shared/qaTests.js";
import { fullDate, longDateTime } from "../../../shared/longDate.js";
import { qualityStates } from "../../../shared/stores.js";
import { zip } from "../../../client/platform/print/toXlsx.js";
import { can } from "../../platform/authz/index.js";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { textOf } from "../engg/service.js";
import { may, nameOf } from "../site/service.js";
import { store, today } from "../updates/store.js";
import { needed, projectsWith } from "./additions.js";
import { curingOf } from "./curing.js";
import { cardPage } from "./pourCards.js";
import { loadsOf } from "./pourLoads.js";
import { placeKey, qaScope } from "./service.js";
import { photoBytes } from "./testFiles.js";
import { isMissed, stageOf } from "./testSteps.js";
import { weatherOf } from "./weather.js";
const option = "qa.opt.element_quality_file",
  // Photos that are printed in one file. The others stay in the app.
  mostPhotos = 24,
  mostElements = 60;
// ---------- the places ----------
// "Tower B, slab 13" belongs to the zone "Tower B".
const zoneOf = (location) => location.split(/[,·]/)[0].trim();
export const keyOf = (projectId, location) =>
  Buffer.from(JSON.stringify([projectId, placeKey(location)])).toString("base64url");
function readKey(key) {
  try {
    const [projectId, place] = JSON.parse(Buffer.from(String(key ?? ""), "base64url").toString("utf8"));
    return typeof projectId === "string" && typeof place === "string" ? { projectId, place } : {};
  } catch {
    return {};
  }
}
const sources = {
  qa_planned_points: requestView,
  qa_inspection_requests: requestView,
  qa_pour_cards: cardView,
  qa_cube_samples: testView,
  qa_ncrs: ncrView,
};
const placesIn = (s, projectId) =>
  s
    .all(
      Object.keys(sources)
        .map((t) => `SELECT location FROM ${t} WHERE company_id=?1 AND project_id=?2 AND location IS NOT NULL AND deleted_at IS NULL`)
        .join(" UNION "),
      s.c,
      projectId,
    )
    .map((x) => x.location);
// The same place may be written in two ways. The name of its points comes first.
function elementsIn(s, projectId) {
  const groups = Map.groupBy(placesIn(s, projectId), placeKey);
  return [...groups].map(([place, names]) => ({
    key: keyOf(projectId, place),
    projectId,
    name: names.sort()[0],
    zone: zoneOf(names[0]),
    place,
    names,
  }));
}
export function listElements(deps, { actor, query: q = {} }) {
  const projects = projectsWith(deps, actor, q.projectId, reportView, option),
    s = store(deps, actor),
    search = textOf(q.q || undefined, "Check the search", { most: 100 })?.toLowerCase(),
    rows = projects.flatMap((p) => elementsIn(s, p.code)),
    zones = [...Map.groupBy(rows, (r) => r.projectId + "|" + r.zone)].map(([, list]) => ({
      projectId: list[0].projectId,
      zone: list[0].zone,
      elements: list.length,
    }));
  return {
    zones: zones.sort((a, b) => a.projectId.localeCompare(b.projectId) || a.zone.localeCompare(b.zone, "en", { numeric: true })),
    rows: rows
      .filter((r) => (!q.zone || r.zone === q.zone) && (!search || r.name.toLowerCase().includes(search)))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
      .map(({ key, projectId, name, zone }) => ({ key, projectId, name, zone })),
  };
}
// ---------- one element ----------
const text = (key, label, width) => ({ key, label, width }),
  m3 = (milli) => (milli / 1000).toFixed(3) + " m³",
  mpa = (milli) => (milli / 1000).toFixed(2) + " MPa",
  plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
function requestPart(g, at) {
  const rows = at("qa_inspection_requests", "AND state<>'DRAFT' ORDER BY issued_at,reference"),
    decisions = Map.groupBy(
      g.s.all(
        "SELECT * FROM qa_request_decisions WHERE company_id=? AND request_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY no",
        g.s.c,
        JSON.stringify(rows.map((r) => r.id)),
      ),
      (d) => d.request_id,
    ),
    points = at("qa_planned_points", "AND state='PLANNED' AND kind NOT IN ('PRE_POUR','POUR') ORDER BY sequence"),
    photos = [],
    out = rows.map((r) => {
      const list = decisions.get(r.id) ?? [],
        last = list.at(-1),
        answers = list.flatMap((d) => JSON.parse(d.answers_json)),
        good = answers.filter((a) => a.answer === "OK").length;
      for (const d of list)
        for (const id of JSON.parse(d.photo_ids_json)) photos.push({ id, caption: r.reference, when: longDateTime(d.decided_at) });
      return {
        id: r.id,
        number: r.reference,
        issued: fullDate(r.issued_on),
        about: r.title,
        purpose: [r.purpose && purposes[r.purpose], pointKinds[r.kind]].filter(Boolean).join(" · "),
        checks: answers.length ? `${good} of ${answers.length} OK` : "",
        result: requestStates[r.state],
        by: [nameOf(g.s, last?.decided_by ?? r.decided_by), (last?.decided_at ?? r.decided_at) && longDateTime(last?.decided_at ?? r.decided_at)].filter(Boolean).join(", "),
        remark: [last?.remark, last?.correction].filter(Boolean).join(" · "),
        witness:
          r.consultant_state === "NOT_NEEDED"
            ? ""
            : [nameOf(g.s, r.consultant_by), r.consultant_designation, r.consultant_at && longDateTime(r.consultant_at)].filter(Boolean).join(", ") || "Asked",
        open: openStates.includes(r.state),
        rejected: r.state === "REJECTED",
      };
    }),
    rejected = out.filter((r) => r.rejected);
  return {
    section: {
      title: "Requests for inspection (RFI)",
      columns: [
        text("number", "RFI", 10),
        text("issued", "RFI date", 12),
        text("about", "Work", 26),
        text("purpose", "Purpose and step", 24),
        text("checks", "Checklist", 12),
        text("result", "Result", 14),
        text("by", "Decided by", 24),
        text("remark", "Remark", 26),
        text("witness", "Client's witness", 24),
      ],
      rows: out,
    },
    record: out.length ? out.map((r) => r.number + (r.result === requestStates.REJECTED || r.result === requestStates.CLOSED ? ` (${r.result.toLowerCase()})` : "")).join(", ") : "None",
    word: plural(out.length, "record"),
    photos,
    drawings: rows.flatMap((r) => JSON.parse(r.drawing_refs_json)),
    missing: [
      ...out.filter((r) => r.open).map((r) => `${r.number}: ${r.result}`),
      ...rejected.map((r) => `${r.number}: rejected, not inspected again yet`),
      ...points.map((p) => `${p.title}: not inspected yet`),
    ],
    ids: rows.map((r) => r.id),
  };
}
function cardPart(g, cards) {
  const photos = [],
    rows = cards.map((c) => {
      const x = cardPage(g, c),
        loads = loadsOf(g, c),
        w = weatherOf(g, c);
      return {
        number: c.reference,
        about: c.title,
        grade: c.grade,
        volume: m3(c.actual_milli ?? c.volume_milli),
        pour: [c.poured_from, c.poured_to].filter(Boolean).map(longDateTime).join(" – ") || "Planned " + longDateTime(c.planned_at),
        tickets: loads ? `${loads.received} received, ${loads.rejected} sent back` : "No ticket",
        slump: loads && loads.slumpLeast !== null ? `${loads.slumpLeast / 1000} to ${loads.slumpMost / 1000} mm` : "",
        weather: w?.source
          ? [w.rainPercent !== null && `Rain ${w.rainPercent} %`, w.mostMilli !== null && `${w.mostMilli / 1000} °C`, w.warnings.length ? "Warning: " + w.warnings.map((v) => v.word).join(", ") : "No warning", ...w.measures.filter((m) => m.ticked).map((m) => m.text), w.reason].filter(Boolean).join(" · ")
          : "",
        permit: c.released_by ? `${nameOf(g.s, c.released_by)}, ${longDateTime(c.released_at)}` : "",
        word: x.stateWord,
        holds: x.holds.length,
      };
    });
  return {
    section: {
      title: "Pour cards",
      columns: [
        text("number", "Pour card", 11),
        text("about", "Element", 20),
        text("grade", "Concrete", 10),
        text("volume", "Volume", 13),
        text("pour", "Pour", 28),
        text("tickets", "Delivery tickets", 18),
        text("slump", "Slump", 15),
        text("weather", "Weather", 26),
        text("permit", "Pouring permission", 24),
        text("word", "State", 12),
      ],
      rows,
    },
    record: rows.map((r) => r.number).join(", ") || "None",
    word: rows.at(-1)?.word ?? "None",
    photos,
    drawings: cards.flatMap((c) => JSON.parse(c.drawing_refs_json)),
    missing: rows.filter((r) => r.word !== "Poured").map((r) => `${r.number}: ${r.word}`),
  };
}
function cubePart(g, at) {
  const samples = at("qa_cube_samples", "ORDER BY cast_at,reference"),
    byId = new Map(samples.map((x) => [x.id, x])),
    tests = g.s.all(
      "SELECT * FROM qa_cube_tests WHERE company_id=? AND sample_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY age_days,due_on",
      g.s.c,
      JSON.stringify(samples.map((x) => x.id)),
    ),
    rows = tests.map((t) => {
      const s = byId.get(t.sample_id),
        missed = t.state === "MISSED" || isMissed(t, g.day);
      return {
        id: t.id,
        sample: s.reference,
        cast: longDateTime(s.cast_at),
        grade: s.grade,
        age: t.age_days + " days",
        due: fullDate(t.due_on),
        dueOn: t.due_on,
        ageDays: t.age_days,
        tested: t.tested_on ? fullDate(t.tested_on) : "",
        cubes: JSON.parse(t.strengths_json).map(mpa).join(", "),
        mean: t.mean_milli ? mpa(t.mean_milli) : "",
        word: missed ? "Missed" : t.passed === 0 ? "Failed" : t.state === "APPROVED" && t.passed === 1 ? "Passed" : testStages[stageOf(t)],
        wanting: t.state !== "APPROVED",
      };
    }),
    next = rows.filter((r) => r.wanting && r.word !== "Missed").sort((a, b) => (a.dueOn < b.dueOn ? -1 : 1))[0],
    bad = rows.find((r) => ["Failed", "Missed"].includes(r.word));
  return {
    section: {
      title: "Cube samples",
      columns: [
        text("sample", "Sample", 11),
        text("cast", "Cast", 20),
        text("grade", "Concrete", 10),
        text("age", "Age", 10),
        text("due", "Test due", 13),
        text("tested", "Tested", 13),
        text("cubes", "Cubes", 28),
        text("mean", "Average", 13),
        text("word", "State", 12),
      ],
      rows,
    },
    record: samples.length ? plural(samples.length, "sample") : "None",
    word: bad?.word ?? (next ? `${next.ageDays}-day ${next.due}` : rows.length ? "Passed" : "None"),
    photos: samples.flatMap((s) => JSON.parse(s.photo_ids_json).map((id) => ({ id, caption: s.reference, when: longDateTime(s.cast_at) }))),
    // The sets of one pour that wait for the same day stand in one line.
    missing: [
      ...Map.groupBy(
        rows.filter((r) => r.wanting),
        (r) => `${r.age}: ${r.word === "Missed" ? "missed" : r.dueOn > g.day ? "due " + r.due : r.word + ", due " + r.due}`,
      ),
    ].map(([words, list]) => `${list.length > 3 ? list.length + " samples" : list.map((r) => r.sample).join(", ")}, ${words}`),
    ids: rows.map((r) => r.id),
  };
}
function curingPart(g, cards) {
  const logs = cards.map((c) => curingOf(g, c)).filter(Boolean),
    rows = logs.flatMap((x) =>
      x.days
        .filter((d) => d.state !== "COMING")
        .map((d) => ({
          card: x.reference,
          day: `${d.no} / ${x.of}`,
          date: fullDate(d.day),
          method: d.methodWord ?? "",
          by: [d.by, d.at && longDateTime(d.at)].filter(Boolean).join(", "),
          photos: d.photoIds.length || "",
          word: d.state === "TODAY" ? "Not entered yet" : d.word,
        })),
    ),
    missed = logs.reduce((n, x) => n + x.missed, 0);
  return {
    section: {
      title: "Curing",
      columns: [
        text("card", "Pour card", 12),
        text("day", "Day", 10),
        text("date", "Date", 14),
        text("method", "Method", 20),
        text("by", "Entered by", 30),
        text("photos", "Photos", 10),
        text("word", "State", 16),
      ],
      rows,
    },
    record: logs.length
      ? logs.map((x) => `${x.recorded} of ${x.of} days entered` + (x.missed ? ", missed " + x.days.filter((d) => d.state === "MISSED").map((d) => fullDate(d.day)).join(", ") : "")).join("; ")
      : "None",
    word: !logs.length ? "None" : missed ? "Watch" : logs.every((x) => x.over) ? "Done" : "Running",
    photos: logs.flatMap((x) => x.days.flatMap((d) => d.photoIds.map((id) => ({ id, caption: `${x.reference} · curing day ${d.no}`, when: fullDate(d.day) })))),
    missing: logs.flatMap((x) => [
      ...x.days.filter((d) => d.state === "MISSED").map((d) => `${x.reference}: curing of ${fullDate(d.day)} missed`),
      ...(x.over ? [] : [`${x.reference}: curing until ${fullDate(x.until)}`]),
    ]),
  };
}
// Only slips whose request named the place of this element. Nothing is guessed from a WBS
// code that several elements share.
function materialPart(g, names) {
  const rows = g.s
    .all(
      `SELECT DISTINCT i.id,p.reference,p.posted_on,p.day,i.item_id,m.name item,m.code,i.quantity_milli,i.unit,i.quality_state FROM inv_issues i
         JOIN inv_issue_slips p ON p.id=i.slip_id AND p.deleted_at IS NULL JOIN inv_requisitions r ON r.id=p.requisition_id AND r.deleted_at IS NULL
         JOIN site_work_items w ON w.id=r.source_work_item_id LEFT JOIN mdm_items m ON m.id=i.item_id
        WHERE i.company_id=? AND p.project_id=? AND w.location IN (SELECT value FROM json_each(?)) AND p.state='POSTED' AND i.deleted_at IS NULL ORDER BY p.day,p.reference,m.code`,
      g.s.c,
      g.projectId,
      JSON.stringify(names),
    )
    .map((x) => ({
      slip: x.reference,
      date: fullDate(x.posted_on ?? x.day),
      item: [x.code, x.item].filter(Boolean).join(" · "),
      quantity: (x.quantity_milli / 1000).toFixed(3) + " " + (x.unit ?? ""),
      word: qualityStates[x.quality_state] ?? "No test needed",
      state: x.quality_state,
    }));
  const bad = rows.find((r) => ["FAILED", "HOLD"].includes(r.state)),
    bare = rows.find((r) => r.state === "NO_REPORT");
  return {
    section: {
      title: "Material that was issued for this element",
      columns: [
        text("slip", "Issue slip", 14),
        text("date", "Date", 14),
        text("item", "Material", 40),
        text("quantity", "Quantity", 18),
        text("word", "Test", 20),
      ],
      rows,
    },
    record: rows.length ? [...new Set(rows.map((r) => r.slip))].join(", ") : "No issue slip names this element",
    word: rows.length ? (bad?.word ?? bare?.word ?? "Test passed") : "None",
    photos: [],
    missing: rows.filter((r) => ["FAILED", "HOLD", "NO_REPORT"].includes(r.state)).map((r) => `${r.slip}, ${r.item}: ${r.word}`),
  };
}
function ncrPart(g, names, origins) {
  const rows = g.s
    .all(
      "SELECT * FROM qa_ncrs WHERE company_id=? AND project_id=? AND (location IN (SELECT value FROM json_each(?)) OR origin_id IN (SELECT value FROM json_each(?))) AND deleted_at IS NULL ORDER BY found_on,reference",
      g.s.c,
      g.projectId,
      JSON.stringify(names),
      JSON.stringify(origins),
    )
    .map((n) => ({
      number: n.reference,
      found: n.found_on ? fullDate(n.found_on) : "",
      defect: n.defect ?? "",
      plan: n.plan ?? "",
      state: ncrStates[n.status] ?? n.status,
      closed: n.closed_at ? longDateTime(n.closed_at) : "",
      open: !ncrDone.includes(n.status),
    }));
  return {
    section: {
      title: "NCRs",
      columns: [
        text("number", "NCR", 12),
        text("found", "Found on", 14),
        text("defect", "What is wrong", 46),
        text("plan", "What was done", 40),
        text("state", "State", 18),
        text("closed", "Closed", 20),
      ],
      rows,
    },
    record: rows.map((r) => r.number).join(", ") || "None",
    word: rows.length ? (rows.some((r) => r.open) ? "Open" : "Closed") : "None",
    photos: [],
    missing: rows.filter((r) => r.open).map((r) => `${r.number}: ${r.state}`),
  };
}
function drawingPart(g, refs) {
  const list = [...new Map(refs.map((r) => [r.revisionId, r])).values()],
    rows = (list.length ? shownRefs({ deps: g.deps, actor: g.actor, projectId: g.projectId, refs: list }) : []).map((d) => ({
      number: d.drawingNo,
      revision: "Rev " + d.revision,
      title: d.title ?? "",
      issued: d.issuedAt ? fullDate(d.issuedAt) : "",
      word: d.statusWord,
      old: !!(d.supersededAt || d.withdrawnAt),
    })),
    now = rows.filter((r) => !r.old);
  return {
    section: {
      title: "Drawings",
      columns: [
        text("number", "Drawing", 24),
        text("revision", "Revision", 12),
        text("title", "Title", 40),
        text("issued", "Issued", 16),
        text("word", "State", 24),
      ],
      rows,
    },
    record: rows.map((r) => `${r.number} ${r.revision}`).join(", ") || "None",
    word: !rows.length ? "None" : now.length ? "Current" : "Not in use any more",
    photos: [],
    missing: rows.length && !now.length ? ["Every drawing of this element has a newer revision or was withdrawn"] : [],
  };
}
function elementOf(deps, actor, key) {
  check(can(actor, reportView), 403, "Quality access denied");
  const { projectId, place } = readKey(key);
  check(projectId, 404, "Record not found");
  const g = qaScope(deps, actor, projectId, reportView, additionFlag);
  needed(g, option);
  const element = elementsIn(g.s, projectId).find((x) => x.place === place);
  check(element, 404, "Record not found");
  return { g, element };
}
export function elementData(deps, actor, key) {
  const { g, element } = elementOf(deps, actor, key),
    names = JSON.stringify(element.names),
    at = (table, more) =>
      g.s.all(
        `SELECT * FROM ${table} WHERE company_id=? AND project_id=? AND location IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ${more}`,
        g.s.c,
        g.projectId,
        names,
      ),
    sees = (right) => may(g, right),
    cards = sees(cardView) ? at("qa_pour_cards", "ORDER BY planned_at,reference") : [],
    requests = sees(requestView) && requestPart(g, at),
    pours = sees(cardView) && cardPart(g, cards),
    cubes = sees(testView) && cubePart(g, at),
    parts = [
      ["Requests for inspection", requests],
      ["Drawings", requests || pours ? drawingPart(g, [...(requests?.drawings ?? []), ...(pours?.drawings ?? [])]) : null],
      ["Pour card", pours],
      ["Cube samples", cubes],
      ["Curing", sees(cardView) && curingPart(g, cards)],
      ["Material", sees(testView) && materialPart(g, element.names)],
      ["NCRs", sees(ncrView) && ncrPart(g, element.names, [...(requests?.ids ?? []), ...(cubes?.ids ?? [])])],
    ];
  return {
    key,
    projectId: g.projectId,
    name: element.name,
    zone: element.zone,
    day: g.day,
    contents: parts.map(([kind, x]) => ({
      kind,
      record: x ? x.record : "You may not see this part",
      word: x ? x.word : "Not shown",
    })),
    sections: parts.filter(([, x]) => x && x.section.rows.length).map(([, x]) => x.section),
    photos: parts.flatMap(([, x]) => (x ? x.photos : [])),
    // What is not there yet stands in the file itself and is never left out.
    missing: parts.flatMap(([kind, x]) => (x ? x.missing.map((words) => ({ kind, words })) : [])),
  };
}
export function getElement(deps, { actor, params, query: q = {} }) {
  if (q.format) {
    check(q.format === "pdf", 422, "The quality file is a PDF");
    return elementPaper(deps, actor, params.elementKey, q);
  }
  const { photos, sections, ...data } = elementData(deps, actor, params?.elementKey);
  return {
    ...data,
    photos: photos.length,
    sections: sections.map(({ title, columns, rows }) => ({
      title,
      columns: columns.map(({ key, label }) => ({ key, label })),
      rows: rows.map((r) => Object.fromEntries(columns.map((c) => [c.key, String(r[c.key] ?? "")]))),
    })),
  };
}
// ---------- on paper ----------
export function elementSheet(deps, actor, query) {
  const data = elementData(deps, actor, query.id),
    printed = data.photos.slice(0, mostPhotos).map((p, i) => ({ ...p, name: "photo" + (i + 1) })),
    pairs = Array.from({ length: Math.ceil(printed.length / 2) }, (_, i) => printed.slice(i * 2, i * 2 + 2)),
    result = {
      key: elementReport,
      logKey: "qa-element-file",
      projectId: data.projectId,
      asOf: data.day,
      title: "Element quality file",
      name: data.name,
      filters: { id: String(query.id) },
      columns: [text("no", "No.", 8), text("kind", "Kind", 26), text("record", "Record", 76), text("word", "State", 24)],
      rows: data.contents.map((c, i) => ({ no: String(i + 1), ...c })),
      totals: {},
      notes: data.missing.length ? `Still open: ${data.missing.length}. See "Still open".` : "Nothing is open.",
      sections: [
        ...data.sections.map(({ title, columns, rows }) => ({ title, columns, rows })),
        ...(data.missing.length ? [{ title: "Still open", columns: [text("kind", "Kind", 30), text("words", "What is missing", 100)], rows: data.missing }] : []),
        ...(pairs.length
          ? [
              {
                title: `Photos, ${printed.length} of ${data.photos.length}`,
                columns: [text("one", "Photo", 40), text("oneWords", "From", 30), text("two", "Photo", 40), text("twoWords", "From", 30)],
                rows: pairs.map(([a, b]) => ({
                  one: a.name,
                  oneWords: a.caption + " · " + a.when,
                  two: b?.name ?? "",
                  twoWords: b ? b.caption + " · " + b.when : "",
                })),
              },
            ]
          : []),
      ],
      printed: printed.map(({ id, name }) => ({ id, name })),
    };
  return { ...result, digest: createHash("sha256").update(JSON.stringify(result)).digest("hex") };
}
export function elementPaper(deps, actor, key, q = {}) {
  const sheet = elementSheet(deps, actor, { id: key }),
    g = { deps, actor },
    photos = Object.fromEntries(
      sheet.printed.map(({ id, name }) => [name, photoBytes(g, id)]).filter(([, bytes]) => bytes),
    );
  return reportPaper(deps, actor, { ...sheet, photos }, { format: "pdf", view: q.view, id: key });
}
// ---------- a handover zone ----------
const fileName = (name) => name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
export function zoneFile(deps, { actor, query: q = {} }) {
  const g = qaScope(deps, actor, q.projectId, reportView, additionFlag);
  needed(g, option);
  const list = elementsIn(g.s, g.projectId)
    .filter((x) => x.zone === q.zone)
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  check(list.length, 404, "Record not found");
  check(list.length <= mostElements, 422, "This zone has too many elements for one file");
  return zoneZip(deps, actor, g, list);
}
async function zoneZip(deps, actor, g, list) {
  const files = {},
    index = ["No.,Element,File,Still open"],
    cell = (v) => '"' + String(v).replaceAll('"', '""').replace(/^([=+@-])/, "'$1") + '"';
  for (const [i, x] of list.entries()) {
    const paper = await elementPaper(deps, actor, x.key),
      name = `${String(i + 1).padStart(2, "0")}-${fileName(x.name)}.pdf`;
    files[name] = new Uint8Array(paper.bytes);
    index.push([i + 1, x.name, name, elementData(deps, actor, x.key).missing.length].map(cell).join(","));
  }
  const all = { "00-index.csv": "\uFEFF" + index.join("\r\n") + "\r\n", ...files };
  return {
    fileName: `quality-files-${g.projectId}-${fileName(list[0].zone)}-${today(deps)}.zip`,
    type: "application/zip",
    bytes: Buffer.from(await zip(all, "application/zip").arrayBuffer()),
  };
}
export const routes = [
  ["get", "/qa/element-files", reportView, listElements],
  ["get", "/qa/element-files/zone", reportView, zoneFile],
  ["get", "/qa/element-files/:elementKey", reportView, getElement],
];
