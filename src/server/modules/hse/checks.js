// The registers of the safety checks: scaffolds with their tag, the safety equipment
// with its expiry, and the papers of cranes and lifting machines. A tag and an expiry
// are worked out at every read and never saved. inspections.js makes the inspections.
import {
  checkCreate,
  checkFlag,
  checkView,
  equipmentKinds,
} from "../../../shared/hse.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { may } from "../site/service.js";
import { atomic } from "../updates/store.js";
import { option } from "./options.js";
import { dateWords, firmName, hseRecord, hseScope, oneOf, onlineOnly, partyOf, shown } from "./service.js";
import { nextDue } from "../../../shared/hseChecks.js";
export const scaffolds = "hse_scaffolds",
  equipment = "hse_equipment";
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
export const equipmentView = (g, row) => ({
  ...shown(row),
  over: row.expires_on < g.day,
  party: firmName(g, row.subcontractor_id),
  // Every month from its last check, or from the day it was written down.
  checkDue: nextDue(row.checked_on ?? row.created_at.slice(0, 10), "MONTH"),
});
// A scaffold that is taken down keeps its record and is never inspected again.
export function removeScaffold(deps, { actor, params, body: b }) {
  const { row, ...g } = hseRecord(deps, actor, scaffolds, params?.id, checkCreate, checkFlag);
  onlineOnly(b);
  check(!row.removed, 409, "This scaffold is taken down");
  return atomic(deps.db, () => {
    g.s.save(scaffolds, { removed: 1 }, row);
    return scaffoldView(g, g.s.find(scaffolds, row.id));
  });
}
// Refilled or replaced: the new end of its time.
export function renewEquipment(deps, { actor, params, body: b }) {
  const { row, ...g } = hseRecord(deps, actor, equipment, params?.id, checkCreate, checkFlag),
    end = dayOf(b?.expiresOn, "Check the date", { needed: true });
  onlineOnly(b);
  check(end > g.day && end > row.expires_on, 422, "The new date is later than the old one and than today");
  return atomic(deps.db, () => {
    g.s.save(equipment, { expires_on: end }, row);
    return equipmentView(g, g.s.find(equipment, row.id));
  });
}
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
    can: { edit: may(g, checkCreate) },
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
// The lifting machines at the site: marked so in Plant & Machinery, or of a type that
// needs a load test there.
export const liftingMachines = (g) =>
  g.s.all(
    `SELECT m.id,m.site_tag tag,m.name,p.operator_name operator,p.licence,p.licence_end FROM plant_machines m
       LEFT JOIN plant_profiles p ON p.machine_id=m.id AND p.company_id=m.company_id AND p.deleted_at IS NULL
       LEFT JOIN plant_machine_units u ON u.id=m.id AND u.company_id=m.company_id AND u.deleted_at IS NULL
       LEFT JOIN mdm_items i ON i.id=u.class_item_id AND i.company_id=m.company_id
     WHERE m.company_id=? AND m.project_id=? AND m.on_site=1 AND m.deleted_at IS NULL
       AND coalesce(m.lifting,(SELECT max(r.required) FROM plant_paper_rules r WHERE r.machine_type=i.machine_type AND r.paper_type='LOAD_TEST' AND (r.company_id IS NULL OR r.company_id=m.company_id) AND r.deleted_at IS NULL),0)=1
     ORDER BY m.site_tag LIMIT 200`,
    g.s.c,
    g.projectId,
  );
const paperEnd = (g, id, type) =>
  g.s.one(
    "SELECT max(valid_to) valid_to FROM plant_documents WHERE company_id=? AND machine_id=? AND type=? AND current_paper=1 AND deleted_at IS NULL",
    g.s.c,
    id,
    type,
  ).valid_to;
// Every lifting machine with its papers and their end.
export function liftingRows(g) {
  const alert = (end) => (!end ? "MISSING" : end < g.day ? "OVER" : end <= nextDue(g.day, "MONTH") ? "SOON" : null);
  return liftingMachines(g).map((m) => ({
    id: m.id,
    tag: m.tag,
    name: m.name,
    operator: m.operator,
    papers: [
      ...Object.keys(liftingPapers).map((type) => [type, paperEnd(g, m.id, type)]),
      ["OPERATOR_LICENCE", m.licence ? m.licence_end : null],
    ].map(([type, end]) => ({ type, validTo: end ?? null, alert: alert(end) })),
  }));
}
export function listLifting(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, checkView, checkFlag);
  return { on: !!option(g, "lifting_certificates"), rows: liftingRows(g) };
}
const liftingPapers = { LOAD_TEST: "load test", THIRD_PARTY_INSPECTION: "third-party inspection" };
// The load test, the third-party inspection and the operator's licence of a crane,
// from the papers of Plant & Machinery. A paper that waits for its approval does not count.
export function machineFaults(g, ids, day) {
  if (!option(g, "lifting_certificates")) return [];
  return ids.flatMap((id) => {
    const m = g.s.find("plant_machines", id),
      { licence_end: licence } =
        g.s.one("SELECT licence_end FROM plant_profiles WHERE company_id=? AND machine_id=? AND deleted_at IS NULL", g.s.c, id) ?? {};
    return [
      ...Object.entries(liftingPapers).flatMap(([type, words]) => {
        const end = paperEnd(g, id, type);
        return !end
          ? [`${m.site_tag}: no ${words} in the papers of the machine`]
          : end < day
            ? [`${m.site_tag}: the ${words} ended on ${dateWords(end)}`]
            : [];
      }),
      ...(licence && licence < day ? [`${m.site_tag}: the licence of the operator ended on ${dateWords(licence)}`] : []),
    ];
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
export const routes = [
  ["get", "/hse/scaffolds", checkView, listScaffolds],
  ["post", "/hse/scaffolds", checkCreate, saveScaffold, 201],
  ["post", "/hse/scaffolds/:id/remove", checkCreate, removeScaffold],
  ["get", "/hse/equipment", checkView, listEquipment],
  ["post", "/hse/equipment", checkCreate, saveEquipment, 201],
  ["post", "/hse/equipment/:id/renew", checkCreate, renewEquipment],
  ["get", "/hse/lifting-machines", checkView, listLifting],
];
