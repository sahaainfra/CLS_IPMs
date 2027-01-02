import { can } from "../../platform/authz/index.js";
import { submissionFlag, tenderFlag as flag } from "../../../shared/bd.js";
import {
  credentialChips,
  credentialCreate as create,
  credentialKinds,
  credentialsPath,
  credentialView as view,
  warnDays,
} from "../../../shared/tenderMoney.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { atomic, offset, store, today } from "../updates/store.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { bdPaper, bdScope, numbered, openTender, tenderFilter } from "./access.js";
import { amount, choice, day, note, orNull, text } from "./fields.js";
import { bdOption } from "./options.js";
import { notSent, send } from "./papers.js";
import { isLive } from "./tenderParts.js";
import { pages, paper } from "./tenderRead.js";
// What shows that we can do the work: finished works, turnover, registrations and
// certificates, and the tenders that use them.
export const tables = ["tdr_credentials", "tdr_tender_credentials"];
const manage = "bd.credential.manage";
// Three kinds came later than the table: they stand as OTHER, with their own name.
const later = ["WORK_ORDER", "MACHINERY", "KEY_PERSON"];
function readCredential(b) {
  const kind = choice(credentialKinds, b?.kind, "Choose the kind"),
    fields = {
      kind: later.includes(kind) ? "OTHER" : kind,
      proof: later.includes(kind) ? kind : null,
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
  return fields;
}
export function createCredential(deps, a, b, key) {
  bdScope(deps, a, create, flag);
  const fields = readCredential(b);
  return atomic(deps.db, () => {
    const s = store(deps, a),
      file = numbered(deps, a, "CR", key, create);
    return {
      id: s.save("tdr_credentials", { ...file, ...fields }),
      reference: file.reference,
      state: "DRAFT",
    };
  });
}
// Until it is sent, its maker may put a credential right.
export function changeCredential(deps, a, id, b) {
  const s = bdScope(deps, a, create, flag),
    row = s.find("tdr_credentials", id);
  check(row, 404, "Credential not found");
  check(row.created_by === a.userId, 403, "Only its maker changes a credential");
  notSent(row);
  s.save("tdr_credentials", readCredential(b), row);
  return { id: row.id, reference: row.reference };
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
  const { s, tender } = openTender(deps, a, id, manage),
    row = s.find("tdr_credentials", b?.credentialId ?? "");
  check(isLive(tender), 409, "The tender is closed");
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
const kindSql = "coalesce(c.proof,c.kind)",
  chipOf = (k) => (k === "all" ? "1=1" : k === "OTHER" ? `${kindSql} IN ('CERTIFICATE','SOLVENCY','OTHER')` : `${kindSql}='${k}'`);
const rowOf = (c, day) => ({
  id: c.id,
  reference: c.reference,
  kind: c.proof ?? c.kind,
  title: c.title,
  issuer: c.issuer,
  clientName: c.client_name,
  valuePaise: c.value_paise,
  issuedOn: c.issued_on,
  expiresOn: c.expires_on,
  // ENDED, SOON (the alert of the settings) or nothing.
  life: !c.expires_on ? null : c.expires_on < day ? "ENDED" : c.expires_on <= offset(day, warnDays) ? "SOON" : null,
  state: c.state,
  hasFile: !!c.file_id,
  used: c.used,
});
// The tenders that use a credential, of those that the person may see.
const usedSql = (mine) =>
  `(SELECT count(*) FROM tdr_tender_credentials x JOIN tdr_tenders t ON t.id=x.tender_id AND t.deleted_at IS NULL WHERE x.credential_id=c.id AND x.deleted_at IS NULL AND ${mine.sql}) AS used`;
export function credentialList(deps, a, q = {}) {
  const s = bdScope(deps, a, view, submissionFlag),
    { page, size } = pages(q),
    mine = tenderFilter(a),
    day = today(deps),
    chip = q.chip || "all",
    term = String(q.q ?? "").trim().toLowerCase();
  check(Object.hasOwn(credentialChips, chip), 422, "Choose a list");
  check(term.length <= 100, 422, "Shorten the search");
  const from = `FROM tdr_credentials c WHERE c.company_id=? AND c.deleted_at IS NULL${term ? " AND instr(lower(c.reference||' '||c.title||' '||coalesce(c.client_name,'')||' '||coalesce(c.issuer,'')),?)>0" : ""}`,
    args = [s.c, ...(term ? [term] : [])],
    counts = s.one(
      `SELECT ${Object.keys(credentialChips)
        .map((k) => `count(*) FILTER(WHERE ${chipOf(k)}) AS "${k}"`)
        .join()} ${from}`,
      ...args,
    );
  return {
    today: day,
    counts,
    canCreate: can(a, create),
    rows: s
      .all(`SELECT c.*,${usedSql(mine)} ${from} AND ${chipOf(chip)} ORDER BY c.reference DESC LIMIT ? OFFSET ?`, ...mine.args, ...args, size, (page - 1) * size)
      .map((c) => rowOf(c, day)),
    page: { page, size, total: counts[chip] },
  };
}
export function credentialRecord(deps, a, id) {
  const s = bdScope(deps, a, view, submissionFlag),
    mine = tenderFilter(a),
    c = s.one(`SELECT c.*,${usedSql(mine)} FROM tdr_credentials c WHERE c.company_id=? AND c.id=? AND c.deleted_at IS NULL`, ...mine.args, s.c, id);
  check(c, 404, "Credential not found");
  const own = ["DRAFT", "RETURNED"].includes(c.state) && c.created_by === a.userId && can(a, create);
  return {
    ...rowOf(c, today(deps)),
    ...paper(deps, a, "BD_CREDENTIAL", c),
    filedUnder: c.filed_under,
    by: s.find("iam_users", c.created_by)?.name ?? null,
    canChange: own,
    canSend: own && c.state === "DRAFT",
    tenders: s.all(
      `SELECT t.id,t.reference,t.name_of_work AS name,t.stage,x.used_for AS usedFor FROM tdr_tender_credentials x JOIN tdr_tenders t ON t.id=x.tender_id AND t.deleted_at IS NULL
       WHERE x.company_id=? AND x.credential_id=? AND x.deleted_at IS NULL AND ${mine.sql} ORDER BY t.reference DESC`,
      s.c,
      c.id,
      ...mine.args,
    ),
  };
}
/** The credentials that end within the days of the alert, or ended in those days: the
 *  page of a tender (ERP-366) and My day read them here. */
export function endingCredentials(deps, a) {
  const s = store(deps, a),
    day = today(deps);
  if (!isEnabled(deps.db, submissionFlag, deps.config.mode, a.companyId) || !can(a, manage) || !bdOption(s, "bd.credentials.expiry_alerts")) return [];
  return s
    .all(
      "SELECT c.*,0 AS used FROM tdr_credentials c WHERE c.company_id=? AND c.state='APPROVED' AND c.expires_on BETWEEN ? AND ? AND c.deleted_at IS NULL ORDER BY c.expires_on,c.reference",
      s.c,
      offset(day, -warnDays),
      offset(day, warnDays),
    )
    .map((c) => ({ ...rowOf(c, day), filedUnder: c.filed_under }));
}
registerMyDaySection("bd.credentials", (deps, a, projectId) => {
  const rows = endingCredentials(deps, a).filter((c) => c.filedUnder === projectId);
  return rows.length
    ? {
        permission: manage,
        title: "Credentials that end",
        rows: rows.map((c) => ({
          id: "credential-" + c.id,
          title: c.reference + " · " + c.title,
          detail: c.life === "ENDED" ? "Expired" : "Ends soon",
          project: projectId,
          link: credentialsPath + "?id=" + encodeURIComponent(c.id),
        })),
      }
    : null;
});
// The certificate itself. Its maker adds it before the approval.
export const fileResolvers = (deps) => ({
  tdr_credentials: (a, id) => {
    const s = store(deps, a),
      row = s.find("tdr_credentials", id),
      seen = !!row && can(a, view) && isEnabled(deps.db, submissionFlag, deps.config.mode, a.companyId);
    return {
      projectId: row?.filed_under ?? null,
      canView: seen,
      canAttach: seen && can(a, create) && row.created_by === a.userId && ["DRAFT", "RETURNED"].includes(row.state),
      attachmentKinds: ["CREDENTIAL"],
      onAttach: (_kind, link) => s.save("tdr_credentials", { file_id: link.file_id }, s.find("tdr_credentials", id)),
    };
  },
});
export const routes = [
  ["get", "/bd/credentials", view, (d, a, r) => credentialList(d, a, r.query)],
  ["get", "/bd/credentials/:id", view, (d, a, r) => credentialRecord(d, a, r.params.id)],
  ["put", "/bd/credentials/:id", create, (d, a, r) => changeCredential(d, a, r.params.id, r.body)],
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
    manage,
    (d, a, r) => useCredential(d, a, r.params.id, r.body),
    201,
  ],
];
export const resolvers = (deps) => ({
  BD_CREDENTIAL: bdPaper(deps, {
    type: "BD_CREDENTIAL",
    table: "tdr_credentials",
    right: view,
    flag,
  }),
});
