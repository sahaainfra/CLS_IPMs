// What the permits allowed on a day: for the daily labour, the measurement, the crane and the
// pour. The gates of the work desk ask for this moment (permitGate.js); these ask for the
// hours of a whole day, also when the permit is closed by now. Nothing switches them off.
import { permitCodes } from "../../../shared/hse.js";
import { midnight } from "../qa/service.js";
import { offset, store, today } from "../updates/store.js";
import { liftingMachines } from "./checks.js";
import { permitNeeds } from "./needs.js";
import { isGated, typeOf } from "./permitTypes.js";
import { dateWords, logGate, placeKey, refuse } from "./service.js";
// A man-day is eight hours.
const fullDay = 480,
  minute = 60000,
  later = (...list) => list.filter(Boolean).sort().at(-1),
  sooner = (...list) => list.filter(Boolean).sort()[0];
export const typeWords = (codes) => codes.map((c) => permitCodes[c].toLowerCase()).join(", ");
// The times in which a permit let the work go on, inside from..to. It begins with the last
// signature, and ends when it is handed back or suspended.
export function spansOf(p, from, to) {
  let spans = [
    [
      later(from, p.valid_from, p.authorised_at ?? p.issued_at),
      sooner(to, p.valid_to, p.handed_back_at, p.suspended_at),
    ],
  ];
  for (const stop of JSON.parse(p.stops_json))
    spans = spans.flatMap(([a, b]) => [
      [a, sooner(b, stop.from)],
      [later(a, stop.to), b],
    ]);
  return spans.filter(([a, b]) => a < b);
}
// The minutes of these spans, each minute once.
function minutesOf(spans) {
  let end = "",
    n = 0;
  for (const [a, b] of [...spans].sort((x, y) => x[0].localeCompare(y[0]))) {
    const start = later(a, end);
    if (start < b) n += (Date.parse(b) - Date.parse(start)) / minute;
    end = later(end, b);
  }
  return Math.floor(n);
}
export const signed = "state IN ('APPROVED','SUSPENDED','HANDED_BACK','CLOSED')";
// The permits of this work between two moments: asked for from it, or at its place. Labour
// that names an activity only has no place; for it the permits of the activity count.
const permitsOf = (g, work, types, from, to) =>
  g.s.all(
    `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND ${signed} AND valid_from<? AND valid_to>? AND deleted_at IS NULL
       AND type_code IN (SELECT value FROM json_each(?)) AND (work_item_id=? OR (activity_id IS NOT NULL AND activity_id=?) OR location_key=?) ORDER BY valid_from`,
    g.s.c,
    g.projectId,
    to,
    from,
    JSON.stringify(types),
    work.workItemId ?? "",
    (!work.workItemId && !work.location && work.activityId) || "",
    placeKey(work.location ?? ""),
  );
// The high-risk types that a work needed on a day. Work that was done before its first HIRA
// was approved is judged by nobody afterwards. A crane that only serves the work is held at
// its own log (stopLift): a lifting permit counts here where the work item names the crane.
function neededOn(g, work, day) {
  const { types, why, hiraRow } = permitNeeds(g, work),
    first =
      hiraRow &&
      g.s.one(
        "SELECT min(approved_at) at FROM hse_hira WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        hiraRow.reference,
      ).at;
  return types.filter(
    (code) =>
      isGated(code) &&
      (code !== "LFT" || why.find((x) => x.code === code).by === "MACHINE") &&
      (why.find((x) => x.code === code).by !== "HIRA" || first < midnight(offset(day, 1))),
  );
}
// missing: the types without any hour under a permit on this day, or from day to last. roomMilli: the man-days
// that the workers named on the permits could do in their hours; null means no limit.
export function dayCover(g, work, day, last = day) {
  const needed = neededOn(g, work, last);
  if (!needed.length) return { needed, missing: [], roomMilli: null };
  const from = midnight(day),
    to = midnight(offset(last, 1)),
    rows = permitsOf(g, work, needed, from, to).map((p) => ({ p, spans: spansOf(p, from, to) })),
    of = (code) => rows.filter((x) => x.p.type_code === code && x.spans.length),
    missing = needed.filter((code) => !of(code).length),
    room = (code) => {
      const byWorker = new Map();
      for (const { p, spans } of of(code))
        for (const { worker_id: id } of g.s.all(
          "SELECT worker_id FROM hse_permit_workers WHERE company_id=? AND permit_id=? AND state='NAMED' AND deleted_at IS NULL",
          g.s.c,
          p.id,
        ))
          byWorker.set(id, [...(byWorker.get(id) ?? []), ...spans]);
      return [...byWorker.values()].reduce((n, list) => n + Math.round((Math.min(fullDay, minutesOf(list)) * 1000) / fullDay), 0);
    };
  return { needed, missing, roomMilli: missing.length ? 0 : Math.min(...needed.map(room)) };
}
export const heldWords = (missing, day, last = day) =>
  `No active permit for ${typeWords(missing)} on ${[...new Set([day, last])].map(dateWords).join(" – ")}`;
