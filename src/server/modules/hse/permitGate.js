// The hard gate: no high-risk work without an active permit. One function answers
// for every place that asks; it reads the needs of the HIRA and the permits, and
// nothing switches it off. The work desk asks it when work starts. Daily labour,
// measurement, the crane log and the pour card ask it with ERP-118.
import {
  permitCodes,
  permitFlag,
  permitView,
} from "../../../shared/hse.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { momentOf, hseScope, placeKey, refuse } from "./service.js";
import { instant, store, today } from "../updates/store.js";
import { isHighRisk } from "./permitTypes.js";
import { permitNeeds } from "./needs.js";
// work: { workItemId, activityId, wbsCode, location }. A permit covers the work
// that it was asked from, or the same kind of work at the same place. at: now, or
// the time that is asked for.
export function permitGate(g, work, at = instant(g.deps)) {
  const { types, hira } = permitNeeds(g, work),
    needed = types.filter((code) => isHighRisk(g, code)),
    active = needed.length
      ? g.s.all(
          `SELECT id,reference,type_code,valid_to FROM hse_permits WHERE company_id=? AND project_id=? AND state='APPROVED' AND valid_from<=? AND valid_to>? AND deleted_at IS NULL
             AND (work_item_id=? OR location_key=?) AND type_code IN (SELECT value FROM json_each(?)) ORDER BY valid_to DESC`,
          g.s.c,
          g.projectId,
          at,
          at,
          work.workItemId ?? "",
          placeKey(work.location ?? ""),
          JSON.stringify(needed),
        )
      : [],
    missing = needed.filter((code) => !active.some((p) => p.type_code === code));
  return {
    pass: !missing.length,
    hira,
    needed,
    missing,
    permits: active.map((p) => ({ id: p.id, reference: p.reference, type: p.type_code, to: p.valid_to })),
    words: missing.length ? "Held: no active permit for " + missing.map((c) => permitCodes[c].toLowerCase()).join(", ") : null,
  };
}
const workOfItem = (item) => ({
  item,
  workItemId: item.id,
  activityId: item.activity_id,
  wbsCode: item.wbs_code,
  location: item.location,
});
// The work desk calls this before an item goes to work. The refusal stays in the
// log of the gates.
export function stopWithoutPermit(deps, actor, item) {
  if (!isEnabled(deps.db, permitFlag, deps.config.mode, actor.companyId)) return;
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
// Work that was refused for want of a permit and still has none: { item, missing }, the codes of the
// permits.
export function heldWork(g) {
  return g.s
    .all(
      `SELECT * FROM site_work_items i WHERE i.company_id=? AND i.project_id=? AND i.state IN ('ASSIGNED','ACCEPTED','RETURNED','BLOCKED','ON_HOLD') AND i.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM hse_gate_log l WHERE l.company_id=i.company_id AND l.work_item_id=i.id AND l.gate='WORK') ORDER BY i.reference LIMIT 200`,
      g.s.c,
      g.projectId,
    )
    .map((item) => ({ item, missing: permitGate(g, workOfItem(item)).missing }))
    .filter((x) => x.missing.length);
}
export function getGate(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, permitView, permitFlag),
    item = q.workItemId ? g.s.find("site_work_items", String(q.workItemId)) : null;
  check(!q.workItemId || item?.project_id === g.projectId, 404, "Record not found");
  check(item || q.activityId || q.wbsCode, 422, "Choose the work");
  return permitGate(
    g,
    item
      ? workOfItem(item)
      : { activityId: q.activityId, wbsCode: q.wbsCode, location: q.location },
    q.at ? momentOf(q.at, "Check the time") : undefined,
  );
}
export function gateLog(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, permitView, permitFlag);
  return {
    rows: g.s
      .all(
        `SELECT l.id,l.at,l.gate,l.permit_type type,l.location,l.reason,p.reference permit,i.reference item,w.code worker,u.name by_name FROM hse_gate_log l
         LEFT JOIN hse_permits p ON p.id=l.permit_id LEFT JOIN site_work_items i ON i.id=l.work_item_id LEFT JOIN hse_workers w ON w.id=l.worker_id LEFT JOIN iam_users u ON u.id=l.created_by
         WHERE l.company_id=? AND l.project_id=? AND l.day BETWEEN ? AND ? AND l.deleted_at IS NULL ORDER BY l.at DESC,l.id LIMIT 200`,
        g.s.c,
        g.projectId,
        String(q.from ?? g.day),
        String(q.to ?? g.day),
      )
      .map(({ by_name, ...r }) => ({ ...r, by: by_name })),
  };
}
export const routes = [
  ["get", "/hse/permit-gate", permitView, getGate],
  ["get", "/hse/gate-log", permitView, gateLog],
];
