// Safety checks: scaffolds with their tag, the safety equipment with its expiry,
// the papers of a crane, and the check lines that a project switches off or adds.
// A tag and an expiry are worked out at every read and never saved.
import {
  checkCreate,
  checkFlag,
  checklistChange,
  checklistType,
  checkView,
  equipmentKinds,
  permitCodes,
} from "../../../shared/hse.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { act, qaPaper, sendForApproval } from "../qa/papers.js";
import { offlineFacts, photosOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { option } from "./options.js";
import { lineOf, typeOf } from "./permitTypes.js";
import {
  dateWords,
  hseRecord,
  hseScope,
  indiaDay,
  linkPhotos,
  nearSite,
  oneOf,
  onlineOnly,
  partyOf,
  shown,
} from "./service.js";
const scaffolds = "hse_scaffolds",
  equipment = "hse_equipment",
  inspections = "hse_inspections",
  changes = "hse_checklist_changes";
const oneTag = (g, table, tag) => {
  const words = textOf(tag, "Give it a tag", { needed: true, most: 30 });
  check(
    !g.s.one(`SELECT 1 FROM ${table} WHERE company_id=? AND project_id=? AND tag=?`, g.s.c, g.projectId, words),
    409,
    "This tag is there already",
  );
  return words;
};
// ---------- scaffolds ----------
export function saveScaffold(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, checkCreate, checkFlag);
  return atomic(deps.db, () =>
    scaffoldView(
      g,
      g.s.find(
        scaffolds,
        g.s.save(scaffolds, {
          project_id: g.projectId,
          tag: oneTag(g, scaffolds, b.tag),
          location: textOf(b.location, "Name the place", { needed: true }),
          kind: textOf(b.kind, "Write the kind of scaffold", { needed: true, most: 80 }),
          load_class: textOf(b.loadClass, "Check the load class", { most: 40 }),
          erected_by: textOf(b.erectedBy, "Check the name"),
        }),
      ),
    ),
  );
}
// Green: the last inspection passed and its days are not over. A scaffold that was
// never inspected is red.
export const isGreen = (row, day) => !!row.passed && !row.removed && row.green_until >= day;
export const scaffoldView = (g, row) => ({
  ...shown(row),
  green: isGreen(row, g.day),
  why: isGreen(row, g.day)
    ? null
    : !row.inspected_at
      ? "Not inspected yet"
      : !row.passed
        ? "The last inspection did not pass"
        : "The inspection was due on " + dateWords(row.green_until),
});
// ---------- the safety equipment ----------
export function saveEquipment(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, checkCreate, checkFlag),
    { firm } = partyOf(g, { subcontractorId: b.subcontractorId });
  return atomic(deps.db, () =>
    equipmentView(
      g,
      g.s.find(
        equipment,
        g.s.save(equipment, {
          project_id: g.projectId,
          tag: oneTag(g, equipment, b.tag),
          kind: oneOf(b.kind, equipmentKinds, "Choose the equipment"),
          location: textOf(b.location, "Name the place", { needed: true }),
          subcontractor_id: firm?.id ?? null,
          expires_on: dayOf(b.expiresOn, "Check the date", { needed: true }),
        }),
      ),
    ),
  );
}
const equipmentView = (g, row) => ({ ...shown(row), over: row.expires_on < g.day });
// ---------- inspections ----------
// One inspection of a scaffold, of equipment, or of the site. It may be entered
// without signal; the day of the entry counts for the tag. answers: [{ text, ok }].
const inspect = (kind, table) => (deps, { actor, params, body: b }) => {
  const { row, ...g } = table
      ? hseRecord(deps, actor, table, params?.id, checkCreate, checkFlag)
      : { ...hseScope(deps, actor, b?.projectId, checkCreate, checkFlag), row: null },
    late = offlineFacts(g, b.offline),
    answers = listOf(b.answers, "Answer every line", 60).map((a) => {
      check(typeof a?.ok === "boolean", 422, "Answer every line");
      return { text: textOf(a.text, "Check the lines", { needed: true }), ok: a.ok };
    }),
    photos = photosOf(g, b.photoIds),
    metres = nearSite(g, b.place, option(g, "geo_check_m")),
    passed = answers.every((a) => a.ok);
  check(answers.length, 422, "Answer every line");
  check(!row?.removed, 409, "This scaffold is taken down");
  return atomic(deps.db, () => {
    const at = late.made_at ?? instant(deps),
      day = indiaDay(at),
      id = g.s.save(inspections, {
        project_id: g.projectId,
        kind,
        [table === equipment ? "equipment_id" : "scaffold_id"]: row?.id ?? null,
        location: row?.location ?? textOf(b.location, "Name the place", { needed: true }),
        done_at: at,
        passed: Number(passed),
        answers_json: JSON.stringify(answers),
        remark: textOf(b.remark, "The remark is too long", { most: 500 }),
        photo_ids_json: JSON.stringify(photos),
        geo_distance_m: metres,
        ...late,
      });
    linkPhotos(g, inspections, id, photos);
    // An older entry that comes late never covers a newer inspection.
    if (kind === "SCAFFOLD" && !(row.inspected_at > at))
      g.s.save(
        scaffolds,
        {
          inspected_at: at,
          passed: Number(passed),
          green_until: passed ? offset(day, option(g, "scaffold_tags").days) : day,
        },
        row,
      );
    if (kind === "EQUIPMENT" && !(row.checked_on > day))
      g.s.save(equipment, { checked_on: day }, row);
    return shown(g.s.find(inspections, id));
  });
};
export const inspectScaffold = inspect("SCAFFOLD", scaffolds),
  inspectEquipment = inspect("EQUIPMENT", equipment),
  inspectSite = inspect("SITE", null);
