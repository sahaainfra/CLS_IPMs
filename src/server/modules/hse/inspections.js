// Safety inspections: the types that a site follows, what is due, the inspection
// itself line by line, also without signal, and the observation that a No raises in
// the same step. An inspection of a scaffold sets its tag.
import {
  checkCreate,
  checkFlag,
  checkView,
  observationCreate,
  observationView,
  penaltyFlag,
  rulesEdit,
  slaHours,
} from "../../../shared/hse.js";
import { inLimits, lineAnswers, nextDue } from "../../../shared/hseChecks.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { photosShown } from "../qa/testFiles.js";
import { may, nameOf, offlineFacts, photosOf } from "../site/service.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { listAt, listNow, schedulesOf } from "./checklistSettings.js";
import { equipment, liftingMachines, scaffolds, scaffoldView } from "./checks.js";
import { option } from "./options.js";
import { rulesIn } from "./penaltyRules.js";
import { dateWords, firmName, hseProjects, hseRecord, hseScope, indiaDay, linkPhotos, momentOf, nearSite } from "./service.js";
import { observationRow, raise } from "./violations.js";
const inspections = "hse_inspections";
// ---------- what is inspected, and when ----------
// Each thing that a type looks at: { id, tag, location, last, due }. Without a last
// inspection it is due today, a new piece of equipment a month after it came.
function thingsOf(g, schedule) {
  const last = new Map(
      g.s
        .all(
          "SELECT coalesce(machine_id,'') thing,max(done_at) at FROM hse_inspections WHERE company_id=? AND project_id=? AND schedule_id=? AND deleted_at IS NULL GROUP BY 1",
          g.s.c,
          g.projectId,
          schedule.id,
        )
        .map((x) => [x.thing, indiaDay(x.at)]),
    ),
    dated = (id) => {
      const day = last.get(id) ?? null;
      return { last: day, due: day ? nextDue(day, schedule.every) : g.day };
    };
  if (schedule.subject === "SITE") return [{ id: null, tag: null, location: null, ...dated("") }];
  if (schedule.subject === "MACHINE")
    return liftingMachines(g).map((m) => ({ id: m.id, tag: m.tag, location: m.name, ...dated(m.id) }));
  if (schedule.subject === "SCAFFOLD")
    return option(g, "scaffold_tags").on
      ? g.s
          .all(
            "SELECT * FROM hse_scaffolds WHERE company_id=? AND project_id=? AND removed=0 AND deleted_at IS NULL ORDER BY tag LIMIT 500",
            g.s.c,
            g.projectId,
          )
          .map((x) => ({
            id: x.id,
            tag: x.tag,
            location: x.location,
            last: x.inspected_at ? indiaDay(x.inspected_at) : null,
            due: x.passed ? x.green_until : g.day,
            red: !scaffoldView(g, x).green,
          }))
      : [];
  return g.s
    .all(
      `SELECT * FROM hse_equipment WHERE company_id=? AND project_id=? AND kind${schedule.subject === "EXTINGUISHER" ? "=" : "<>"}'EXTINGUISHER' AND deleted_at IS NULL ORDER BY tag LIMIT 500`,
      g.s.c,
      g.projectId,
    )
    .map((x) => ({
      id: x.id,
      tag: x.tag,
      location: x.location,
      last: x.checked_on,
      due: nextDue(x.checked_on ?? indiaDay(x.created_at), schedule.every),
      over: x.expires_on < g.day,
      subcontractorId: x.subcontractor_id,
    }));
}
// Every inspection of a site with its next day, the oldest first.
export const inspectionsDue = (g) =>
  schedulesOf(g)
    .flatMap((schedule) =>
      thingsOf(g, schedule).map((x) => ({
        ...x,
        code: schedule.code,
        title: schedule.title,
        subject: schedule.subject,
        late: x.due < g.day,
        now: x.due <= g.day,
      })),
    )
    .sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title) || (a.tag ?? "").localeCompare(b.tag ?? ""));
