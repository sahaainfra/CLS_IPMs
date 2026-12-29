// Our own labour papers of each project: the labour licence, EPFO, ESIC and BOCW
// registrations and the insurances, with their end and the day they went to the
// client. Where the contract says that no bill goes out before, the client bill of
// the project is held here until they are with the client.
import { workerFlag } from "../../../shared/hse.js";
import {
  alertDays,
  alertOf,
  labourAsked,
  labourCovers,
  labourEdit,
  labourHeld,
  labourKinds,
  labourView,
} from "../../../shared/hseWorkers.js";
import { registerGate } from "../bill/gates.js";
import { optionsOf } from "../bill/options.js";
import { billTerms } from "../bill/terms.js";
import { isEnabled } from "../core/flags.js";
import { dayOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { photosShown } from "../qa/testFiles.js";
import { may, nameOf, sameVersion } from "../site/service.js";
import { atomic, offset, store, today } from "../updates/store.js";
import { option } from "./options.js";
import { hseProjects, hseRecord, hseScope, linkPaper, oneOf, onlineOnly, paperFileOf } from "./service.js";
export const labourDocuments = "hse_labour_documents";
const inForce = (g) =>
  g.s.all(
    "SELECT * FROM hse_labour_documents WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY kind,cover",
    g.s.c,
    g.projectId,
  );
// The papers that the clause names and that the client does not have yet.
export const notWithClient = (g) => {
  const given = new Set(inForce(g).filter((d) => d.submitted_on).map((d) => d.kind));
  return labourAsked.filter((k) => !given.has(k));
};
// The bill asks here, only where its contract has the clause (NIT clause 7A).
registerGate("LABOUR_DOCUMENTS", (g) => {
  const { deps } = g.s;
  // Switched off, nobody can say that the papers are with the client.
  if (!isEnabled(deps.db, workerFlag, deps.config.mode, g.s.c))
    return { id: null, no: null, reason: "The labour documents of Safety are switched off" };
  if (!option(g, "labour_documents_gate")) return null;
  const missing = notWithClient(g);
  return missing.length ? { id: null, no: missing.join(), missing, reason: labourHeld } : null;
});
// What the contract of the project says, for the page.
function clauseOf(g, project) {
  const contract = g.s.one(
      "SELECT * FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    ),
    terms = contract && billTerms({ s: g.s, projectId: g.projectId, projects: [project] }, contract),
    asked = !!terms?.labourDocuments,
    on = asked && optionsOf(g, terms)("labour_documents_gate") && option(g, "labour_documents_gate");
  return { asked, list: asked ? terms.labourList : null, holds: !!on };
}
const word = (d, day) =>
  !d ? "Missing" : d.valid_to && d.valid_to < day ? "Expired" : alertOf(d.valid_to, day) ? "Ends soon" : "Valid";
const view = (g, d) => ({
  id: d.id,
  version: d.version,
  kind: d.kind,
  cover: d.cover || null,
  number: d.number,
  authority: d.authority,
  validTo: d.valid_to,
  alert: alertOf(d.valid_to, g.day),
  word: word(d, g.day),
  renewalAppliedOn: d.renewal_applied_on,
  submittedOn: d.submitted_on,
  submittedBy: nameOf(g.s, d.submitted_by),
  file: d.file_id ? (photosShown(g, [d.file_id])[0] ?? null) : null,
  receipt: d.receipt_file_id ? (photosShown(g, [d.receipt_file_id])[0] ?? null) : null,
});
function projectPapers(g, project) {
  const rows = inForce(g),
    clause = clauseOf(g, project),
    missing = notWithClient(g);
  return {
    projectId: project.code,
    project: project.name,
    clause,
    held: clause.holds && missing.length > 0,
    heldWords: labourHeld,
    missing,
    documents: Object.keys(labourKinds).flatMap((kind) => {
      const own = rows.filter((d) => d.kind === kind);
      return own.length
        ? own.map((d) => view(g, d))
        : [{ id: null, kind, cover: null, word: "Missing", alert: null }];
    }),
    canEdit: may(g, labourEdit),
  };
}
export function listLabour(deps, { actor, query: q }) {
  const s = store(deps, actor),
    day = today(deps);
  return {
    day,
    projects: hseProjects(deps, actor, q?.projectId, labourView, workerFlag).map((p) =>
      projectPapers({ deps, actor, s, day, projectId: p.code }, p),
    ),
  };
}
const answer = (g) => {
  const project = g.s.one("SELECT code,name FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId);
  return projectPapers(g, project);
};
// A new paper, or the renewal of the one in force. The renewal has to go to the
// client again.
export function saveLabour(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, labourEdit, workerFlag);
  onlineOnly(b);
  const kind = oneOf(b.kind, labourKinds, "Choose the document"),
    cover = kind === "INSURANCE" ? oneOf(b.cover, labourCovers, "Choose what is insured") : "",
    // Only a registration has no end.
    validTo = dayOf(b.validTo, "Check the date", { needed: ["LABOUR_LICENCE", "INSURANCE"].includes(kind) }),
    fileId = paperFileOf(g, b.fileId, "Add the document", { needed: false }),
    old = inForce(g).find((d) => d.kind === kind && d.cover === cover);
  check(!validTo || validTo >= g.day, 422, "This document is over already");
  check((old?.version ?? null) === (b.version ?? null), 409, "This record changed. Compare both versions.");
  return atomic(deps.db, () => {
    if (old) g.s.save(labourDocuments, { state: "REPLACED" }, old);
    const id = g.s.save(labourDocuments, {
      project_id: g.projectId,
      kind,
      cover,
      number: textOf(b.number, "Write the number", { needed: true, most: 80 }),
      authority: textOf(b.authority, "Write who gave it", { needed: true }),
      valid_to: validTo,
      file_id: fileId,
    });
    if (fileId) linkPaper(g, labourDocuments, id, fileId, "CERTIFICATE");
    return answer(g);
  });
}
const change = (fields) => (deps, r) => {
  const { row, ...g } = hseRecord(deps, r.actor, labourDocuments, r.params?.id, labourEdit, workerFlag),
    b = r.body ?? {};
  onlineOnly(b);
  sameVersion(row, b, () => view(g, row));
  check(row.state === "ACTIVE", 409, "A newer document is in force");
  return atomic(deps.db, () => {
    g.s.save(labourDocuments, fields(g, b, row), row);
    return answer(g);
  });
};
export const submitLabour = change((g, b, row) => {
  check(!row.submitted_on, 409, "This document is with the client already");
  const receipt = paperFileOf(g, b.fileId, "Check the file", { needed: false });
  if (receipt) linkPaper(g, labourDocuments, row.id, receipt, "RECEIPT");
  return {
    submitted_on: dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
    submitted_by: g.actor.userId,
    receipt_file_id: receipt,
  };
});
export const renewLabour = change((g, b) => ({
  renewal_applied_on: dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
}));
// The papers of the project that end within 30 days or are over.
export const labourAlerts = (g) =>
  g.s
    .all(
      "SELECT * FROM hse_labour_documents WHERE company_id=? AND project_id=? AND state='ACTIVE' AND valid_to<=? AND deleted_at IS NULL ORDER BY valid_to",
      g.s.c,
      g.projectId,
      offset(g.day, alertDays[0]),
    )
    .map((d) => ({
      type: "LABOUR_DOCUMENT",
      id: d.id,
      kind: d.kind,
      cover: d.cover || null,
      words: labourKinds[d.kind],
      code: d.number,
      validTo: d.valid_to,
      renewalAppliedOn: d.renewal_applied_on,
      alert: alertOf(d.valid_to, g.day),
    }));
export const routes = [
  ["get", "/hse/labour-documents", labourView, listLabour],
  ["post", "/hse/labour-documents", labourEdit, saveLabour, 201],
  ["post", "/hse/labour-documents/:id/submitted", labourEdit, submitLabour],
  ["post", "/hse/labour-documents/:id/renewal", labourEdit, renewLabour],
];
