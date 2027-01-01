// The workers of the gangs with their safety induction, medical check and
// certificates, and the one check that a permit and the gate ask: may this worker
// do this work on this day, and if not, why.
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
import { alertOf } from "../../../shared/hseWorkers.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { photosShown } from "../qa/testFiles.js";
import { may, sameVersion } from "../site/service.js";
import { atomic } from "../updates/store.js";
import { option } from "./options.js";
import {
  dateWords,
  firmName,
  hseRecord,
  hseScope,
  linkPaper,
  oneOf,
  paperFileOf,
  partyOf,
  spanOf,
} from "./service.js";
import { liftRemoval } from "./warnings.js";
export const workers = "hse_workers",
  certificates = "hse_worker_certs";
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
// Without its photo only for the papers that were there before the ERP. The page
// comes through newCertificate.
export const addCertificate = addPaper(certificates, (b) => ({
  kind: oneOf(b.kind, certificateKinds, "Choose the certificate"),
  number: textOf(b.number, "Check the number", { most: 60 }),
  issued_by: textOf(b.issuedBy, "Check the name"),
}));
// A certificate with its photo or PDF.
export function newCertificate(deps, r) {
  const b = r.body ?? {},
    { row, ...g } = mine(deps, { ...r, params: { id: r.params?.id ?? b.workerId } }),
    [start, end] = spanOf(g, b.from, b.validTo),
    fileId = paperFileOf(g, b.fileId, "Add the photo of the certificate");
  return atomic(deps.db, () => {
    const id = g.s.save(certificates, {
      project_id: g.projectId,
      worker_id: row.id,
      kind: oneOf(b.kind, certificateKinds, "Choose the certificate"),
      number: textOf(b.number, "Write the number", { needed: true, most: 60 }),
      issued_by: textOf(b.issuedBy, "Write who gave it", { needed: true }),
      issued_on: start,
      valid_to: end,
      file_id: fileId,
    });
    linkPaper(g, certificates, id, fileId, "CERTIFICATE");
    return workerPage(g, row, true);
  });
}
// The day of the refresher of a certificate that ends. The certificate itself is
// new only when the worker has it.
export function bookRefresher(deps, r) {
  const { row, ...g } = hseRecord(deps, r.actor, certificates, r.params?.id, workerEdit, workerFlag),
    b = r.body ?? {},
    on = dayOf(b.on, "Check the date", { needed: true }),
    who = g.s.find(workers, row.worker_id);
  sameVersion(row, b, () => workerPage(g, who));
  check(on >= g.day, 422, "Check the date");
  return atomic(deps.db, () => {
    g.s.save(certificates, { refresher_on: on }, row);
    return workerPage(g, who, true);
  });
}
// The removal list of a project: this worker comes to no gate and on no permit
// until the Safety Manager lifts it.
export function setWorkerState(deps, r) {
  const { row, ...g } = mine(deps, r),
    b = r.body ?? {};
  sameVersion(row, b, () => workerPage(g, row));
  check(["ACTIVE", "REMOVED", "LEFT"].includes(b.state), 422, "Choose the state");
  check(row.state !== "REMOVED" || may(g, rulesEdit), 403, "Only the Safety Manager takes a worker off this list");
  return atomic(deps.db, () => {
    if (b.state === "ACTIVE") liftRemoval(g, row);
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
export function papersOf(g, ids) {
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
// Why a worker may not do the work of this permit type on this day, each with its
// code, in the order that is said. An empty list means yes. A paper must be valid
// on the last day.
export function faultsOf(g, rows, type, day, papers = papersOf(g, rows.map((w) => w.id))) {
  const needsFit = type && medicalTypes.includes(type.code) && option(g, "medical_for_high_risk");
  const say = (code, paper, missing, over) =>
    !paper
      ? { code: "NO_" + code, words: missing }
      : paper.valid_to < day && { code: code + "_OVER", words: over + " " + dateWords(paper.valid_to) };
  return new Map(
    rows.map((w) => {
      const medical = papers.medical.get(w.id),
        out = [
          w.state === "REMOVED" && { code: "REMOVED", words: "On the removal list" },
          w.state === "LEFT" && { code: "LEFT", words: "The worker left the site" },
          say("INDUCTION", papers.induction.get(w.id), "No safety induction", "The induction ended on"),
          medical?.result === "UNFIT" && { code: "UNFIT", words: "The medical check says unfit" },
          needsFit && say("MEDICAL", medical, "No medical check", "The medical check ended on"),
          medical?.result === "RESTRICTED" &&
            type &&
            (needsFit || JSON.parse(medical.not_types_json).includes(type.code)) && {
              code: "RESTRICTED",
              words: "The medical check does not allow this work",
            },
          ...(type ? JSON.parse(type.certificates_json) : []).map((kind) => {
            const words = certificateKinds[kind];
            return say(
              "CERTIFICATE",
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
export const workerFaults = (...args) =>
  new Map([...faultsOf(...args)].map(([id, list]) => [id, list.map((x) => x.words)]));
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
// What a list and the gate show of the papers of one worker: of the medical check
// only the result and its date, never more.
export const papersShown = (w, papers, day) => {
  const medical = papers.medical.get(w.id);
  return {
    inductedTo: papers.induction.get(w.id)?.valid_to ?? null,
    medical: medical ? { result: medical.result, validTo: medical.valid_to } : null,
    certificates: Object.keys(certificateKinds)
      .map((kind) => papers.certificate.get(w.id + kind))
      .filter(Boolean)
      .map((c) => ({
        id: c.id,
        version: c.version,
        kind: c.kind,
        number: c.number,
        validTo: c.valid_to,
        over: c.valid_to < day,
        alert: alertOf(c.valid_to, day),
        refresherOn: c.refresher_on,
      })),
  };
};
// One worker. `full`: with the files of the papers and the last scans of the gate.
export function workerPage(g, w, full = false) {
  const p = papersOf(g, [w.id]),
    medical = p.medical.get(w.id),
    shown = papersShown(w, p, g.day);
  return {
    id: w.id,
    version: w.version,
    projectId: g.projectId,
    code: w.code,
    name: w.name,
    trade: w.trade,
    state: w.state,
    removedReason: w.removed_reason,
    party: firmName(g, w.subcontractor_id),
    ...shown,
    // What a restricted worker may not do needs its own right.
    medical:
      medical && may(g, medicalView)
        ? { ...shown.medical, notTypes: JSON.parse(medical.not_types_json) }
        : shown.medical,
    ...(full && {
      certificates: shown.certificates.map((c) => {
        const row = p.certificate.get(w.id + c.kind);
        return {
          ...c,
          issuedBy: row.issued_by,
          issuedOn: row.issued_on,
          file: row.file_id ? (photosShown(g, [row.file_id])[0] ?? null) : null,
        };
      }),
      faults: faultsOf(g, [w], null, g.day, p).get(w.id),
      scans: g.s.all(
        "SELECT at,result,entered_offline FROM hse_gate_scans WHERE company_id=? AND worker_id=? AND deleted_at IS NULL ORDER BY at DESC,rowid DESC LIMIT 10",
        g.s.c,
        w.id,
      ).map((x) => ({ at: x.at, result: x.result, offline: !!x.entered_offline })),
      can: { edit: may(g, workerEdit), lift: may(g, rulesEdit), medical: may(g, medicalView) },
    }),
  };
}
export const getWorker = (deps, r) => {
  const { row, ...g } = mine(deps, r, workerView);
  return workerPage(g, row, true);
};
export const routes = [
  ["post", "/hse/workers", workerEdit, saveWorker, 201],
  ["get", "/hse/workers/:id", workerView, getWorker],
  ["post", "/hse/workers/:id/state", workerEdit, setWorkerState],
  ["post", "/hse/workers/:id/induction", workerEdit, addInduction, 201],
  ["post", "/hse/workers/:id/medical", workerEdit, addMedical, 201],
  ["post", "/hse/workers/:id/certificates", workerEdit, newCertificate, 201],
  ["post", "/hse/worker-certs", workerEdit, newCertificate, 201],
  ["post", "/hse/worker-certs/:id/refresher", workerEdit, bookRefresher],
];