const listOfTable = (table, view) => (deps, { actor, query: q }) => {
  const g = hseScope(deps, actor, q?.projectId, checkView, checkFlag);
  return {
    rows: g.s
      .all(
        `SELECT * FROM ${table} WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY tag LIMIT 500`,
        g.s.c,
        g.projectId,
      )
      .map((r) => view(g, r)),
  };
};
export const listScaffolds = listOfTable(scaffolds, scaffoldView),
  listEquipment = listOfTable(equipment, equipmentView);
// ---------- what a permit asks ----------
// The scaffolds that a permit names, and why one of them cannot be used.
export function scaffoldFaults(g, tags) {
  if (!option(g, "scaffold_tags").on) return [];
  return tags.flatMap((tag) => {
    const row = g.s.one(
      "SELECT * FROM hse_scaffolds WHERE company_id=? AND project_id=? AND tag=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      tag,
    );
    return !row
      ? [`Scaffold ${tag} is not in the register`]
      : isGreen(row, g.day)
        ? []
        : [`Scaffold ${tag} has a red tag`];
  });
}
const liftingPapers = { LOAD_TEST: "load test", THIRD_PARTY_INSPECTION: "third-party inspection" };
// The load test and the third-party inspection of a crane, from the papers of
// Plant & Machinery. A paper that waits for its approval does not count.
export function machineFaults(g, ids, day) {
  if (!option(g, "lifting_certificates")) return [];
  return ids.flatMap((id) => {
    const m = g.s.find("plant_machines", id);
    return Object.entries(liftingPapers).flatMap(([type, words]) => {
      const paper = g.s.one(
        "SELECT max(valid_to) valid_to FROM plant_documents WHERE company_id=? AND machine_id=? AND type=? AND current_paper=1 AND deleted_at IS NULL",
        g.s.c,
        id,
        type,
      );
      return !paper.valid_to
        ? [`${m.site_tag}: no ${words} in the papers of the machine`]
        : paper.valid_to < day
          ? [`${m.site_tag}: the ${words} ended on ${dateWords(paper.valid_to)}`]
          : [];
    });
  });
}
export function machinesOf(g, ids) {
  const list = [...new Set(listOf(ids, "Choose the machines", 20))];
  for (const id of list)
    check(
      valid(id) && g.s.find("plant_machines", id)?.project_id === g.projectId,
      422,
      "Choose a machine of this project",
    );
  return list;
}
// ---------- the lines of a checklist ----------
// The lines of a permit type for a project: those of the company, less the ones
// that are switched off, and the own lines. Only approved changes count, and a
// permit keeps the lines that it was asked with.
export const linesFor = (g, type) => bookOf(g, type).filter((l) => !l.off).map(({ key, text, stop, locked }) => ({ key, text, stop, locked }));
// Every line with `off`, also the ones that are switched off now.
function bookOf(g, type) {
  const own = option(g, "inspection_lines_custom")
      ? g.s.all(
          "SELECT * FROM hse_checklist_changes WHERE company_id=? AND project_id=? AND type_code=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY approved_at,rowid",
          g.s.c,
          g.projectId,
          type.code,
        )
      : [],
    off = new Set(),
    added = new Map();
  for (const c of own)
    if (c.action === "ADD") added.set(c.line_key, JSON.parse(c.line_json));
    else if (c.action === "OFF") off.add(c.line_key);
    else off.delete(c.line_key);
  return [...JSON.parse(type.lines_json), ...added.values()].map((l) => ({
    ...l,
    off: !l.locked && off.has(l.key),
  }));
}
export function requestChange(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, checklistChange, checkFlag),
    code = oneOf(b.type, permitCodes, "Choose the permit type"),
    type = typeOf(g, code);
  onlineOnly(b);
  check(option(g, "inspection_lines_custom"), 409, "Own lines of safety checks are switched off");
  check(type, 422, "Choose the permit type");
  check(["OFF", "ON", "ADD"].includes(b.action), 422, "Choose an action");
  const line = b.action === "ADD" ? { ...lineOf(b.line), locked: false } : null,
    name = line?.key ?? String(b.lineKey ?? ""),
    old = bookOf(g, type).find((l) => l.key === name);
  check(!old?.locked, 422, "This line is locked and stays");
  if (b.action === "ADD") check(!old, 409, "This line is there already");
  if (b.action === "OFF") check(old && !old.off, 422, "Choose a line of this checklist");
  if (b.action === "ON") check(old?.off, 422, "Choose a line that is switched off");
  return atomic(deps.db, () => {
    const id = g.s.save(changes, {
      project_id: g.projectId,
      type_code: code,
      action: b.action,
      line_key: name,
      line_json: JSON.stringify(line ?? {}),
      reason: textOf(b.reason, "Give a reason", { needed: true, most: 300 }),
    });
    sendForApproval(g, { type: checklistType, id, number: code + " " + name }, key);
    return shown(g.s.find(changes, id));
  });
}
export function decideChange(deps, { actor, params, body }, key) {
  const { row, ...g } = hseRecord(deps, actor, changes, params?.id, checkView, checkFlag);
  onlineOnly(body);
  return atomic(deps.db, () => {
    act(g, checklistType, row.id, { action: body?.action, comment: body?.comment }, key);
    return shown(g.s.find(changes, row.id));
  });
}
export function checklistSettings(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, checkView, checkFlag),
    type = typeOf(g, q?.type);
  check(type, 422, "Choose the permit type");
  return {
    type: type.code,
    lines: bookOf(g, type),
    waiting: g.s
      .all(
        "SELECT * FROM hse_checklist_changes WHERE company_id=? AND project_id=? AND type_code=? AND state='SUBMITTED' AND deleted_at IS NULL ORDER BY created_at",
        g.s.c,
        g.projectId,
        type.code,
      )
      .map(shown),
  };
}
export const checklistResolver = (deps) =>
  qaPaper(deps, {
    type: checklistType,
    table: changes,
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, checkView, checkFlag),
    right: checkView,
    flag: checkFlag,
    waiting: "SUBMITTED",
    link: (x) => `/hse/checklist-settings?id=${x.doc_id}&project=${x.project_id}`,
    approved: (g, row) =>
      g.s.save(
        changes,
        { state: "APPROVED", approved_at: instant(deps), approved_by: g.actor.userId },
        row,
      ),
    returned: (g, row, words) => g.s.save(changes, { state: "REFUSED", sent_back: words }, row),
    send: () => check(false, 409, "Ask for a new change"),
  });
export const routes = [
  ["get", "/hse/scaffolds", checkView, listScaffolds],
  ["post", "/hse/scaffolds", checkCreate, saveScaffold, 201],
  ["post", "/hse/scaffolds/:id/inspect", checkCreate, inspectScaffold, 201],
  ["get", "/hse/equipment", checkView, listEquipment],
  ["post", "/hse/equipment", checkCreate, saveEquipment, 201],
  ["post", "/hse/equipment/:id/inspect", checkCreate, inspectEquipment, 201],
  ["post", "/hse/inspections", checkCreate, inspectSite, 201],
  ["get", "/hse/checklist-settings", checkView, checklistSettings],
  ["post", "/hse/checklist-changes", checklistChange, requestChange, 201],
  ["post", "/hse/checklist-changes/:id/decide", checkView, decideChange],
];
