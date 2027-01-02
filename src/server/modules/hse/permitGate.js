// The hard gate: no high-risk work without an active permit. One function answers for every
// place that asks: the work desk before work starts, the pour card, the crane, and
// the page of a permit. It reads the needs of the work and the permits; no option, flag or
// right switches it off. The hours of a day, for labour and measurement, are in permitDays.js.
import {
  permitCreate,
  permitFlag,
  permitNow,
  permitStates,
  permitTimes,
  permitView,
} from "../../../shared/hse.js";
import { dayOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { may } from "../site/service.js";
import { instant, store, today } from "../updates/store.js";
import { stopAt, stopWords } from "./incidentStops.js";
import { permitNeeds } from "./needs.js";
import { craneCover, pourWork, signed, spansOf, typeWords } from "./permitDays.js";
import { isGated } from "./permitTypes.js";
import { hseScope, indiaDay, momentOf, placeKey, refuse } from "./service.js";
const answer = (needed, active, more = {}) => {
  const missing = needed.filter((code) => !active.some((p) => p.type_code === code));
  return {
    pass: !missing.length,
    needed,
    missing,
    permits: active.map((p) => ({ id: p.id, reference: p.reference, type: p.type_code, to: p.valid_to })),
    words: missing.length ? "Held: no active permit for " + typeWords(missing) : null,
    ...more,
  };
};
const running = (p, at) => spansOf(p, at, new Date(Date.parse(at) + 1000).toISOString())[0]?.[0] === at;
// work: { workItemId, activityId, wbsCode, location }. A permit covers the work
// that it was asked from, or the same kind of work at the same place. at: now, or
// the time that is asked for.
export function permitGate(g, work, at = instant(g.deps)) {
  const { types, hira } = permitNeeds(g, work),
    needed = work.needed ?? types.filter(isGated),
    // After a lost-time injury no permit opens the place.
    stop = needed.length ? stopAt(g, placeKey(work.location ?? "")) : null,
    active = needed.length && !stop
      ? g.s
          .all(
            `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND ${signed} AND valid_from<=? AND valid_to>? AND deleted_at IS NULL
             AND (work_item_id=? OR location_key=?) AND type_code IN (SELECT value FROM json_each(?)) ORDER BY valid_to DESC`,
            g.s.c,
            g.projectId,
            at,
            at,
            work.workItemId ?? "",
            placeKey(work.location ?? ""),
            JSON.stringify(needed),
          )
          .filter((p) => running(p, at))
      : [];
  return answer(needed, active, { hira, ...(stop && { words: stopWords(stop) }) });
}
export const workOfItem = (item) => ({
  item,
  workItemId: item.id,
  activityId: item.activity_id,
  wbsCode: item.wbs_code,
  location: item.location,
});
// The work desk calls this before an item goes to work. The refusal stays in the
// log of the gates.
export function stopWithoutPermit(deps, actor, item) {
  const g = {
      deps,
      actor,
      s: store(deps, actor),
      projectId: item.project_id,
      day: today(deps),
    },
    gate = permitGate(g, workOfItem(item));
  if (!gate.pass)
    refuse(
      g,
      "WORK",
      {
        type: gate.missing[0],
        workItemId: item.id,
        location: item.location,
        reason: gate.words,
      },
      409,
    );
}
// The pour: its permits at the time of the pour. Before that time the card shows what is
// approved for it; nobody ticks this line.
export const pourGate = (g, card, at = instant(g.deps)) => permitGate(g, pourWork(g, card), at);
export function stopPour(g, card, at) {
  const gate = pourGate(g, card, at);
  if (!gate.pass)
    refuse(
      g,
      "POUR",
      { type: gate.missing[0], pourCardId: card.id, location: card.location, reason: `Pour card ${card.reference}: ${gate.words.toLowerCase()}` },
      409,
    );
}
// Is this work item held now? Work that has begun goes on while a crane that only serves it
// waits for its lifting permit: that lift is held at the log of the crane. Work that names
// the crane itself is held like any other.
function holdOf(g, item) {
  const gate = permitGate(g, workOfItem(item));
  if (item.state !== "WORKING" || !gate.missing.includes("LFT")) return gate;
  const { why } = permitNeeds(g, { item });
  if (why.find((x) => x.code === "LFT").by === "MACHINE") return gate;
  const needed = gate.needed.filter((code) => code !== "LFT"),
    missing = gate.missing.filter((code) => code !== "LFT");
  return { ...gate, needed, missing, pass: !missing.length, words: missing.length ? "Held: no active permit for " + typeWords(missing) : null };
}
// Work that stands still, or must, for want of a permit: what is planned for today or
// earlier, what is going on, and what was refused at its start. { item, missing }.
export function heldWork(g) {
  return g.s
    .all(
      `SELECT * FROM site_work_items i WHERE i.company_id=? AND i.project_id=? AND i.kind IN ('PLAN','TASK','FOLLOW_UP') AND i.state IN ('ASSIGNED','ACCEPTED','WORKING','RETURNED','BLOCKED','ON_HOLD') AND i.deleted_at IS NULL
         AND (i.state='WORKING' OR coalesce(i.day,i.due_on)<=? OR EXISTS (SELECT 1 FROM hse_gate_log l WHERE l.company_id=i.company_id AND l.work_item_id=i.id AND l.gate='WORK')) ORDER BY i.reference LIMIT 200`,
      g.s.c,
      g.projectId,
      g.day,
    )
    .map((item) => ({ item, ...holdOf(g, item) }))
    .filter((x) => !x.pass);
}
// The newest permit of a type that is asked for or approved for this work and not over.
export function permitOnWay(g, item, types) {
  const at = instant(g.deps);
  return (
    g.s.one(
      `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND state IN ('REQUESTED','ISSUED','APPROVED','SUSPENDED') AND valid_to>? AND deleted_at IS NULL
         AND (work_item_id=? OR location_key=?) AND type_code IN (SELECT value FROM json_each(?)) ORDER BY valid_from,created_at LIMIT 1`,
      g.s.c,
      g.projectId,
      at,
      item.id,
      placeKey(item.location ?? ""),
      JSON.stringify(types),
    ) ?? null
  );
}
// What the work desk says of the permits of one work item: held, and the permit on its way.
export function permitHold(g, item) {
  const gate = holdOf(g, item),
    on = gate.pass ? null : permitOnWay(g, item, gate.missing);
  return (
    gate.needed.length > 0 && {
      ...gate,
      onWay: on && {
        id: on.id,
        reference: on.reference,
        word: permitTimes[permitNow(on, instant(g.deps))] ?? permitStates[on.state],
      },
      // Where a permit is asked for and looked at, for who may.
      canAsk: may(g, permitCreate),
      canSee: may(g, permitView),
    }
  );
}
export function getGate(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, permitView, permitFlag),
    at = q.at ? momentOf(q.at, "Check the time") : instant(deps),
    of = (table, id) => {
      const row = id ? g.s.find(table, String(id)) : null;
      check(!id || row?.project_id === g.projectId, 404, "Record not found");
      return row;
    },
    item = of("site_work_items", q.workItemId),
    card = of("qa_pour_cards", q.pourCardId),
    machine = of("plant_machines", q.machineId);
  check(item || card || machine || q.activityId || q.wbsCode, 422, "Choose the work");
  if (card) return pourGate(g, card, at);
  if (machine) {
    const { needed, permits } = craneCover(g, machine.id, indiaDay(at));
    return answer(needed, permits.filter((p) => running(p, at)), { hira: null });
  }
  return permitGate(
    g,
    item ? workOfItem(item) : { activityId: q.activityId, wbsCode: q.wbsCode, location: q.location },
    at,
  );
}
export const logRows = (g, where, ...args) =>
  g.s.all(
    `SELECT l.id,l.at,l.day,l.gate,l.permit_type type,l.location,l.reason,l.permit_id permitId,p.reference permit,l.work_item_id itemId,i.reference item,w.code worker,m.site_tag machine,c.reference card,u.name by FROM hse_gate_log l
     LEFT JOIN hse_permits p ON p.id=l.permit_id LEFT JOIN site_work_items i ON i.id=l.work_item_id LEFT JOIN hse_workers w ON w.id=l.worker_id
     LEFT JOIN plant_machines m ON m.id=l.machine_id LEFT JOIN qa_pour_cards c ON c.id=l.pour_card_id LEFT JOIN iam_users u ON u.id=l.created_by
     WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND ${where} ORDER BY l.at DESC,l.rowid DESC LIMIT 200`,
    g.s.c,
    g.projectId,
    ...args,
  );
export function gateLog(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, permitView, permitFlag),
    from = dayOf(q.from, "Check the date") ?? g.day,
    to = dayOf(q.to, "Check the date") ?? g.day;
  check(from <= to, 422, "Check the date");
  return { from, to, rows: logRows(g, "l.day BETWEEN ? AND ?", from, to) };
}
export const routes = [
  ["get", "/hse/permit-gate", permitView, getGate],
  ["get", "/hse/gate-log", permitView, gateLog],
];