// ---------- the form ----------
// What a line shows beside its text: the scaffolds with a red tag, or the equipment
// whose time is over.
function factsOf(g, shows) {
  if (shows === "SCAFFOLD")
    return option(g, "scaffold_tags").on
      ? g.s
          .all(
            "SELECT * FROM hse_scaffolds WHERE company_id=? AND project_id=? AND removed=0 AND (passed=0 OR green_until<?) AND deleted_at IS NULL ORDER BY tag LIMIT 20",
            g.s.c,
            g.projectId,
            g.day,
          )
          .map((x) => ({ tag: x.tag, location: x.location, why: scaffoldView(g, x).why }))
      : [];
  if (shows === "EXTINGUISHER" || shows === "EQUIPMENT")
    return g.s
      .all(
        `SELECT * FROM hse_equipment WHERE company_id=? AND project_id=? AND expires_on<? ${shows === "EXTINGUISHER" ? "AND kind='EXTINGUISHER'" : ""} AND deleted_at IS NULL ORDER BY tag LIMIT 20`,
        g.s.c,
        g.projectId,
        g.day,
      )
      .map((x) => ({ tag: x.tag, location: x.location, why: "Its time ended on " + dateWords(x.expires_on) }));
  return [];
}
// The parties at the work with their orders and the parts of the work they have, the
// rules of the penalty schedule, and how often each party broke each rule within the
// days of the option. A phone keeps it for an entry without signal.
const ruleWords = (r) => ({ code: r.code, words: r.words, te: r.words_te, unit: r.unit });
export function partiesOf(g) {
  const orders = g.s.all(
      `SELECT o.id,o.reference,o.subcontractor_id,f.partner_id,c.name,
         (SELECT group_concat(DISTINCT i.wbs_code) FROM ctr_work_order_items i WHERE i.work_order_id=o.id AND i.deleted_at IS NULL) wbs
       FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE o.company_id=? AND o.project_id=? AND o.state='APPROVED' AND o.deleted_at IS NULL ORDER BY c.name,o.reference LIMIT 200`,
      g.s.c,
      g.projectId,
    ),
    priced = isEnabled(g.deps.db, penaltyFlag, g.deps.config.mode, g.actor.companyId),
    rules = priced ? rulesIn(g) : [],
    // What the table of an order says itself: other words of a rule, or one of its own.
    tables = priced
      ? g.s.all(
          "SELECT work_order_id,code,words,words_te,unit FROM hse_penalty_rules WHERE company_id=? AND project_id=? AND work_order_id IS NOT NULL AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
          g.s.c,
          g.projectId,
        )
      : [],
    { days } = option(g, "warning_stages"),
    broken = g.s.all(
      "SELECT responsible_id partner,rule_code rule,count(*) n FROM hse_observations WHERE company_id=? AND project_id=? AND rule_code IS NOT NULL AND day>? AND day<=? AND deleted_at IS NULL GROUP BY 1,2",
      g.s.c,
      g.projectId,
      offset(g.day, -days),
      g.day,
    );
  return {
    parties: orders.map((o) => ({
      workOrderId: o.id,
      reference: o.reference,
      name: o.name,
      wbs: o.wbs?.split(",") ?? [],
      // { "R-01": 2 }: twice already, so the next one is the third.
      broken: Object.fromEntries(broken.filter((x) => x.partner === o.partner_id).map((x) => [x.rule, x.n])),
      subcontractorId: o.subcontractor_id,
      rules: tables.filter((x) => x.work_order_id === o.id).map(ruleWords),
    })),
    rules: rules.map(ruleWords),
    // Who may be named with a broken rule.
    workers: g.s
      .all("SELECT id,code,name,subcontractor_id FROM hse_workers WHERE company_id=? AND project_id=? AND state='ACTIVE' AND subcontractor_id IS NOT NULL AND deleted_at IS NULL ORDER BY code LIMIT 2000", g.s.c, g.projectId)
      .map((w) => ({ id: w.id, code: w.code, name: w.name, subcontractorId: w.subcontractor_id })),
    // The places of the work: those of the running orders.
    places: g.s.all(
      `SELECT DISTINCT w.code,w.name FROM proj_wbs w JOIN ctr_work_order_items i ON i.wbs_code=w.code AND i.project_id=w.project_id AND i.company_id=w.company_id AND i.deleted_at IS NULL
         JOIN ctr_work_orders o ON o.id=i.work_order_id AND o.state='APPROVED' AND o.deleted_at IS NULL
       WHERE w.company_id=? AND w.project_id=? AND w.deleted_at IS NULL ORDER BY w.code LIMIT 300`,
      g.s.c,
      g.projectId,
    ),
    sla: slaHours,
    days,
  };
}
export function observationForm(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, observationCreate, checkFlag);
  return {
    projectId: g.projectId,
    day: g.day,
    ...partiesOf(g),
    permits: g.s
      .all(
        "SELECT id,reference,title,location FROM hse_permits WHERE company_id=? AND project_id=? AND state='APPROVED' AND valid_from<=? AND valid_to>? AND deleted_at IS NULL ORDER BY reference LIMIT 100",
        g.s.c,
        g.projectId,
        instant(deps),
        instant(deps),
      ),
    equipment: q.equipment
      ? (g.s
          .all("SELECT id,tag,location,subcontractor_id,expires_on FROM hse_equipment WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL", g.s.c, g.projectId, String(q.equipment))
          .map((x) => ({ id: x.id, tag: x.tag, location: x.location, subcontractorId: x.subcontractor_id, expiresOn: x.expires_on, over: x.expires_on < g.day }))[0] ?? null)
      : null,
  };
}
// Everything that an inspection of this site needs, in one answer: the phone keeps it
// while the page is open, so that the next one starts without signal too.
export function inspectionForm(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, checkCreate, checkFlag),
    facts = new Map(),
    of = (shows) => facts.get(shows) ?? facts.set(shows, factsOf(g, shows)).get(shows);
  return {
    projectId: g.projectId,
    day: g.day,
    ...partiesOf(g),
    schedules: schedulesOf(g).map((x) => {
      const { version, lines } = listNow(g, x);
      return {
        code: x.code,
        title: x.title,
        every: x.every,
        subject: x.subject,
        version,
        lines: lines.map((l) => ({ ...l, facts: l.shows ? of(l.shows) : [] })),
        things: thingsOf(g, x),
      };
    }),
  };
}
// ---------- the inspection ----------
// One line: yes, no or not applicable. A value outside its limit is a No, and a photo
// line is a Yes only with its photo.
function answered(g, l, row) {
  check(row, 422, "Answer every line");
  const asked = row.answer,
    value = l.kind === "VALUE" && asked !== "NA",
    milli = value ? row.valueMilli : null,
    photos = photosOf(g, row.photoIds);
  check(Object.hasOwn(lineAnswers, asked ?? ""), 422, "Answer every line");
  check(!value || Number.isSafeInteger(milli), 422, "Enter the value");
  const answer = value && !inLimits(l, milli) ? "NO" : asked;
  check(l.kind !== "PHOTO" || answer !== "YES" || photos.length, 422, "Add a photo");
  check(answer === "NO" || !row.observation, 422, "Only a No raises an observation");
  return {
    key: l.key,
    text: l.text,
    te: l.te ?? null,
    answer,
    ...(value && { valueMilli: milli, unit: l.unit }),
    note: textOf(row.note, "The remark is too long", { most: 500 }),
    photoIds: photos,
  };
}
const subjectTables = { SCAFFOLD: scaffolds, EXTINGUISHER: equipment, EQUIPMENT: equipment, MACHINE: "plant_machines" };
// The type of an inspection: the one that is named, else the one for this thing.
function typeFor(g, code, thing, table) {
  const fits = (x) => (subjectTables[x.subject] ?? null) === table && (table !== equipment || (x.subject === "EXTINGUISHER") === (thing.kind === "EXTINGUISHER")),
    found = schedulesOf(g).find((x) => fits(x) && (!code || x.code === code));
  check(found, 422, code ? "Choose the inspection" : "The Safety Manager adds this inspection with its lines first");
  return found;
}
function inspect(g, schedule, thing, b, key) {
  const { deps } = g,
    late = offlineFacts(g, b.offline),
    at = late.made_at ?? instant(deps),
    day = indiaDay(at),
    started = b.startedAt ? momentOf(b.startedAt, "Check the time") : at;
  check(started <= at, 422, "Check the time");
  const { version, lines } = listAt(g, schedule, b.listVersion, started, !!late.entered_offline),
    sent = new Map(listOf(b.rows, "Answer every line", 100).map((r) => [r?.key, r])),
    answers = lines.map((l) => ({ ...answered(g, l, sent.get(l.key)), stop: l.stop })),
    photos = photosOf(g, b.photoIds),
    place = b.place ?? null,
    metres = nearSite(g, place, option(g, "geo_check_m")),
    passed = answers.every((a) => a.answer !== "NO"),
    isScaffold = schedule.subject === "SCAFFOLD",
    isEquipment = subjectTables[schedule.subject] === equipment;
  check(answers.some((a) => a.answer !== "NA"), 422, "Answer at least one line with Yes or No");
  return atomic(deps.db, () => {
    const location = thing?.location ?? textOf(b.location, "Name the place", { most: 200 }) ?? thing?.name ?? "Whole site",
      id = g.s.save(inspections, {
        project_id: g.projectId,
        kind: isScaffold ? "SCAFFOLD" : isEquipment ? "EQUIPMENT" : "SITE",
        schedule_id: schedule.id,
        list_version: version,
        scaffold_id: isScaffold ? thing.id : null,
        equipment_id: isEquipment ? thing.id : null,
        machine_id: schedule.subject === "MACHINE" ? thing.id : null,
        location,
        started_at: started,
        done_at: at,
        passed: Number(passed),
        answers_json: JSON.stringify(answers),
        remark: textOf(b.remark, "The remark is too long", { most: 500 }),
        photo_ids_json: JSON.stringify(photos),
        geo_distance_m: metres,
        ...late,
      });
    linkPhotos(g, inspections, id, photos);
    for (const a of answers) {
      const o = sent.get(a.key).observation;
      if (!o) {
        linkPhotos(g, inspections, id, a.photoIds);
        continue;
      }
      check(may(g, observationCreate), 403, "Safety access denied");
      // The photos of the line become the photos of the observation.
      raise(
        g,
        {
          kind: o.kind ?? "UNSAFE_CONDITION",
          severity: o.severity,
          finding: o.finding ?? a.text,
          location: o.location ?? location,
          actionNeeded: o.actionNeeded,
          workOrderId: o.workOrderId,
          subcontractorId: o.workOrderId ? undefined : o.subcontractorId,
          ruleCode: o.ruleCode,
          persons: o.persons,
          wbsCode: o.wbsCode,
          dueAt: o.dueAt,
          ...(isEquipment && { equipmentId: thing.id }),
          photoIds: a.photoIds,
          seenAt: at,
          place,
        },
        late,
        key + ":" + a.key,
        { inspection_id: id, line_key: a.key },
      );
    }
    // An older entry that comes late never covers a newer inspection.
    if (isScaffold && !(thing.inspected_at > at))
      g.s.save(
        scaffolds,
        {
          inspected_at: at,
          passed: Number(passed),
          green_until: passed ? offset(day, option(g, "scaffold_tags").days) : day,
        },
        thing,
      );
    if (isEquipment && !(thing.checked_on > day)) g.s.save(equipment, { checked_on: day }, thing);
    if (isEquipment) raiseExpired(g, g.s.find(equipment, thing.id), key);
    return inspectionPage(g, g.s.find(inspections, id));
  });
}
// From the list: the type, and the thing where the type has one.
export function saveInspection(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, checkCreate, checkFlag),
    schedule = schedulesOf(g).find((x) => x.code === b.type),
    table = schedule && subjectTables[schedule.subject];
  check(schedule, 422, "Choose the inspection");
  const thing = table ? g.s.find(table, String(b.thingId ?? "")) : null;
  check(!table || thing?.project_id === g.projectId, 422, "Choose what is inspected");
  check(!thing?.removed, 409, "This scaffold is taken down");
  return inspect(g, typeFor(g, schedule.code, thing, table ?? null), thing, b, key);
}
const inspectThing = (table) => (deps, { actor, params, body: b }, key) => {
  const { row, ...g } = hseRecord(deps, actor, table, params?.id, checkCreate, checkFlag);
  check(!row.removed, 409, "This scaffold is taken down");
  return inspect(g, typeFor(g, null, row, table), row, b ?? {}, key);
};
export const inspectScaffold = inspectThing(scaffolds),
  inspectEquipment = inspectThing(equipment);
