import {
  formats,
  fullNumber,
  gstPan,
  gstStateNames,
  partnerChange,
} from "../../../shared/partners.js";
import { can } from "../../platform/authz/index.js";
import { on } from "../../platform/events/index.js";
import { openNumber } from "../fin/kinds.js";
import {
  bankAccounts,
  openChange,
  partnerRows,
  statutoryOf,
} from "../mdm/partnerMaster.js";
import { store } from "../updates/store.js";
import {
  application,
  columns,
  firms,
  openRequest,
  persist,
  requests,
  writeForm,
} from "./registrationFields.js";
import { reviewFirm } from "./registrationLife.js";
// The registration of a subcontractor and the partner master say the same. An
// approved registration writes the master (takeRegistration). What the master
// approves comes back here, so that bills, TDS and the due dates go by it.
export function fromMaster(s, code, now = {}) {
  const [row] = partnerRows(s, code);
  if (!row) return {};
  const v = statutoryOf(row),
    active = v.gstins.filter((g) => g.status === "ACTIVE"),
    main = bankAccounts(s, code).find((r) => r.is_primary),
    number = main && openNumber(s.deps, main.number_sealed);
  return {
    ...(v.pan && {
      pan: v.pan,
      panName: v.legalName,
      ...(v.documents?.panCard && { panSeen: true }),
    }),
    ...(active.length
      ? {
          gstStatus: "REGISTERED",
          gst: active.map((g) => ({
            ...now.gst?.find((x) => x.gstin === g.gstin),
            gstin: g.gstin,
            state: gstStateNames[g.stateCode],
          })),
        }
      : // The master had one and has none now.
        now.gst?.length && v.pan
        ? { gstStatus: "NOT_REGISTERED", gst: [] }
        : {}),
    ...(v.companyNo && { cin: v.companyNo }),
    msmeNo: v.msme?.no || undefined,
    msmeCategory: v.msme?.category || undefined,
    lowerNo: v.ldc?.no,
    lowerBp: v.ldc?.rateBp,
    lowerFrom: v.ldc?.from,
    lowerTo: v.ldc?.to,
    lowerLimitPaise: v.ldc?.limitPaise,
    ...(number &&
      number !== now.accountNumber && {
        accountNumber: number,
        accountFrom: main.source,
      }),
    ...(main && {
      accountName: main.holder,
      ifsc: main.ifsc,
      bank: main.bank,
      branch: main.branch,
    }),
  };
}
// A number that was typed on the partner master shows its last digits here.
export const hideNumber = (a, projectId, f) =>
  f.accountFrom && !can(a, fullNumber, { projectId })
    ? { ...f, accountNumber: "•••• " + f.accountNumber.slice(-4) }
    : f;
// The form sends back what it shows. A hidden number stays the one it was.
export const keepNumber = (given, prior) => {
  if (!given?.accountNumber?.startsWith?.("•"))
    return given?.accountNumber && given.accountNumber !== prior.accountNumber
      ? { ...given, accountFrom: undefined }
      : given;
  const { accountNumber, ...rest } = given;
  return prior.accountNumber
    ? { ...rest, accountNumber: prior.accountNumber }
    : rest;
};
export const waitsOnMaster = (s, partnerId) => {
  const code = s.find("mdm_catalog", partnerId)?.code;
  return code && openChange(s, code)?.reference;
};
export const panFault = (f) =>
  f.gst?.some((g) => formats.gstin.test(g.gstin ?? "") && gstPan(g.gstin) !== f.pan)
    ? "The PAN inside the GSTIN is not the PAN of the subcontractor"
    : "";
const registered = (s, code) =>
  s.all(
    "SELECT r.* FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE r.company_id=? AND p.code=? AND r.state NOT IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN') AND r.deleted_at IS NULL",
    s.c,
    code,
  );
function follow(deps, actor, change) {
  const s = store(deps, actor);
  for (const r of registered(s, change.partner_code)) {
    const g = { deps, actor, s, projectId: r.project_id };
    if (change.state === "APPROVED") {
      const now = application(s, r),
        f = { ...now, ...fromMaster(s, change.partner_code, now) },
        meta = JSON.parse(r.categories),
        id = persist(g, requests, {
          project_id: r.project_id,
          subcontractor_id: r.id,
          kind: "CHANGE",
          state: "APPROVED",
          reason: "Partner master " + change.reference,
          proposal: writeForm(s, f),
          prior_id: meta.requestId ?? null,
        }),
        renewal = openRequest(s, r.id);
      persist(
        g,
        firms,
        {
          ...columns(f),
          categories: JSON.stringify({ ...meta, requestId: id }),
        },
        r,
      );
      if (renewal)
        persist(g, requests, { proposal: writeForm(s, f), prior_id: id }, renewal);
    }
    reviewFirm(g, s.find(firms, r.id));
  }
}
for (const act of ["submit", "resubmit", "approved", "reject", "withdraw"])
  on("workflow." + partnerChange + "." + act, (payload, actor, deps, instance) => {
    const change = store(deps, actor).find(
      "mdm_partner_changes",
      instance?.doc_id ?? payload.docId,
    );
    if (change) follow(deps, actor, change);
  });