// ---------- daily labour ----------
// The man-days of a gang that no permit covers: they are neither work nor idle time, they
// are held for a permit. Every line takes from the same room, in the order of the paper.
export function holdLabour(g, lines, day) {
  const room = new Map(),
    left = (part) => {
      const id = part.workItemId ?? part.activityId;
      if (!room.has(id)) {
        const item = part.workItemId ? g.s.find("site_work_items", part.workItemId) : null,
          work = { item, workItemId: item?.id, activityId: part.activityId, wbsCode: part.wbsCode, location: item?.location },
          cover = dayCover(g, work, day);
        room.set(id, { ...cover, left: cover.roomMilli, work });
      }
      return room.get(id);
    };
  for (const line of lines) {
    const parts = JSON.parse(line.split_json).map(({ heldMilli: _, heldTypes: __, ...part }) => {
      if (!part.workItemId && !part.activityId) return part;
      const at = left(part);
      if (at.left === null) return part;
      const held = Math.max(0, part.manDaysMilli - at.left);
      at.left -= part.manDaysMilli - held;
      return held ? { ...part, heldMilli: held, heldTypes: at.missing.length ? at.missing : at.needed } : part;
    });
    line.split_json = JSON.stringify(parts);
  }
  return lines;
}
// Each work of a labour paper that was held stands once in the log of the gates.
export function logLabour(g, lines, day) {
  for (const part of lines.flatMap((l) => JSON.parse(l.split_json)).filter((p) => p.heldMilli)) {
    const reason = `Labour held for a permit: ${typeWords(part.heldTypes)}, ${dateWords(day)}`,
      item = part.workItemId ? g.s.find("site_work_items", part.workItemId) : null;
    if (
      !g.s.one(
        "SELECT 1 FROM hse_gate_log WHERE company_id=? AND project_id=? AND gate='LABOUR' AND reason=? AND coalesce(work_item_id,'')=? LIMIT 1",
        g.s.c,
        g.projectId,
        reason,
        item?.id ?? "",
      )
    )
      logGate(g, "LABOUR", { type: part.heldTypes[0], workItemId: item?.id, location: item?.location, reason });
  }
}
// The man-days that were held on a day, on the papers that count.
export const heldOn = (g, day) =>
  g.s.one(
    `SELECT coalesce(sum(json_extract(p.value,'$.heldMilli')),0) n FROM site_daily_labour_lines l JOIN site_daily_labour h ON h.id=l.labour_id, json_each(l.split_json) p
     WHERE l.company_id=? AND l.project_id=? AND h.day=? AND h.reversed_at IS NULL AND h.deleted_at IS NULL AND l.deleted_at IS NULL`,
    g.s.c,
    g.projectId,
    day,
  ).n;