// ---------- equipment whose time is over ----------
// An observation against the party of that area, once for each end of its time.
export function raiseExpired(g, row, key) {
  if (row.expires_on >= g.day) return null;
  if (
    g.s.one(
      "SELECT 1 FROM hse_observations WHERE company_id=? AND equipment_id=? AND day>? AND deleted_at IS NULL",
      g.s.c,
      row.id,
      row.expires_on,
    )
  )
    return null;
  const { deps } = g,
    at = instant(deps);
  return raise(
    // The register knows the place; nobody stands there with a phone.
    { ...g, unplaced: true },
    {
      kind: "UNSAFE_CONDITION",
      severity: "HIGH",
      finding: `${row.tag}: its time ended on ${dateWords(row.expires_on)}`,
      location: row.location,
      subcontractorId: row.subcontractor_id ?? undefined,
      equipmentId: row.id,
      seenAt: at,
    },
    {},
    key + ":expired:" + row.id,
  );
}
// Once a day the server looks at the registers. The Safety Engineer of the site gets
// the observation on My work like any other.
const looked = new WeakMap();
export function scheduledSafety(deps) {
  const day = today(deps);
  if (looked.get(deps.db) === day) return;
  for (const x of deps.db
    .prepare("SELECT * FROM hse_equipment WHERE expires_on<? AND deleted_at IS NULL ORDER BY company_id,project_id,tag")
    .all(day)) {
    if (!isEnabled(deps.db, checkFlag, deps.config.mode, x.company_id)) continue;
    // The server itself, with no more than what this one record needs.
    const actor = { companyId: x.company_id, userId: "scheduler", roles: [{ code: "HSEE", projectId: x.project_id }] },
      s = store(deps, actor);
    atomic(deps.db, () => raiseExpired({ deps, actor, s, projectId: x.project_id, day }, x, "safety-" + day));
  }
  looked.set(deps.db, day);
}
// ---------- reading ----------
const resultOf = (a) => a.answer ?? (a.ok ? "YES" : "NO");
const rowView = (g, x) => ({
  id: x.id,
  title: x.title ?? "Inspection",
  tag: x.tag,
  location: x.location,
  doneAt: x.done_at,
  by: nameOf(g.s, x.created_by),
  passed: !!x.passed,
  noes: JSON.parse(x.answers_json).filter((a) => resultOf(a) === "NO").length,
  lines: JSON.parse(x.answers_json).length,
  offline: !!x.entered_offline,
});
const joined = `SELECT i.*,s.title,s.code,coalesce(c.tag,e.tag,m.site_tag) tag,count(*) OVER() total FROM hse_inspections i
  LEFT JOIN hse_inspection_schedules s ON s.id=i.schedule_id LEFT JOIN hse_scaffolds c ON c.id=i.scaffold_id
  LEFT JOIN hse_equipment e ON e.id=i.equipment_id LEFT JOIN plant_machines m ON m.id=i.machine_id
  WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL`;
