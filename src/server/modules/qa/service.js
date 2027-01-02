// What every part of Quality shares: the scope of a call, the numbers, the
// decisions that are taken online only, and the photos and the place of an entry.
import {
  cardCreate,
  itpCreate,
  ncrCreate,
  qaFlag,
  requestApprove,
  requestCreate,
  sampleCreate,
  testCreate,
} from "../../../shared/qa.js";
import { auditCreate } from "../../../shared/qaAdditions.js";
import { metresTo } from "../../../shared/distance.js";
import { files } from "../core/files/service.js";
import { moduleScope } from "../core/moduleScope.js";
import { can } from "../../platform/authz/index.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { wholeOf } from "../site/service.js";
import { instant, store } from "../updates/store.js";
export const {
  scope: qaScope,
  projects: qaProjects,
  record: qaRecord,
} = moduleScope(qaFlag, "Quality access denied");
// ---------- numbers ----------
export const series = {
  ITP: itpCreate,
  RFI: requestCreate,
  NCR: ncrCreate,
  PC: cardCreate,
  CUB: sampleCreate,
  TRQ: testCreate,
  // A receipt in Stores makes the lot. The series belongs to the laboratory.
  LOT: testCreate,
  PT: testCreate,
  // A change of a checklist or a test plan. The people of the site ask for it too.
  CLC: itpCreate,
  // The monthly audit.
  AUD: auditCreate,
  // ERP-109: contract rules, samples for a laboratory, the agency and its findings, and
  // method statements. Who may make one is checked before its number is taken.
  CQR: itpCreate,
  TPS: testCreate,
  TPV: itpCreate,
  TPF: itpCreate,
  MS: itpCreate,
  // ERP-112: a Quality Engineer asks to waive a planned point.
  PWV: requestApprove,
};
// byServer: the server makes the record itself, whoever posts the receipt that asks
// for it, or at night when nobody is there.
export function nextNumber(g, prefix, requestKey, { byServer = false } = {}) {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: prefix,
    createPermission: series[prefix],
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    ...(!byServer && { actor: g.actor }),
    series: prefix,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
// ---------- decisions ----------
// Every decision of the chain is taken online: the request, the client's
// signature, the check of the pour card, the pouring permission, the release of
// the plant and the closure of an NCR. What the phone kept in its queue carries
// the time when it was made; the queue keeps it for the person when it is refused.
export function onlineOnly(body) {
  check(
    body?.offline === undefined || body.offline === null,
    409,
    "Decisions are made online, as per the protocol",
  );
}
// ---------- the place of a person ----------
// The points of the site on the map.
export const sitePoints = (g) =>
  g.s
    .all(
      "SELECT lat_micro,lng_micro FROM proj_geofences WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    )
    .map((p) => ({ lat: p.lat_micro / 1e6, lng: p.lng_micro / 1e6 }));
// Metres between the phone and the site, or null when the site has no point on
// the map.
export function distanceOf(g, place) {
  check(
    !place ||
      ([place.lat, place.lng].every(Number.isFinite) &&
        Math.abs(place.lat) <= 90 &&
        Math.abs(place.lng) <= 180),
    422,
    "Check the place",
  );
  return metresTo(place ?? null, sitePoints(g));
}
// ---------- photos ----------
// A photo is the proof of one record. Linked to it, the next person can open it,
// and nobody can show the same photo for another inspection.
export function linkPhotos(g, entityType, entityId, ids) {
  for (const fileId of ids)
    files(g.deps).attach(
      g.actor,
      { entityType, entityId, fileId, kind: "PHOTO" },
      "qa-photo-" + fileId,
    );
}
// Who opens the photos of a record, and who may add one: who makes the entry. link is
// the page that the QR code of the record opens, as soon as that page is there.
export const photoRule =
  (deps, table, right, makers, link = (_row, _s) => null) =>
  (actor, id) => {
    const { row } = qaRecord(deps, actor, table, id, right, qaFlag);
    const page = link(row, store(deps, actor));
    return {
      projectId: row.project_id,
      ...(page && { link: page, name: row.reference }),
      canView: true,
      canAttach: makers.some((x) => can(actor, x, { projectId: row.project_id })),
      canRemove: false,
      attachmentKinds: ["PHOTO"],
    };
  };
// ---------- the work of a record ----------
// "Tower B, slab 14" and "Tower B · Slab 14" are one place.
export const placeKey = (location) =>
  location.toLowerCase().replace(/[\s,;·]+/g, " ").trim();
// The budget line of a WBS code in the budget in force: only where one line can
// be meant. Several lines leave it open, and nothing is guessed.
export function budgetLineOf(g, wbsCode) {
  const rows = g.s.all(
    `SELECT l.id FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id
     WHERE l.company_id=? AND l.project_id=? AND l.wbs_code=? AND d.kind='BUDGET' AND d.state='APPROVED' AND l.deleted_at IS NULL AND d.deleted_at IS NULL
       AND d.revision=(SELECT max(x.revision) FROM bud_documents x WHERE x.company_id=d.company_id AND x.project_id=d.project_id AND x.kind='BUDGET' AND x.state='APPROVED' AND x.deleted_at IS NULL)
     LIMIT 2`,
    g.s.c,
    g.projectId,
    wbsCode ?? "",
  );
  return rows.length === 1 ? rows[0].id : null;
}
const elementName = /^[\p{L}\p{N}][\p{L}\p{N} ._/:-]{0,63}$/u;
export function elementsOf(list) {
  check(
    list === undefined ||
      (Array.isArray(list) &&
        list.length <= 500 &&
        list.every((e) => typeof e === "string" && elementName.test(e.trim()))),
    422,
    "Check the elements",
  );
  return [...new Set((list ?? []).map((e) => e.trim()))].sort();
}
export const oneOf = (value, list, message) => {
  check(valid(value) && Object.hasOwn(list, value), 422, message);
  return value;
};
export const money = (value, message = "Check the amount") =>
  wholeOf(value, message);
// A moment that the person names, with its zone.
export function momentOf(value, message) {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  check(
    Number.isFinite(at) && /T.+(Z|[+-]\d\d:\d\d)$/.test(value),
    422,
    message,
  );
  return new Date(at).toISOString();
}
export const indiaDay = (at) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
// A local day runs from its midnight to the next one, in the zone of the project.
export const midnight = (day) => new Date(day + "T00:00:00+05:30").toISOString();
