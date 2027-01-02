// What every part of Safety shares: the scope of a call, the numbers, the photos
// and the distance of an entry, and the log of the hard gates. The checks of an
// entry that Quality has too come from there.
import {
  clientPaperCreate,
  hseFlag,
  incidentCreate,
  jsaCreate,
  observationCreate,
  permitCreate,
  riskCreate,
} from "../../../shared/hse.js";
import { talkCreate } from "../../../shared/hseWorkers.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { numbersOf } from "../core/moduleNumbers.js";
import { moduleScope } from "../core/moduleScope.js";
import { dayOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { distanceOf } from "../qa/service.js";
import { orderOf, personOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
export {
  budgetLineOf,
  indiaDay,
  momentOf,
  money,
  oneOf,
  onlineOnly,
  placeKey,
} from "../qa/service.js";
export const {
  scope: hseScope,
  projects: hseProjects,
  record: hseRecord,
} = moduleScope(hseFlag, "Safety access denied");
export const series = {
  PTW: permitCreate,
  OBS: observationCreate,
  INC: incidentCreate,
  JSA: jsaCreate,
  HIRA: riskCreate,
  HSP: riskCreate,
  TBT: talkCreate,
  CSP: clientPaperCreate,
  CSI: clientPaperCreate,
};
export const nextNumber = numbersOf(series);
// A row as a page reads it: sentBack for sent_back, and the lists of the _json
// columns as lists. The columns of the house keeping stay out.
const inner = ["company_id", "created_by", "updated_by", "deleted_at"];
export const shown = (row) =>
  Object.fromEntries(
    Object.entries(row)
      .filter(([k]) => !inner.includes(k))
      .map(([k, v]) => [
        k.replace(/_json$/, "").replace(/_(.)/g, (_, c) => c.toUpperCase()),
        k.endsWith("_json") ? JSON.parse(v) : v,
      ]),
  );
// ---------- the place of a person ----------
// The distance of the phone from the site. Where the option asks for it and the
// site is on the map, an entry from farther away is refused.
export function nearSite(g, place, limit) {
  const metres = distanceOf(g, place),
    mapped = g.s.one(
      "SELECT 1 FROM proj_geofences WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    );
  if (limit && mapped) {
    check(metres !== null, 422, "Switch on the location of the phone");
    check(metres <= limit, 422, `You are ${(metres / 1000).toFixed(1)} km from the site`);
  }
  return metres;
}
// ---------- photos ----------
// A photo is the proof of one record; nobody can show it for another one.
export function linkPhotos(g, entityType, entityId, ids) {
  for (const fileId of ids)
    files(g.deps).attach(
      g.actor,
      { entityType, entityId, fileId, kind: "PHOTO" },
      "hse-photo-" + fileId,
    );
}
// A paper of a record, a photo or a PDF: a file that this person brought.
export function paperFileOf(g, id, message, { needed = true } = {}) {
  if (!id && !needed) return null;
  check(
    valid(id) &&
      g.s.one(
        "SELECT 1 FROM core_files WHERE company_id=? AND project_id=? AND id=? AND created_by=? AND (mime LIKE 'image/%' OR mime='application/pdf') AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        id,
        g.actor.userId,
      ),
    422,
    message,
  );
  return id;
}
export const linkPaper = (g, entityType, entityId, fileId, kind) =>
  files(g.deps).attach(g.actor, { entityType, entityId, fileId, kind }, "hse-paper-" + fileId);
export const paperRule =
  (deps, table, { view, edit, flag, kinds }) =>
  (actor, id) => {
    const { row } = hseRecord(deps, actor, table, id, view, flag);
    return {
      projectId: row.project_id,
      canView: true,
      canAttach: can(actor, edit, { projectId: row.project_id }),
      canRemove: false,
      attachmentKinds: kinds,
    };
  };
export const photoRule =
  (deps, table, right, makers) =>
  (actor, id) => {
    const { row } = hseRecord(deps, actor, table, id, right, hseFlag);
    return {
      projectId: row.project_id,
      canView: true,
      canAttach: makers.some((x) => can(actor, x, { projectId: row.project_id })),
      canRemove: false,
      attachmentKinds: ["PHOTO"],
    };
  };
// ---------- the party of a record ----------
// The subcontractor and the work order that a record speaks of. The order alone is
// enough; a subcontractor alone must work on this project.
export function partyOf(g, { workOrderId, subcontractorId }) {
  const order = orderOf(g, workOrderId),
    id = order?.subcontractor_id ?? subcontractorId;
  if (!id) return { order: null, firm: null };
  const firm = valid(id) && g.s.find("ctr_subcontractors", id);
  check(
    firm &&
      (order ||
        g.s.one(
          "SELECT 1 FROM ctr_work_orders WHERE company_id=? AND project_id=? AND subcontractor_id=? AND deleted_at IS NULL",
          g.s.c,
          g.projectId,
          id,
        )),
    422,
    "Choose a subcontractor of this project",
  );
  check(
    !order || !subcontractorId || order.subcontractor_id === subcontractorId,
    422,
    "The work order is of another subcontractor",
  );
  return { order, firm };
}
export const firmName = (g, id) =>
  id
    ? (g.s.one(
        "SELECT c.name FROM ctr_subcontractors f JOIN mdm_catalog c ON c.id=f.partner_id WHERE f.company_id=? AND f.id=?",
        g.s.c,
        id,
      )?.name ?? null)
    : null;
export const personHere = (g, id, right) =>
  personOf(g, id, right, "Choose a person of this project");
// A date that is over is shown in the message as 12 Dec 2026.
export const dateWords = (day) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
// From a day that is not to come, to a day that is not before it.
export function spanOf(g, from, to) {
  const start = dayOf(from, "Check the date", { needed: true, latest: g.day }),
    end = dayOf(to, "Check the date", { needed: true });
  check(end >= start, 422, "Check the date");
  return [start, end];
}
// ---------- the hard gates ----------
// One row for each refusal: who asked, for what, and why not.
export function logGate(g, gate, x) {
  g.s.save("hse_gate_log", {
    project_id: g.projectId,
    at: instant(g.deps),
    day: g.day,
    gate,
    permit_id: x.permitId ?? null,
    permit_type: x.type ?? null,
    work_item_id: x.workItemId ?? null,
    worker_id: x.workerId ?? null,
    machine_id: x.machineId ?? null,
    pour_card_id: x.pourCardId ?? null,
    location: x.location ?? null,
    reason: x.reason,
  });
}
// Stops the call. The row of the log is written after the save is undone, so that
// the refusal stays (the error handler of the server calls afterRollback).
export function refuse(g, gate, x, status = 422) {
  throw Object.assign(Error(x.reason), {
    status,
    // For a caller that undoes only a part and goes on.
    logged: () => logGate(g, gate, x),
    afterRollback: () => atomic(g.deps.db, () => logGate(g, gate, x)),
  });
}