export function listInspections(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, checkView, checkFlag),
    { size, skip } = pageOf({ size: 20, ...q }),
    from = dayOf(q.from, "Check the date"),
    type = q.type || null,
    rows = g.s.all(
      joined + " AND (? IS NULL OR s.code=?) AND (? IS NULL OR i.done_at>=?) ORDER BY i.done_at DESC,i.rowid DESC LIMIT ? OFFSET ?",
      g.s.c,
      g.projectId,
      type,
      type,
      from,
      from && offset(from, -1) + "T18:30:00.000Z",
      size,
      skip,
    );
  return {
    day: g.day,
    due: inspectionsDue(g),
    types: schedulesOf(g, true).map((x) => ({ id: x.id, version: x.version, projectId: x.project_id, code: x.code, title: x.title, every: x.every, subject: x.subject, inUse: !!x.in_use })),
    rows: rows.map((x) => rowView(g, x)),
    total: rows[0]?.total ?? 0,
    size,
    can: { inspect: may(g, checkCreate), types: may(g, rulesEdit) },
  };
}
export function inspectionPage(g, row) {
  const x = g.s.one(joined + " AND i.id=?", g.s.c, g.projectId, row.id),
    seen = can(g.actor, observationView, { projectId: g.projectId })
      ? g.s.all(
          "SELECT * FROM hse_observations WHERE company_id=? AND inspection_id=? AND deleted_at IS NULL ORDER BY reference",
          g.s.c,
          row.id,
        )
      : [];
  return {
    ...rowView(g, x),
    projectId: g.projectId,
    type: x.code,
    listVersion: x.list_version,
    remark: x.remark,
    metres: x.geo_distance_m,
    startedAt: x.started_at,
    pictures: photosShown(g, JSON.parse(x.photo_ids_json)),
    answers: JSON.parse(x.answers_json).map(({ photoIds = [], ...a }) => ({
      ...a,
      answer: resultOf(a),
      pictures: photosShown(g, photoIds),
      observation: seen.find((o) => o.line_key === a.key && a.key) ? observationRow(g, seen.find((o) => o.line_key === a.key)) : null,
    })),
  };
}
export const getInspection = (deps, { actor, params }) => {
  const { row, ...g } = hseRecord(deps, actor, inspections, params?.id, checkView, checkFlag);
  return inspectionPage(g, row);
};
// The sites of this person, for the pages under "Both projects".
const sites = (deps, { actor }) => ({ projects: hseProjects(deps, actor, null, observationView, checkFlag) });
export const routes = [
  ["get", "/hse/check-sites", observationView, sites],
  ["get", "/hse/inspections", checkView, listInspections],
  ["get", "/hse/inspections/form", checkCreate, inspectionForm],
  ["post", "/hse/inspections", checkCreate, saveInspection, 201],
  ["get", "/hse/inspections/:id", checkView, getInspection],
  ["post", "/hse/scaffolds/:id/inspect", checkCreate, inspectScaffold, 201],
  ["post", "/hse/equipment/:id/inspect", checkCreate, inspectEquipment, 201],
  ["get", "/hse/observations/form", observationCreate, observationForm],
];
