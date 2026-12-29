// The toolbox talks: the plan of their topics, the topic that the server suggests
// from yesterday, the talk itself with who was there, and who missed the week.
import { workerEdit, workerFlag, workerView } from "../../../shared/hse.js";
import { talkCreate, topicSources } from "../../../shared/hseWorkers.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { photosShown } from "../qa/testFiles.js";
import { may, nameOf, offlineFacts, photosOf, wholeOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import {
  firmName,
  hseRecord,
  hseScope,
  indiaDay,
  linkPhotos,
  momentOf,
  nextNumber,
  oneOf,
  partyOf,
} from "./service.js";
import { workersOf } from "./workers.js";
export const talks = "hse_toolbox_talks";
const topics = "hse_toolbox_topics";
// ---------- the topic ----------
const planned = (g, day) =>
  g.s.all(
    "SELECT * FROM hse_toolbox_topics WHERE company_id=? AND project_id=? AND day=? AND deleted_at IS NULL ORDER BY crew IS NOT NULL,created_at,rowid",
    g.s.c,
    g.projectId,
    day,
  );
// What to speak about today: the plan first, then what was seen on the day before.
export function suggestions(g, day = g.day) {
  const before = offset(day, -1),
    from = new Date(before + "T00:00:00+05:30").toISOString(),
    to = new Date(day + "T00:00:00+05:30").toISOString(),
    seen = (sql) => g.s.all(sql, g.s.c, g.projectId, from, to);
  return [
    ...planned(g, day).map((x) => ({ source: "PLAN", id: x.id, topic: x.topic, crew: x.crew, reference: null })),
    ...seen(
      "SELECT id,reference,words topic,location FROM hse_incidents WHERE company_id=? AND project_id=? AND happened_at>=? AND happened_at<? AND deleted_at IS NULL ORDER BY happened_at DESC LIMIT 5",
    ).map((x) => ({ source: "INCIDENT", crew: null, ...x })),
    ...seen(
      "SELECT id,reference,finding topic,location FROM hse_observations WHERE company_id=? AND project_id=? AND seen_at>=? AND seen_at<? AND kind IS NOT NULL AND kind<>'POSITIVE' AND deleted_at IS NULL ORDER BY seen_at DESC LIMIT 5",
    ).map((x) => ({ source: "OBSERVATION", crew: null, ...x })),
  ];
}
export function suggestTopic(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag);
  return { day: g.day, rows: suggestions(g) };
}
export function planTopic(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, workerEdit, workerFlag),
    day = dayOf(b.day, "Check the date", { needed: true });
  check(day >= g.day, 422, "Check the date");
  return atomic(deps.db, () => {
    const id = g.s.save(topics, {
      project_id: g.projectId,
      day,
      crew: textOf(b.crew, "Check the crew", { most: 80 }),
      topic: textOf(b.topic, "Write the topic", { needed: true }),
    });
    return topicView(g.s.find(topics, id));
  });
}
const topicView = (x) => ({ id: x.id, day: x.day, crew: x.crew, topic: x.topic });
// Where the topic came from: a line of the plan, or a record of this project.
const sourceTables = { PLAN: topics, OBSERVATION: "hse_observations", INCIDENT: "hse_incidents" };
function sourceOf(g, source) {
  if (!source) return {};
  const type = oneOf(source.type, topicSources, "Choose where the topic comes from"),
    row = valid(source.id) && g.s.find(sourceTables[type], source.id);
  check(row?.project_id === g.projectId, 422, "Choose where the topic comes from");
  return { source_type: type, source_id: row.id };
}
// ---------- the talk ----------
// The people by their record or by the code on their card; a code that nobody
// knows here is said with its number.
function presentOf(g, b) {
  const codes = [...new Set(listOf(b.workerCodes, "Name the workers", 300))];
  check(codes.every((c) => typeof c === "string"), 422, "Name the workers");
  const known = g.s.all(
      "SELECT id,code FROM hse_workers WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND code IN (SELECT value FROM json_each(?))",
      g.s.c,
      g.projectId,
      JSON.stringify(codes),
    ),
    missing = codes.find((c) => !known.some((w) => w.code === c)),
    ids = [...new Set([...listOf(b.workerIds, "Name the workers", 300), ...known.map((w) => w.id)])];
  check(!missing, 422, `This card is not known here: ${missing}`);
  return ids.length ? workersOf(g, ids) : [];
}
export function holdTalk(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, talkCreate, workerFlag),
    late = offlineFacts(g, b.offline),
    at = momentOf(b.heldAt, "Check the time"),
    named = presentOf(g, b),
    present = wholeOf(b.present ?? named.length, "Write how many were there", { needed: true, most: 5000 }),
    photos = photosOf(g, b.photoIds),
    { firm } = partyOf(g, { subcontractorId: b.subcontractorId }),
    source = sourceOf(g, b.source);
  // The clock of a phone may be a little ahead.
  check(Date.parse(at) <= Date.parse(instant(deps)) + 300000, 422, "Check the time");
  check(present > 0 && present >= named.length, 422, "Write how many were there");
  return atomic(deps.db, () => {
    const id = g.s.save(talks, {
      project_id: g.projectId,
      reference: nextNumber(g, "TBT", key),
      topic: textOf(b.topic, "Write the topic", { needed: true }),
      location: textOf(b.location, "Check the place"),
      crew: textOf(b.crew, "Check the crew", { most: 80 }),
      held_at: at,
      subcontractor_id: firm?.id ?? null,
      present_count: present,
      workers_json: JSON.stringify(named.map((w) => w.id)),
      photo_ids_json: JSON.stringify(photos),
      ...source,
      ...late,
    });
    linkPhotos(g, talks, id, photos);
    return talkView(g, g.s.find(talks, id));
  });
}
const talkView = (g, t) => ({
  id: t.id,
  reference: t.reference,
  topic: t.topic,
  location: t.location,
  crew: t.crew,
  party: firmName(g, t.subcontractor_id),
  heldAt: t.held_at,
  heldBy: nameOf(g.s, t.created_by),
  present: t.present_count,
  named: JSON.parse(t.workers_json).length,
  photos: JSON.parse(t.photo_ids_json).length,
  offline: !!t.entered_offline,
  source: t.source_type && {
    type: t.source_type,
    reference: t.source_type === "PLAN" ? null : (g.s.find(sourceTables[t.source_type], t.source_id)?.reference ?? null),
  },
});
export function getTalk(deps, r) {
  const { row, ...g } = hseRecord(deps, r.actor, talks, r.params?.id, workerView, workerFlag);
  return {
    ...talkView(g, row),
    workers: g.s.all(
      "SELECT code,name,trade FROM hse_workers WHERE company_id=? AND project_id=? AND id IN (SELECT value FROM json_each(?)) ORDER BY code",
      g.s.c,
      g.projectId,
      row.workers_json,
    ),
    pictures: photosShown(g, JSON.parse(row.photo_ids_json)),
  };
}
// The week from its Monday to this day.
const monday = (day) => offset(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
export function listTalks(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag),
    { size, skip } = pageOf(q),
    rows = g.s.all(
      "SELECT *,count(*) OVER() total FROM hse_toolbox_talks WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY held_at DESC,rowid DESC LIMIT ? OFFSET ?",
      g.s.c,
      g.projectId,
      size,
      skip,
    );
  return {
    day: g.day,
    rows: rows.map((t) => ({ ...talkView(g, t), today: indiaDay(t.held_at) === g.day })),
    total: rows[0]?.total ?? 0,
    size,
    plan: g.s
      .all(
        "SELECT * FROM hse_toolbox_topics WHERE company_id=? AND project_id=? AND day>=? AND deleted_at IS NULL ORDER BY day,created_at LIMIT 30",
        g.s.c,
        g.projectId,
        g.day,
      )
      .map(topicView),
    can: { hold: may(g, talkCreate), plan: may(g, workerEdit) },
  };
}
// Who was let in at the gate this week and is named in none of its talks. A talk
// with only a head count names nobody, so its number is said too.
export function absentees(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag),
    { size, skip } = pageOf(q),
    from = monday(g.day),
    start = new Date(from + "T00:00:00+05:30").toISOString(),
    rows = g.s.all(
      `WITH held AS (SELECT DISTINCT j.value id FROM hse_toolbox_talks t,json_each(t.workers_json) j
         WHERE t.company_id=? AND t.project_id=? AND t.held_at>=? AND t.deleted_at IS NULL)
       SELECT w.id,w.code,w.name,w.trade,w.subcontractor_id,count(DISTINCT x.day) days,count(*) OVER() total
       FROM hse_gate_scans x JOIN hse_workers w ON w.id=x.worker_id
       WHERE x.company_id=? AND x.project_id=? AND x.day BETWEEN ? AND ? AND x.result='ALLOWED' AND x.deleted_at IS NULL
         AND w.state='ACTIVE' AND w.id NOT IN (SELECT id FROM held)
       GROUP BY w.id ORDER BY w.code LIMIT ? OFFSET ?`,
      g.s.c,
      g.projectId,
      start,
      g.s.c,
      g.projectId,
      from,
      g.day,
      size,
      skip,
    );
  return {
    from,
    to: g.day,
    rows: rows.map((w) => ({ id: w.id, code: w.code, name: w.name, trade: w.trade, party: firmName(g, w.subcontractor_id), days: w.days })),
    total: rows[0]?.total ?? 0,
    size,
    unnamed: g.s.one(
      "SELECT count(*) n FROM hse_toolbox_talks WHERE company_id=? AND project_id=? AND held_at>=? AND workers_json='[]' AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      start,
    ).n,
  };
}
export const routes = [
  ["get", "/hse/toolbox-talks", workerView, listTalks],
  ["post", "/hse/toolbox-talks", talkCreate, holdTalk, 201],
  ["get", "/hse/toolbox-talks/suggest", workerView, suggestTopic],
  ["get", "/hse/toolbox-talks/absent", workerView, absentees],
  ["get", "/hse/toolbox-talks/:id", workerView, getTalk],
  ["post", "/hse/toolbox-topics", workerEdit, planTopic, 201],
];
