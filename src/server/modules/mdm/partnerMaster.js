import {
  coolingDefault,
  coolingKey,
  formats,
  gstPan,
  holderOf,
} from "../../../shared/partners.js";
import { audit } from "../../platform/audit/index.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { check } from "../eng/validators.js";
import { openNumber, sealNumber } from "../fin/kinds.js";
import { instant, offset, store } from "../updates/store.js";
// The one place for the tax numbers and the bank accounts of a partner. Two
// doors lead here, both through an approval: a change on the partner page and
// the registration of a subcontractor. Everybody else reads.
const fields = ["projectId", "docNo", "partnerCode", "partnerName"];
defineEvent("mdm.partner.statutory_changed", { module: "mdm", fields });
defineEvent("mdm.partner.bank_changed", {
  module: "mdm",
  fields: [...fields, "bankId", "last4", "changedOn", "payableFrom"],
});
const partners =
  "SELECT * FROM mdm_catalog WHERE company_id=? AND page='partners' AND deleted_at IS NULL AND ";
export const partnerRows = (s, code) =>
  s.all(partners + "state='APPROVED' AND code=? ORDER BY project_id", s.c, code);
export const nameOf = (s, code) =>
  s.one(partners + "code=? ORDER BY state='APPROVED' DESC,project_id", s.c, code)
    ?.name ?? code;
export const detailsOf = (row) => JSON.parse(row.details);
// The tax details, also of a partner that has only a GSTIN on its first page.
export function statutoryOf(row) {
  const f = detailsOf(row);
  return (
    f.statutory ?? {
      legalName: "",
      pan: "",
      gstins: f.gstin ? [gstRow(f.gstin)] : [],
      tan: "",
      companyNo: "",
      documents: {},
    }
  );
}
const gstRow = (gstin, more = {}) => ({
  gstin,
  stateCode: gstin.slice(0, 2),
  tradeName: "",
  status: "ACTIVE",
  checkedOn: "",
  ...more,
});
// What the pages of the master show of a row, without the tax details.
export const pageFields = (details) => {
  const { statutory, ...f } = JSON.parse(details);
  return f;
};
export const bankAccounts = (s, code) =>
  s.all(
    "SELECT * FROM mdm_partner_banks WHERE company_id=? AND partner_code=? AND deleted_at IS NULL ORDER BY is_primary DESC,state,created_at DESC",
    s.c,
    code,
  );
export const openChange = (s, code) =>
  s.one(
    "SELECT * FROM mdm_partner_changes WHERE company_id=? AND partner_code=? AND state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL",
    s.c,
    code,
  );
const groupOf = (s, code) =>
  s.one(
    "SELECT * FROM mdm_partner_groups WHERE company_id=? AND partner_code=? AND deleted_at IS NULL",
    s.c,
    code,
  );
