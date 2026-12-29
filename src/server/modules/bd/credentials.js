import { tenderFlag as flag } from "../../../shared/bd.js";
import { liveStages } from "../../../shared/tenders.js";
import { check } from "../eng/validators.js";
import { atomic, today } from "../updates/store.js";
import { bdPaper, bdScope, numbered, openTender } from "./access.js";
import { amount, choice, day, note, orNull, text } from "./fields.js";
import { send } from "./papers.js";
// What shows that we can do the work: finished works, turnover, registrations and
// certificates, and the tenders that use them. The pages come with ERP-360.
export const tables = ["tdr_credentials", "tdr_tender_credentials"];
export const credentialKinds = {
  COMPLETED_WORK: "Completed work",
  TURNOVER: "Turnover",
  REGISTRATION: "Registration",
  CERTIFICATE: "Certificate",
  SOLVENCY: "Solvency",
  OTHER: "Other",
};
const create = "bd.credential.create";
export function createCredential(deps, a, b, key) {
  const s = bdScope(deps, a, create, flag),
    fields = {
      kind: choice(credentialKinds, b?.kind, "Choose the kind"),
      title: text(b.title, "Enter the name of the credential"),
      issuer: note(b.issuer),
      client_name: note(b.clientName),
      value_paise: orNull(amount, b.valuePaise),
      issued_on: orNull(day, b.issuedOn),
      expires_on: orNull(day, b.expiresOn),
    };
  check(
    !fields.expires_on ||
      !fields.issued_on ||
      fields.expires_on > fields.issued_on,
    422,
    "Check the order of the dates",
  );
  return atomic(deps.db, () => {
    const file = numbered(deps, a, "CR", key, create);
    return {
      id: s.save("tdr_credentials", { ...file, ...fields }),
      reference: file.reference,
      state: "DRAFT",
    };
  });
}
export function submitCredential(deps, a, id, key) {
  const s = bdScope(deps, a, create, flag),
    row = s.find("tdr_credentials", id);
  check(row, 404, "Credential not found");
  return send(
    deps,
    a,
    { type: "BD_CREDENTIAL", row, projectId: row.filed_under },
    key,
  );
}
// A tender uses a credential that was checked and has not ended.
export function useCredential(deps, a, id, b) {
  const { s, tender } = openTender(deps, a, id, "bd.credential.manage"),
    row = s.find("tdr_credentials", b?.credentialId ?? "");
  check(liveStages.includes(tender.stage), 409, "The tender is closed");
  check(row?.state === "APPROVED", 422, "Choose an approved credential");
  check(
    !row.expires_on || row.expires_on >= today(deps),
    422,
    "The credential has ended",
  );
  const old = s.one(
    "SELECT * FROM tdr_tender_credentials WHERE company_id=? AND tender_id=? AND credential_id=?",
    s.c,
    tender.id,
    row.id,
  );
  check(!old || old.deleted_at, 409, "The tender uses it already");
  return {
    id: s.save(
      "tdr_tender_credentials",
      {
        tender_id: tender.id,
        credential_id: row.id,
        used_for: note(b.usedFor),
        deleted_at: null,
      },
      old ?? null,
    ),
  };
}
export const routes = [
  [
    "post",
    "/bd/credentials",
    create,
    (d, a, r, key) => createCredential(d, a, r.body, key),
    201,
  ],
  [
    "post",
    "/bd/credentials/:id/submit",
    create,
    (d, a, r, key) => submitCredential(d, a, r.params.id, key),
    202,
  ],
  [
    "post",
    "/bd/tenders/:id/credentials",
    "bd.credential.manage",
    (d, a, r) => useCredential(d, a, r.params.id, r.body),
    201,
  ],
];
export const resolvers = (deps) => ({
  BD_CREDENTIAL: bdPaper(deps, {
    type: "BD_CREDENTIAL",
    table: "tdr_credentials",
    right: "bd.credential.view",
    flag,
  }),
});
