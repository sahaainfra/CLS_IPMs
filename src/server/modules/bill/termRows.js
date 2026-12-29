// The billing terms of a contract as rows to read. A term that Step 11 holds is
// read from the contract each time and is never copied; the others come from
// the version of bill_contract_terms that is shown.
import { ownFields, termCards } from "../../../shared/billTerms.js";
const absent = "Not in contract";
// ---------- what stands here ----------
const flag = (v) => (v == null ? null : !!v),
  bit = (v) => (v == null ? null : Number(v));
const columns = {
  cutOffDay: "cut_off_day",
  certificationDays: "certification_days",
  extraOnAccountBp: "extra_on_account_bp",
  sacCode: "sac_code",
  lateInterestBp: "late_interest_bp",
  registersRule: "registers_rule",
};
const flags = {
  stagePartClaim: "stage_part_claim",
  labourDocuments: "labour_documents",
};
// A version of the terms as values by key. A key without a value is left out.
export function ownValues(row) {
  if (!row) return {};
  const chain = JSON.parse(row.certifying_chain_json),
    all = {
      ...JSON.parse(row.more_json),
      certifyingChain: chain.length ? chain : null,
      checkShare: row.check_share_json ? JSON.parse(row.check_share_json) : null,
    };
  for (const [key, column] of Object.entries(columns)) all[key] = row[column];
  for (const [key, column] of Object.entries(flags)) all[key] = flag(row[column]);
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v != null));
}
export function asColumns({ certifyingChain, checkShare, ...values }) {
  const out = {
    certifying_chain_json: JSON.stringify(certifyingChain ?? []),
    check_share_json: checkShare ? JSON.stringify(checkShare) : null,
  };
  for (const [key, column] of Object.entries(columns)) {
    out[column] = values[key] ?? null;
    delete values[key];
  }
  for (const [key, column] of Object.entries(flags)) {
    out[column] = bit(values[key]);
    delete values[key];
  }
  return { ...out, more_json: JSON.stringify(values) };
}
export const same = (a, b) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// ---------- what Step 11 holds ----------
// Every key that the contract of Step 11 answers, with its value. A page that
// sends one of them with another value is refused (contractTerms.js).
export function projectValues(contract, terms) {
  const saved = JSON.parse(contract.terms || "{}"),
    part = (name) => {
      const v = saved[name];
      return v && v !== absent && !Array.isArray(v) ? v : {};
    },
    advance = saved["Mobilisation advance"] === absent ? null : contract;
  return {
    billCycle: contract.bill_cycle || null,
    paymentDays: contract.payment_days,
    minimumPaise: terms.minimumPaise,
    mobilisationBp: advance?.advance_bp || null,
    mobilisationInstalments: part("Mobilisation advance").Instalments || null,
    mobilisationGuarantee: part("Mobilisation advance").Guarantee || null,
    mobilisationInterest: (advance?.advance_bp && advance.advance_interest) || null,
    recoveryBand: (advance?.advance_bp && advance.recovery_band) || null,
    securedBp: terms.securedBp,
    securedBasis: part("Secured advance").Basis || null,
    securedRecovery: part("Secured advance").Recovery || null,
    retentionBp: contract.retention_bp || null,
    retentionLimitBp: contract.retention_limit_bp,
    retentionRelease: contract.retention_release || null,
    securityBp: terms.securityBp,
    securityLimitBp: contract.security_limit_bp,
    securityRelease: part("Security deposit").Release || null,
    performanceGuaranteeBp: contract.guarantee_bp || null,
    gstBp: terms.gstBp,
    tdsBp: terms.tdsBp,
    gstTdsBp: terms.gstTdsBp,
    cessBp: terms.cessBp,
    priceVariation: terms.priceVariation,
    priceBasis: (terms.priceVariation && contract.price_basis) || null,
    priceBaseMonth: part("Price escalation")["Base month"] || null,
    deviationBp: terms.deviationBp,
    deviationRule: part("Deviation limit").Rule || null,
    consumption: terms.consumption.length ? terms.consumption : null,
  };
}
// `needed`: the row shows without a value too, with the words "Not in contract".
const projectRows = [
  ["CYCLE", "billCycle", "Bill cycle", "TEXT", true],
  ["CYCLE", "paymentDays", "Payment after certification", "DAYS", true],
  ["CYCLE", "minimumPaise", "Minimum interim bill", "MONEY", true],
  ["ADVANCES", "mobilisationBp", "Mobilisation advance", "PERCENT", true],
  ["ADVANCES", "mobilisationInstalments", "Instalments", "TEXT"],
  ["ADVANCES", "mobilisationGuarantee", "Guarantee", "TEXT"],
  ["ADVANCES", "mobilisationInterest", "Interest", "TEXT"],
  ["ADVANCES", "recoveryBand", "Recovery", "TEXT"],
  ["ADVANCES", "securedBp", "Secured advance", "PERCENT", true],
  ["ADVANCES", "securedBasis", "Basis", "TEXT"],
  ["ADVANCES", "securedRecovery", "Recovery of the secured advance", "TEXT"],
  ["SECURITY", "retentionBp", "Retention", "PERCENT", true],
  ["SECURITY", "retentionLimitBp", "Retention limit, of the contract value", "PERCENT"],
  ["SECURITY", "retentionRelease", "Release of retention", "TEXT"],
  ["SECURITY", "securityBp", "Security deposit", "PERCENT", true],
  ["SECURITY", "securityLimitBp", "Security deposit limit, of the contract value", "PERCENT"],
  ["SECURITY", "securityRelease", "Release of the security deposit", "TEXT"],
  ["SECURITY", "performanceGuaranteeBp", "Performance guarantee", "PERCENT", true],
  ["TAX", "gstBp", "GST", "PERCENT", true],
  ["TAX", "tdsBp", "Income tax TDS", "PERCENT", true, "tds"],
  ["TAX", "gstTdsBp", "GST TDS", "PERCENT", true, "gst_tds"],
  ["TAX", "cessBp", "Labour cess", "PERCENT", true, "labour_cess"],
  ["PRICE", "priceVariation", "Price variation", "YESNO", true],
  ["PRICE", "priceBasis", "Basis", "TEXT"],
  ["PRICE", "priceBaseMonth", "Base month", "MONTH"],
  ["DEVIATION", "deviationBp", "Deviation limit", "PERCENT", true],
  ["DEVIATION", "deviationRule", "Deviation rule", "TEXT"],
  ["DEVIATION", "consumption", "Material consumption", "BANDS", true],
];
export const projectLabel = (key) => projectRows.find((r) => r[1] === key)?.[2];
// The version in which the value that is shown came.
function since(key, values, earlier) {
  let revision = values.revision;
  for (const v of earlier) {
    if (!same(v.values[key], values.values[key])) break;
    revision = v.revision;
  }
  return revision;
}
// shown:   { revision, values } of the version on the page
// earlier: the approved versions before it, the newest first
// opt:     the options of Client billing for this contract
export function termRows({ contract, terms, opt, shown, earlier, before }) {
  const held = projectValues(contract, terms),
    settings = { certificationDays: opt("certification_days") },
    list = [
      ...projectRows.map(([card, key, label, kind, needed, option]) => {
        const value = held[key] ?? null;
        return value === null && !needed
          ? null
          : {
              card,
              key,
              label,
              kind,
              value,
              source: "PROJECT",
              version: contract.version,
              ...(option && { switch: opt(option) === true, adviser: true }),
              ...(key === "gstBp" && { adviser: true }),
            };
      }),
      ...ownFields.map(({ card, key, label, kind }) => {
        const own = shown?.values[key] ?? null,
          value = own ?? settings[key] ?? null;
        return {
          card,
          key,
          label,
          kind,
          value,
          source: own === null && value !== null ? "SETTINGS" : "HERE",
          version: own === null ? null : since(key, shown, earlier),
          ...(before && !same(before[key], own) && { before: before[key] ?? null }),
        };
      }),
    ].filter(Boolean);
  return Object.entries(termCards).map(([key, title]) => ({
    key,
    title,
    rows: list.filter((r) => r.card === key).map(({ card, ...r }) => r),
  }));
}