export const groupMembers = (s, code) => {
  const own = groupOf(s, code);
  return own
    ? s
        .all(
          "SELECT partner_code AS code,reason FROM mdm_partner_groups WHERE company_id=? AND group_key=? AND partner_code<>? AND deleted_at IS NULL ORDER BY partner_code",
          s.c,
          own.group_key,
          code,
        )
        .map((r) => ({ ...r, name: nameOf(s, r.code) }))
    : [];
};
export const linked = (s, a, b) => {
  const one = groupOf(s, a);
  return !!one && one.group_key === groupOf(s, b)?.group_key;
};
// The same account: the same number at the same bank. A number that this server
// cannot open counts as the same when its branch and its last digits are.
export function sameAccount(deps, row, { ifsc, last4, number }) {
  if (row.number_last4 !== last4) return false;
  const own = openNumber(deps, row.number_sealed);
  return own === null || number === null
    ? row.ifsc === ifsc
    : own === number && row.ifsc.slice(0, 4) === ifsc.slice(0, 4);
}
// A PAN, a GSTIN or a bank account belongs to one partner, unless the Accounts
// Manager linked the two. The answer names the other partner, never the number.
export function conflict(deps, s, code, { pan, gstins = [], account }) {
  for (const [kind, value] of [
    ["PAN", pan],
    ...gstins.map((g) => ["GSTIN", g]),
  ]) {
    const other =
      value &&
      s
        .all(
          "SELECT partner_code AS code FROM mdm_partner_ids WHERE company_id=? AND kind=? AND value=? AND partner_code<>? AND deleted_at IS NULL",
          s.c,
          kind,
          value,
          code,
        )
        .find((r) => !linked(s, code, r.code));
    if (other) return kind + " already used by " + nameOf(s, other.code);
  }
  const other =
    account &&
    s
      .all(
        "SELECT * FROM mdm_partner_banks WHERE company_id=? AND number_last4=? AND partner_code<>? AND state='ACTIVE' AND deleted_at IS NULL",
        s.c,
        account.last4,
        code,
      )
      .find(
        (r) =>
          !linked(s, code, r.partner_code) && sameAccount(deps, r, account),
      );
  return other
    ? "Bank account already used by " + nameOf(s, other.partner_code)
    : "";
}
// The numbers of a partner that other partners may not have.
function index(g, code, v) {
  const { s } = g,
    want = new Set(
      [
        ["PAN", v.pan],
        ...v.gstins.map((x) => ["GSTIN", x.gstin]),
        ["TAN", v.tan],
        ["MSME", v.msme?.no],
        ["COMPANY", v.companyNo],
      ]
        .filter(([, value]) => value)
        .map((x) => x.join(":")),
    );
  for (const r of s.all(
    "SELECT * FROM mdm_partner_ids WHERE company_id=? AND partner_code=? AND deleted_at IS NULL",
    s.c,
    code,
  ))
    if (!want.delete(r.kind + ":" + r.value))
      s.save("mdm_partner_ids", { deleted_at: instant(g.deps) }, r);
  for (const key of want) {
    const [kind, value] = key.split(":");
    s.save("mdm_partner_ids", { partner_code: code, kind, value });
  }
}
// The first GSTIN that is active stays on the partner page. Purchase orders and
// receipts read it there.
export function saveStatutory(g, code, v, reference) {
  const { s, actor, deps } = g,
    gstin = (v.gstins.find((x) => x.status === "ACTIVE") ?? { gstin: "" })
      .gstin;
  for (const row of partnerRows(s, code)) {
    const f = detailsOf(row);
    s.save(
      "mdm_catalog",
      { details: JSON.stringify({ ...f, gstin, statutory: v }) },
      row,
      undefined,
      false,
    );
    audit(deps.db)(actor, {
      entity: "mdm_catalog",
      entityId: row.id,
      action: "update",
      before: { gstin: f.gstin ?? "" },
      after: { gstin, statutory: reference },
    });
    // A change of the name or the city that is open goes on from here.
    for (const next of s.all(
      partners + "source_id=? AND state IN ('DRAFT','SUBMITTED','RETURNED')",
      s.c,
      row.id,
    ))
      s.save(
        "mdm_catalog",
        {
          source_version: row.version + 1,
          details: JSON.stringify({ ...detailsOf(next), gstin }),
        },
        next,
      );
  }
  index(g, code, v);
}
// A partner that comes from its first page brings its GSTIN with it. A later
// edition of the page, and the same partner in another project, keep the tax
// details that the partner has.
export function carryStatutory(g, row, old) {
  const { s } = g,
    known = old ?? partnerRows(s, row.code).find((r) => r.id !== row.id);
  if (!known) return index(g, row.code, statutoryOf(row));
  const { statutory, gstin = "" } = detailsOf(known);
  if (statutory || gstin)
    s.save(
      "mdm_catalog",
      {
        details: JSON.stringify({
          ...detailsOf(row),
          gstin,
          ...(statutory && { statutory }),
        }),
      },
      s.find("mdm_catalog", row.id),
      undefined,
      false,
    );
}
export const accountFacts = (r) => {
  const { number_sealed, ...known } = r;
  return known;
};
export function saveAccount(g, values, old = null) {
  const { s, actor, deps } = g,
    id = s.save("mdm_partner_banks", values, old, undefined, false);
  audit(deps.db)(actor, {
    entity: "mdm_partner_banks",
    entityId: id,
    action: old ? "update" : "create",
    before: old && accountFacts(old),
    after: accountFacts(s.find("mdm_partner_banks", id)),
  });
  return id;
}
// How many days a new account waits before the first payment.
export function coolingDays(s) {
  const v = s.one(
    "SELECT setting_value v FROM core_parameters WHERE company_id=? AND code=? AND state='Live' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
    s.c,
    coolingKey,
  )?.v;
  return /^\d{1,2}$/.test(v ?? "") ? Number(v) : coolingDefault;
}
// Puts an approved bank change on the master and starts its cooling days.
export function saveBank(g, code, v, { reference, day, projectId, source }) {
  const { s, deps, actor } = g,
    rows = bankAccounts(s, code),
    from = { changed_on: day, payable_from: offset(day, coolingDays(s)) },
    main = rows.find((r) => r.is_primary);
  let id = v.bankId;
  if (v.action === "STOP") {
    const r = rows.find((x) => x.id === id);
    saveAccount(g, { state: "STOPPED", is_primary: 0, changed_on: day }, r);
  } else {
    if (main && (v.action === "PRIMARY" || v.primary))
      saveAccount(g, { is_primary: 0 }, main);
    if (v.action === "PRIMARY")
      saveAccount(
        g,
        { is_primary: 1, ...from },
        rows.find((x) => x.id === id),
      );
    else
      id = saveAccount(g, {
        partner_code: code,
        holder: v.holder,
        ifsc: v.ifsc,
        bank: v.bank,
        branch: v.branch,
        account_type: v.type,
        number_sealed: v.sealed,
        number_last4: v.last4,
        is_primary: Number(!!v.primary),
        proof_file_id: v.proof?.fileId ?? null,
        check_state: v.check?.state ?? "NOT_CHECKED",
        checked_name: v.check?.name ?? null,
        checked_by: v.check?.by ?? null,
        checked_on: v.check?.on ?? null,
        source: reference,
        state: "ACTIVE",
        ...from,
      });
  }
  const row = s.find("mdm_partner_banks", id);
  emit(deps, actor, "mdm.partner.bank_changed", {
    projectId,
    docNo: reference,
    partnerCode: code,
    partnerName: nameOf(s, code),
    bankId: id,
    last4: row.number_last4,
    action: v.action,
    changedOn: day,
    payableFrom: row.payable_from,
    source,
  });
  return id;
}
// A registration that is approved, or its change or renewal. The form of the
// subcontractor has its own approval; its tax numbers and its bank account are
// kept here and typed nowhere else.
export function takeRegistration(
  deps,
  actor,
  { partnerId, reference, day, form },
) {
  const s = store(deps, actor),
    g = { deps, actor, s },
    row = s.find("mdm_catalog", partnerId);
  if (!row) return;
  const { code } = row,
    old = statutoryOf(partnerRows(s, code)[0] ?? row),
    papers = Object.fromEntries(
      [
        ["panCard", "panCard"],
        ["gst", "gst0"],
        ["udyam", "udyam"],
        ["lower", "lower"],
      ].flatMap(([key, name]) => {
        const fileId = form.documents?.[name]?.fileId;
        return fileId ? [[key, { fileId, name: reference }]] : [];
      }),
    ),
    has = (list, gstin) => list.find((x) => x.gstin === gstin);
  const v = {
    ...old,
    legalName: form.panName || form.name || old.legalName,
    pan: form.pan || "",
    gstins: (form.gst ?? [])
      .filter((r) => formats.gstin.test(r.gstin ?? ""))
      .map((r) => {
        // The approval of the form checked the certificate.
        const now = has(old.gstins, r.gstin);
        return gstRow(r.gstin, {
          ...now,
          tradeName: now?.tradeName || form.tradeName || "",
          checkedOn: now?.checkedOn || day,
        });
      }),
    companyNo: form.cin || old.companyNo,
    msme:
      form.msmeNo || form.msmeCategory
        ? {
            certifiedOn: "",
            ...old.msme,
            no: form.msmeNo ?? "",
            category: form.msmeCategory ?? "",
          }
        : undefined,
    ldc: form.lowerNo
      ? {
          section: "",
          ...old.ldc,
          no: form.lowerNo,
          rateBp: form.lowerBp,
          from: form.lowerFrom,
          to: form.lowerTo,
          limitPaise: form.lowerLimitPaise,
        }
      : undefined,
    documents: { ...old.documents, ...papers },
  };
  if (JSON.stringify(v) !== JSON.stringify({ ...old })) {
    const clash = conflict(deps, s, code, {
      pan: v.pan,
      gstins: v.gstins.map((x) => x.gstin),
    });
    check(!clash, 422, clash);
    saveStatutory(g, code, v, reference);
  }
  if (!formats.ifsc.test(form.ifsc ?? "") || !form.accountNumber) return;
  const account = {
    ifsc: form.ifsc,
    number: form.accountNumber,
    last4: form.accountNumber.slice(-4),
  };
  const same = bankAccounts(s, code).find(
    (r) => r.state === "ACTIVE" && sameAccount(deps, r, account),
  );
  if (same?.is_primary) return;
  if (same)
    return saveBank(
      g,
      code,
      { action: "PRIMARY", bankId: same.id },
      { reference, day, projectId: row.project_id, source: "REGISTRATION" },
    );
  const clash = conflict(deps, s, code, { account });
  check(!clash, 422, clash);
  return saveBank(
    g,
    code,
    {
      action: "ADD",
      primary: true,
      holder: form.accountName || form.name,
      ifsc: form.ifsc,
      bank: form.bank ?? "",
      branch: form.branch ?? "",
      // The form of the subcontractor does not ask for it.
      type: "",
      sealed: sealNumber(deps, form.accountNumber),
      last4: account.last4,
      proof: form.documents?.cheque,
    },
    { reference, day, projectId: row.project_id, source: "REGISTRATION" },
  );
}
// ---- What later modules read ----
// The tax facts of a partner on a day. A part that is switched off is not read.
export function partnerTax(s, code, day) {
  const [row] = partnerRows(s, code);
  if (!row) return null;
  const v = statutoryOf(row),
    ldc = s.option("mdm.opt.ldc_tracking") ? v.ldc : null;
  return {
    code,
    name: row.name,
    legalName: v.legalName,
    pan: v.pan,
    holder: holderOf(v.pan),
    gstins: v.gstins,
    tan: v.tan,
    companyNo: v.companyNo,
    msme: (s.option("mdm.opt.msme_flag") && v.msme) || null,
    ldc: ldc && ldc.from <= day && ldc.to >= day ? ldc : null,
    section: detailsOf(row).tds ?? "",
  };
}
// The account to pay a partner into and, when it may not be paid yet, why.
export function payableAccount(s, code, day) {
  const row = bankAccounts(s, code).find((r) => r.is_primary),
    open = openChange(s, code),
    why = !row
      ? "No bank account on the partner master"
      : open?.bank
        ? "A bank change waits for approval"
        : s.option("mdm.opt.bank_check") && row.check_state !== "NAME_MATCHES"
          ? "The name on the bank account is not checked"
          : day < row.payable_from
            ? "New bank account, no payment before the cooling days end"
            : "";
  return {
    ready: !why,
    why,
    ...(row && {
      bankId: row.id,
      holder: row.holder,
      ifsc: row.ifsc,
      bank: row.bank,
      branch: row.branch,
      last4: row.number_last4,
      check: row.check_state,
      changedOn: row.changed_on,
      payableFrom: row.payable_from,
    }),
  };
}
// The full number, for a person with the right to see it or for the payment
// file of a later step. Every reading leaves a line in the audit.
export function readNumber(deps, actor, entity, row, sealed, why) {
  const number = openNumber(deps, sealed);
  audit(deps.db)(actor, {
    entity,
    entityId: row.id,
    action: "read",
    after: { event: why, partnerCode: row.partner_code },
  });
  check(number !== null, 409, "This server cannot open the account number");
  return number;
}
export const panDiffers = (v) =>
  !!v.pan && v.gstins.some((g) => gstPan(g.gstin) !== v.pan);