// ---------- measurement ----------
// The planned works that a quantity belongs to: the one that the row names, or the one of
// its activity at its place, or else every one of its activity in these days. So neither a
// row without the number of the work nor another word for its place escapes the gate.
function plannedWorks(g, row, day, last) {
  if (row.work_item_id) return [g.s.find("site_work_items", row.work_item_id)];
  const key = (x) => placeKey(String(x ?? "").split(" · ").at(-1)),
    list = g.s.all(
      "SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND activity_id=? AND kind IN ('PLAN','TASK') AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200",
      g.s.c,
      g.projectId,
      row.activity_id ?? "",
    ),
    here = list.find((i) => key(i.location) === key(row.location)),
    on = (i) => i.day ?? i.due_on;
  return here ? [here] : list.filter((i) => on(i) >= day && on(i) <= last);
}
// A quantity of a day on which no permit let the work go on is not measured. `row` has the
// columns of a row of the daily measurement. A line of the joint measurement that names no
// daily rows is asked for all its days, from day to last.
export function stopMeasure(g, row, day, last = day) {
  for (const item of row.quantity_milli ? plannedWorks(g, row, day, last) : []) {
    const { missing } = dayCover(
      g,
      { item, workItemId: item.id, activityId: item.activity_id, wbsCode: item.wbs_code, location: item.location },
      day,
      last,
    );
    if (missing.length)
      refuse(g, "MEASURE", {
        type: missing[0],
        workItemId: item.id,
        location: item.location,
        reason: heldWords(missing, day, last) + ". This work is not measured",
      });
  }
}
// ---------- the log of a crane ----------
// A shift in which a lifting machine worked needs a lifting permit that names the machine.
// { missing, permits } of a day; the night shift ends on the next day.
export function craneCover(g, machineId, day, shift = "Day") {
  const type = typeOf(g, "LFT"),
    machine = liftingMachines(g).find((m) => m.id === machineId);
  if (!machine || !type || type.created_at >= midnight(offset(day, 1)))
    return { machine, needed: [], missing: [], permits: [] };
  const from = midnight(day),
    to = midnight(offset(day, shift === "Night" ? 2 : 1)),
    permits = g.s
      .all(
        `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND type_code='LFT' AND ${signed} AND valid_from<? AND valid_to>? AND deleted_at IS NULL
           AND EXISTS (SELECT 1 FROM json_each(machine_ids_json) WHERE value=?) ORDER BY valid_to DESC`,
        g.s.c,
        g.projectId,
        to,
        from,
        machineId,
      )
      .filter((p) => spansOf(p, from, to).length);
  return { machine, needed: ["LFT"], missing: permits.length ? [] : ["LFT"], permits };
}
export function stopLift(deps, actor, { projectId, machineId, day, shift, workingMilli }) {
  if (!workingMilli) return;
  const g = { deps, actor, s: store(deps, actor), projectId, day: today(deps) },
    { machine, missing } = craneCover(g, machineId, day, shift);
  if (missing.length)
    refuse(g, "MACHINE", {
      type: "LFT",
      machineId,
      location: machine.tag,
      reason: `${machine.tag} did not lift: ${heldWords(missing, day)}`,
    });
}
// ---------- the pour ----------
// A pour waits for the permits of work at height and of the excavation at its place. The
// work items there say how high and how deep.
export const pourTypes = ["WAH", "EXC"];
export function pourWork(g, card) {
  const work = { activityId: card.activity_id, wbsCode: card.wbs_code, location: card.location },
    items = card.activity_id
      ? g.s
          .all(
            "SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND activity_id=? AND deleted_at IS NULL AND (height_milli>0 OR depth_milli>0) LIMIT 200",
            g.s.c,
            g.projectId,
            card.activity_id,
          )
          .filter((i) => placeKey(i.location ?? "") === placeKey(card.location))
      : [],
    needed = [
      ...new Set([work, ...items.map((item) => ({ ...work, item }))].flatMap((w) => permitNeeds(g, w).types)),
    ].filter((code) => pourTypes.includes(code));
  return { ...work, needed };
}
