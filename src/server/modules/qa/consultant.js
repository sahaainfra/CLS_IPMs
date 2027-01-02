// The client's consultant in the partner portal: the requests of the own project that
// ask for a witness, each with the work, the drawings in use, our checklist, the photos
// and our decision, and the signature. No money, no party, no message of ours and no
// other page: app.js lets such a person through no other door (partnerDoor.js).
import {
  consultantStates,
  consultantWitness,
  portalFlag,
  requestStates,
} from "../../../shared/qa.js";
import { banded } from "../../platform/files/band.js";
import { storage } from "../../platform/files/storage.js";
import { check } from "../eng/validators.js";
import { refStates } from "../engg/drawingRefs.js";
import { inUse, textOf } from "../engg/service.js";
import { nameOf } from "../site/service.js";
import { store } from "../updates/store.js";
import { decisionViews, witness } from "./inspect.js";
import { ncrs, signConcession } from "./ncrWork.js";
import { optionOf } from "./options.js";
import { linesOf, requests } from "./requests.js";
import { distanceOf, qaProjects, qaRecord } from "./service.js";
const root = "portal/qa/rfis/",
  concessions = "portal/qa/concessions/",
  isOn = (s, projectId) => optionOf(s, projectId, "qa.opt.consultant_witness");
// What a request shows to the consultant. New columns stay inside until they are named
// here.
const brief = (g, row) => ({
  id: row.id,
  version: row.version,
  projectId: row.project_id,
  reference: row.reference,
  issuedOn: row.issued_on,
  title: row.title,
  location: row.location,
  pointType: row.point_type,
  purpose: row.purpose,
  attempt: row.attempt,
  requestedFor: row.requested_for,
  // Inside it is "with QC"; outside it waits for our decision first.
  toSign: row.state === "WITNESS",
  state: row.state,
  stateWord:
    row.state === "WITNESS"
      ? "Waiting for your signature"
      : row.state === "SUBMITTED" || row.state === "INSPECTING"
        ? "Invited"
        : requestStates[row.state],
  result: row.result,
  decidedAt: row.decided_at,
  consultantState: row.consultant_state,
  consultantWord: consultantStates[row.consultant_state],
  consultantBy: row.consultant_state === "DECLINED" ? null : nameOf(g.s, row.consultant_by),
  consultantAt: row.consultant_at,
});
// What a concession shows: what is not right and why it may stay. No cost, no lower
// rate, and not whose work it is.
const conceded = (g, row) => ({
  id: row.id,
  version: row.version,
  projectId: row.project_id,
  reference: row.reference,
  title: row.defect,
  location: row.location,
  toSign: row.consultant_state === "INVITED",
  signedBy: nameOf(g.s, row.consultant_by),
  signedAt: row.consultant_at,
});
const open = ["SUBMITTED", "INSPECTING", "WITNESS"];
export function listInvited(deps, { actor, query: q = {} }) {
  const s = store(deps, actor),
    projects = qaProjects(deps, actor, q.projectId, consultantWitness, portalFlag).filter((p) =>
      isOn(s, p.code),
    ),
    page = Number(q.page ?? 1),
    size = 30;
  check(projects.length, 404, "Page unavailable");
  check(Number.isSafeInteger(page) && page >= 1, 422, "Check the page");
  const where =
      "company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND consultant_state<>'NOT_NEEDED' AND state<>'DRAFT' AND deleted_at IS NULL",
    args = [s.c, JSON.stringify(projects.map((p) => p.code))],
    states = `state IN (SELECT value FROM json_each('${JSON.stringify(open)}'))`,
    done = s.all(
      `SELECT *,count(*) OVER() total FROM qa_inspection_requests WHERE ${where} AND NOT ${states} ORDER BY coalesce(consultant_at,finalized_at,decided_at) DESC,id LIMIT ? OFFSET ?`,
      ...args,
      size,
      (page - 1) * size,
    ),
    row = (r) => brief({ s }, r);
  return {
    projects,
    // Work of a structural element that stays as it is, by a concession.
    concessions: s
      .all(
        "SELECT * FROM qa_ncrs WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND consultant_state IS NOT NULL AND deleted_at IS NULL ORDER BY consultant_state<>'INVITED',consultant_at DESC,reference LIMIT 100",
        ...args,
      )
      .map((r) => conceded({ s }, r)),
    // Those that wait for the signature first, then those to come to.
    waiting: s
      .all(
        `SELECT * FROM qa_inspection_requests WHERE ${where} AND ${states} ORDER BY state<>'WITNESS',requested_for LIMIT 200`,
        ...args,
      )
      .map(row),
    done: done.map(row),
    total: done[0]?.total ?? 0,
    page,
    size,
  };
}
// A request that does not ask for a witness is not there for the consultant.
function invited(deps, { actor, params }) {
  const g = qaRecord(deps, actor, requests, params?.id, consultantWitness, portalFlag);
  check(
    isOn(g.s, g.projectId) && g.row.consultant_state !== "NOT_NEEDED" && g.row.state !== "DRAFT",
    404,
    "Record not found",
  );
  return g;
}
// The drawings of the request as the site uses them now.
const sheetsOf = (g, row) => {
  const refs = JSON.parse(row.drawing_refs_json),
    states = refs.length ? refStates(g.s, g.projectId, refs) : new Map(),
    now = refs
      .map((r) => states.get(r.revisionId))
      .filter(Boolean)
      .map((x) => (x.inForceId ? { revisionId: x.inForceId } : { revisionId: x.revisionId }));
  return now.length
    ? [...refStates(g.s, g.projectId, now).values()].filter((x) => inUse(x.row))
    : [];
};
// Photos of the request and of our decisions, and nothing of a look that goes on.
const photoIds = (row, decisions) => [
  ...new Set([
    ...JSON.parse(row.photo_ids_json),
    ...decisions.flatMap((d) => [...d.photoIds, ...d.lines.flatMap((l) => l.photoIds)]),
  ]),
];
const lineOut = ({ key, text, te, unit, least, most, kind, hold, answer, valueMilli, note, photoIds: ids }) => ({
  key,
  text,
  te,
  unit,
  least,
  most,
  kind,
  hold,
  ...(answer !== undefined && { answer, valueMilli, note, photoIds: ids }),
});
function pageOf(g, row) {
  const decisions = decisionViews(g, row),
    last = g.s.one(
      "SELECT consultant_designation designation,consultant_organisation organisation FROM qa_inspection_requests WHERE company_id=? AND project_id=? AND consultant_by=? AND consultant_designation IS NOT NULL AND deleted_at IS NULL ORDER BY consultant_at DESC LIMIT 1",
      g.s.c,
      g.projectId,
      g.actor.userId,
    ),
    at = (fileId, size) => `/api/v1/${root}${row.id}/photos/${fileId}?size=${size}`;
  return {
    ...brief(g, row),
    project: g.s.one("SELECT name FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId).name,
    description: row.description,
    elements: linesOf(g, row.id)
      .filter((l) => l.element)
      .map((l) => ({ element: l.element, state: l.state })),
    checklist: JSON.parse(row.checklist_json).map(lineOut),
    decisions: decisions.map((d) => ({
      id: d.id,
      no: d.no,
      elements: d.elements,
      result: d.result,
      reasonCode: d.reasonCode,
      remark: d.remark,
      by: d.by,
      role: d.role,
      decidedAt: d.decidedAt,
      photoIds: d.photoIds,
      lines: d.lines.map(lineOut),
    })),
    photoIds: JSON.parse(row.photo_ids_json),
    photos: Object.fromEntries(
      photoIds(row, decisions).map((id) => [id, { small: at(id, "thumb"), large: at(id, "preview") }]),
    ),
    drawings: sheetsOf(g, row).map((x) => ({
      revisionId: x.revisionId,
      drawingNo: x.drawingNo,
      revision: x.revision,
      title: x.title,
      issuedAt: x.issuedAt,
      fileUrl: x.row.file_id ? `/api/v1/${root}${row.id}/drawings/${x.revisionId}` : null,
    })),
    signature: row.consultant_at && row.consultant_state !== "DECLINED"
      ? {
          name: nameOf(g.s, row.consultant_by),
          designation: row.consultant_designation,
          organisation: row.consultant_organisation,
          at: row.consultant_at,
          distanceM: row.consultant_distance_m,
          note: row.consultant_note,
        }
      : null,
    // What the person wrote the last time stands in the form again.
    me: {
      name: g.actor.name,
      designation: last?.designation ?? g.actor.designation ?? "",
      organisation: last?.organisation ?? "",
    },
  };
}
export function openInvited(deps, r) {
  const { row, ...g } = invited(deps, r);
  return pageOf(g, row);
}
export function signRequest(deps, r, key) {
  const { row, ...g } = invited(deps, r),
    b = r.body ?? {};
  // Only the two answers of a witness. That nobody came is the word of our side.
  check(["SIGNED", "NOT_SATISFIED"].includes(b.result), 422, "Choose the result");
  const who = {
    consultant_designation: textOf(b.designation, "Write your designation", { needed: true, most: 100 }),
    consultant_organisation: textOf(b.organisation, "Write your organisation", { needed: true, most: 150 }),
    consultant_distance_m: distanceOf(g, b.place),
  };
  witness(deps, r, key, who);
  return pageOf(g, g.s.find(requests, row.id));
}
// ---------- a concession ----------
function concession(deps, { actor, params }) {
  const g = qaRecord(deps, actor, ncrs, params?.id, consultantWitness, portalFlag);
  check(isOn(g.s, g.projectId) && g.row.consultant_state, 404, "Record not found");
  return g;
}
export function openConcession(deps, r) {
  const { row, ...g } = concession(deps, r),
    at = (fileId, size) => `/api/v1/${concessions}${row.id}/photos/${fileId}?size=${size}`,
    photos = JSON.parse(row.photo_ids_json);
  return {
    ...conceded(g, row),
    project: g.s.one("SELECT name FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId).name,
    foundOn: row.found_on,
    reason: row.concession_reason,
    photoIds: photos,
    photos: Object.fromEntries(photos.map((id) => [id, { small: at(id, "thumb"), large: at(id, "preview") }])),
    me: { name: g.actor.name },
  };
}
export function signConceded(deps, r) {
  const { row } = concession(deps, r);
  check(r.body?.version === row.version, 409, "Record changed");
  signConcession(deps, r);
  return openConcession(deps, r);
}
export async function openConcessionPhoto(deps, r) {
  const { row, ...g } = concession(deps, r),
    id = String(r.params.fileId);
  check(JSON.parse(row.photo_ids_json).includes(id), 404, "File not found");
  check(fileOf(g, id).mime.startsWith("image/"), 404, "File not found");
  return paper(
    storage(deps.config.fileRoot).read(id, r.query?.size === "preview" ? "preview" : "thumb"),
    "image/jpeg",
    row.reference + ".jpg",
  );
}
// ---------- files ----------
const fileOf = (g, id) => {
  const file = g.s.find("core_files", id);
  check(file && file.project_id === g.projectId, 404, "File not found");
  return file;
};
const paper = (bytes, type, fileName) => ({ inline: true, bytes, type, fileName });
export async function openPhoto(deps, r) {
  const { row, ...g } = invited(deps, r),
    id = String(r.params.fileId),
    size = r.query?.size === "preview" ? "preview" : "thumb";
  check(photoIds(row, decisionViews(g, row)).includes(id), 404, "File not found");
  check(fileOf(g, id).mime.startsWith("image/"), 404, "File not found");
  return paper(storage(deps.config.fileRoot).read(id, size), "image/jpeg", row.reference + ".jpg");
}
// To look at only, with that word across the sheet: it leaves the register under no
// transmittal.
export async function openSheet(deps, r) {
  const { row, ...g } = invited(deps, r),
    sheet = sheetsOf(g, row).find((x) => x.revisionId === String(r.params.revisionId));
  check(sheet?.row.file_id, 404, "File not found");
  const file = fileOf(g, sheet.row.file_id),
    shown = await banded(
      { bytes: storage(deps.config.fileRoot).read(file.id, "original"), mime: file.mime, name: file.name },
      `View only · ${row.reference} · ${g.actor.name}`,
    );
  return paper(shown.bytes, shown.mime, sheet.drawingNo + " Rev " + sheet.revision);
}
export const routes = [
  ["get", "/portal/qa/rfis", consultantWitness, listInvited],
  ["get", "/portal/qa/rfis/:id", consultantWitness, openInvited],
  ["post", "/portal/qa/rfis/:id/sign", consultantWitness, signRequest],
  ["get", "/portal/qa/rfis/:id/photos/:fileId", consultantWitness, openPhoto],
  ["get", "/portal/qa/rfis/:id/drawings/:revisionId", consultantWitness, openSheet],
  ["get", "/portal/qa/concessions/:id", consultantWitness, openConcession],
  ["post", "/portal/qa/concessions/:id/sign", consultantWitness, signConceded],
  ["get", "/portal/qa/concessions/:id/photos/:fileId", consultantWitness, openConcessionPhoto],
];
