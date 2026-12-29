// The workers of the gangs with their safety induction, medical check and
// certificates, and the one check that a permit and the gate ask: may this worker
// do this work on this day, and if not, why. Also the toolbox talks.
import {
  certificateKinds,
  fitness,
  medicalTypes,
  medicalView,
  permitCodes,
  rulesEdit,
  workerEdit,
  workerFlag,
  workerView,
} from "../../../shared/hse.js";
import { listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { may, offlineFacts, photosOf, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { option } from "./options.js";
import {
  dateWords,
  firmName,
  hseRecord,
  hseScope,
  linkPhotos,
  momentOf,
  nextNumber,
  oneOf,
  partyOf,
  spanOf,
} from "./service.js";
export const workers = "hse_workers",
  talks = "hse_toolbox_talks";
const paperOf = {
  hse_inductions: "held_on",
  hse_medical_records: "checked_on",
  hse_worker_certs: "issued_on",
};
const workerCode = /^[A-Z0-9][A-Z0-9/-]{2,29}$/;
export function saveWorker(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, workerEdit, workerFlag),
    { firm } = partyOf(g, { subcontractorId: b.subcontractorId });
  check(workerCode.test(b.code ?? ""), 422, "Check the code of the worker");
  return atomic(deps.db, () => {
    check(
      !g.s.one(
        "SELECT 1 FROM hse_workers WHERE company_id=? AND project_id=? AND code=?",
        g.s.c,
        g.projectId,
        b.code,
      ),
      409,
      "This worker is there already",
    );
    return workerPage(
      g,
      g.s.find(
        workers,
        g.s.save(workers, {
          project_id: g.projectId,
          code: b.code,
          name: textOf(b.name, "Check the name"),
          trade: textOf(b.trade, "Write the trade", { needed: true, most: 60 }),
          subcontractor_id: firm?.id ?? null,
        }),
      ),
    );
  });
}
const mine = (deps, { actor, params }, right = workerEdit) =>
  hseRecord(deps, actor, workers, params?.id, right, workerFlag);
// One paper of a worker: an induction, a medical check or a certificate.
const addPaper = (table, fields) => (deps, r) => {
  const { row, ...g } = mine(deps, r),
    b = r.body ?? {},
    [start, end] = spanOf(g, b.from, b.validTo);
  return atomic(deps.db, () => {
    g.s.save(table, {
      project_id: g.projectId,
      worker_id: row.id,
      [paperOf[table]]: start,
      valid_to: end,
      ...fields?.(b),
    });
    return workerPage(g, row);
  });
};
export const addInduction = addPaper("hse_inductions");
export const addMedical = addPaper("hse_medical_records", (b) => {
  const not = listOf(b.notTypes, "Choose the permit types", 10),
    result = oneOf(b.result, fitness, "Choose the result");
  check(not.every((k) => Object.hasOwn(permitCodes, k)), 422, "Choose the permit types");
  check(result !== "RESTRICTED" || not.length, 422, "Choose the work that is not allowed");
  return { result, not_types_json: JSON.stringify(result === "RESTRICTED" ? not : []) };
});
export const addCertificate = addPaper("hse_worker_certs", (b) => ({
  kind: oneOf(b.kind, certificateKinds, "Choose the certificate"),
  number: textOf(b.number, "Check the number", { most: 60 }),
  issued_by: textOf(b.issuedBy, "Check the name"),
}));
// The removal list of a project: this worker comes to no gate and on no permit
// until the Safety Manager lifts it.
export function setWorkerState(deps, r) {
  const { row, ...g } = mine(deps, r),
    b = r.body ?? {};
  sameVersion(row, b, () => workerPage(g, row));
  check(["ACTIVE", "REMOVED", "LEFT"].includes(b.state), 422, "Choose the state");
  check(row.state !== "REMOVED" || may(g, rulesEdit), 403, "Only the Safety Manager takes a worker off this list");
  return atomic(deps.db, () => {
    g.s.save(
      workers,
      {
        state: b.state,
        removed_reason: textOf(b.reason, "Give a reason", { needed: b.state === "REMOVED", most: 300 }),
      },
      row,
    );
    return workerPage(g, g.s.find(workers, row.id));
  });
}
// ---------- may this worker do this work ----------
// The newest paper of each kind for these workers, in one question each.
function papersOf(g, ids) {
  const list = JSON.stringify(ids),
    read = (table, own = "''") =>
      g.s.all(
        `SELECT x.*,${own} own_kind,max(x.valid_to||x.${paperOf[table]}||x.id) newest FROM ${table} x
         WHERE x.company_id=? AND x.deleted_at IS NULL AND x.worker_id IN (SELECT value FROM json_each(?)) GROUP BY x.worker_id,own_kind`,
        g.s.c,
        list,
      );
  // A medical check that was made later counts, also when it says unfit.
  const medical = g.s.all(
    `SELECT x.*,max(x.checked_on||x.created_at||printf('%012d',x.rowid)) newest FROM hse_medical_records x
     WHERE x.company_id=? AND x.deleted_at IS NULL AND x.worker_id IN (SELECT value FROM json_each(?)) GROUP BY x.worker_id`,
    g.s.c,
    list,
  );
  const by = (rows) => new Map(rows.map((r) => [r.worker_id + (r.own_kind ?? ""), r]));
  return {
    induction: by(read("hse_inductions")),
    medical: by(medical),
    certificate: by(read("hse_worker_certs", "x.kind")),
  };
}
// Why a worker may not do the work of this permit type on this day: in the order
// that is said. An empty list means yes. A paper must be valid on the last day.
export function workerFaults(g, rows, type, day) {
  const papers = papersOf(g, rows.map((w) => w.id)),
    needsFit = type && medicalTypes.includes(type.code) && option(g, "medical_for_high_risk");
  const say = (paper, missing, over) =>
    !paper ? missing : paper.valid_to < day ? over + " " + dateWords(paper.valid_to) : null;
  return new Map(
    rows.map((w) => {
      const medical = papers.medical.get(w.id),
        out = [
          w.state === "REMOVED" && "On the removal list",
          w.state === "LEFT" && "The worker left the site",
          say(papers.induction.get(w.id), "No safety induction", "The induction ended on"),
          medical?.result === "UNFIT" && "The medical check says unfit",
          needsFit && say(medical, "No medical check", "The medical check ended on"),
          medical?.result === "RESTRICTED" &&
            type &&
            (needsFit || JSON.parse(medical.not_types_json).includes(type.code)) &&
            "The medical check does not allow this work",
          ...(type ? JSON.parse(type.certificates_json) : []).map((kind) => {
            const words = certificateKinds[kind];
            return say(
              papers.certificate.get(w.id + kind),
              words + ": missing",
              words + " ended on",
            );
          }),
        ];
      return [w.id, out.filter(Boolean)];
    }),
  );
}
export function workersOf(g, ids) {
  check(
    Array.isArray(ids) && ids.length > 0 && ids.length <= 300 && ids.every(valid),
    422,
    "Name the workers",
  );
  const list = [...new Set(ids)],
    rows = g.s.all(
      "SELECT * FROM hse_workers WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND id IN (SELECT value FROM json_each(?)) ORDER BY code",
      g.s.c,
      g.projectId,
      JSON.stringify(list),
    );
  check(rows.length === list.length, 422, "Choose workers of this project");
  return rows;
}
// ---------- reading ----------
export function workerPage(g, w) {
  const p = papersOf(g, [w.id]),
    medical = p.medical.get(w.id);
  return {
    id: w.id,
    version: w.version,
    code: w.code,
    name: w.name,
    trade: w.trade,
    state: w.state,
    removedReason: w.removed_reason,
    party: firmName(g, w.subcontractor_id),
    inductedTo: p.induction.get(w.id)?.valid_to ?? null,
    // Only the result and its date; what is restricted needs its own right.
    medical: medical
      ? {
          result: medical.result,
          validTo: medical.valid_to,
          ...(may(g, medicalView) && { notTypes: JSON.parse(medical.not_types_json) }),
        }
      : null,
    certificates: Object.keys(certificateKinds)
      .map((kind) => p.certificate.get(w.id + kind))
      .filter(Boolean)
      .map((c) => ({ kind: c.kind, number: c.number, validTo: c.valid_to, over: c.valid_to < g.day })),
  };
}
export const getWorker = (deps, r) => {
  const { row, ...g } = mine(deps, r, workerView);
  return workerPage(g, row);
};
export function listWorkers(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag),
    { size, skip } = pageOf(q),
    rows = g.s.all(
      `SELECT w.id,w.code,w.name,w.trade,w.state,w.subcontractor_id,c.name party,count(*) OVER() total FROM hse_workers w
       LEFT JOIN ctr_subcontractors f ON f.id=w.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE w.company_id=? AND w.project_id=? AND w.deleted_at IS NULL ORDER BY w.code LIMIT ? OFFSET ?`,
      g.s.c,
      g.projectId,
      size,
      skip,
    ),
    faults = workerFaults(g, rows, null, g.day);
  return {
    rows: rows.map((w) => ({
      id: w.id,
      code: w.code,
      name: w.name,
      trade: w.trade,
      state: w.state,
      party: w.party,
      faults: faults.get(w.id),
    })),
    total: rows[0]?.total ?? 0,
    size,
  };
}
// ---------- toolbox talks ----------
export function holdTalk(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, workerEdit, workerFlag),
    late = offlineFacts(g, b.offline),
    at = momentOf(b.heldAt, "Check the time"),
    named = b.workerIds?.length ? workersOf(g, b.workerIds) : [],
    present = wholeOf(b.present ?? named.length, "Write how many were there", { needed: true, most: 5000 }),
    photos = photosOf(g, b.photoIds),
    { firm } = partyOf(g, { subcontractorId: b.subcontractorId });
  check(at <= instant(deps), 422, "Check the time");
  check(present > 0 && present >= named.length, 422, "Write how many were there");
  return atomic(deps.db, () => {
    const id = g.s.save(talks, {
      project_id: g.projectId,
      reference: nextNumber(g, "TBT", key),
      topic: textOf(b.topic, "Write the topic", { needed: true }),
      location: textOf(b.location, "Check the place"),
      held_at: at,
      subcontractor_id: firm?.id ?? null,
      present_count: present,
      workers_json: JSON.stringify(named.map((w) => w.id)),
      photo_ids_json: JSON.stringify(photos),
      ...late,
    });
    linkPhotos(g, talks, id, photos);
    return talkView(g.s.find(talks, id));
  });
}
export const talkView = (t) => ({
  id: t.id,
  reference: t.reference,
  topic: t.topic,
  location: t.location,
  heldAt: t.held_at,
  present: t.present_count,
});
export function listTalks(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag);
  return {
    rows: g.s
      .all(
        "SELECT * FROM hse_toolbox_talks WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY held_at DESC LIMIT 60",
        g.s.c,
        g.projectId,
      )
      .map(talkView),
  };
}
export const routes = [
  ["get", "/hse/workers", workerView, listWorkers],
  ["post", "/hse/workers", workerEdit, saveWorker, 201],
  ["get", "/hse/workers/:id", workerView, getWorker],
  ["post", "/hse/workers/:id/state", workerEdit, setWorkerState],
  ["post", "/hse/workers/:id/induction", workerEdit, addInduction, 201],
  ["post", "/hse/workers/:id/medical", workerEdit, addMedical, 201],
  ["post", "/hse/workers/:id/certificates", workerEdit, addCertificate, 201],
  ["get", "/hse/toolbox-talks", workerView, listTalks],
  ["post", "/hse/toolbox-talks", workerEdit, holdTalk, 201],
];
