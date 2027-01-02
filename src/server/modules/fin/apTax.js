import {
  aboveLimitOnly,
  holdOptionKey,
  kindSection,
} from "../../../shared/payables.js";
import { splitGst } from "../../../shared/gst.js";
import { financialYear } from "../../../shared/numbering.js";
import { gstPan } from "../../../shared/partners.js";
import { check } from "../eng/validators.js";
import { settingOf } from "../ctr/values.js";
import { partnerTax } from "../mdm/partnerMaster.js";
import { taxBook } from "../mdm/tax.js";
import { optionValue } from "./options.js";
// GST and TDS at a supplier bill. Every rate and every limit comes from the
// dated masters of the company on the day of the bill. Confirm with the tax
// adviser what those masters say.
/** The GST registration of ours that receives the supply of a project, so that
 * the credit lands in its state. */
export const ourRegistration = (s, projectId, day) =>
  s
    .all(
      "SELECT * FROM fin_gst_settings WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL AND effective_from<=? ORDER BY effective_from DESC,gstin",
      s.c,
      day,
    )
    .find((r) => JSON.parse(r.projects).includes(projectId)) ?? null;
export function lineTax(s, { projectId, day, code, taxablePaise, interstate }) {
  if (!code) return { cgst: 0, sgst: 0, igst: 0, total: taxablePaise };
  const rate = taxBook(s, projectId, day).current.get(code);
  check(rate && !rate.closed, 422, "Choose a GST code in force");
  return splitGst(taxablePaise, rate.rate, !interstate);
}
export const supplierFacts = (s, code, day) => partnerTax(s, code, day);
// The supplier's invoice as GSTR-2B has it. What was found in the statement of a
// month stands in fin_gst_moves (`markInStatement` in gst/moves.js, ERP-173); the
// upload of the statement calls it (ERP-174). Nobody says it of any other invoice.
let statement = null;
export const statementRead = () => statement;
export const registerGstStatement = (read) => {
  statement = read;
  return () => (statement = null);
};
export const inStatement = (s, bill) =>
  statement?.(s, bill) === true ||
  !!s.one(
    "SELECT 1 FROM fin_gst_moves WHERE company_id=? AND source_id=? AND kind='STATEMENT' AND deleted_at IS NULL",
    s.c,
    bill.id,
  );
/** What happens with the GST of a line. */
export function creditOf(s, bill, l) {
  if (bill.reverse_charge) return "RCM";
  if (!(l.cgst_paise + l.sgst_paise + l.igst_paise)) return "NONE";
  if (l.itc_blocked) return "BLOCKED";
  const wait = optionValue(s, holdOptionKey, { gstin: bill.our_gstin }).on;
  return wait && !inStatement(s, bill) ? "HELD" : "ELIGIBLE";
}
// ---------- TDS ----------
const sectionOn = (s, code, day) =>
  s.one(
    "SELECT * FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND code=? AND effective_from<=? AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1",
    s.c,
    code,
    day,
  );
export const defaultSection = (s, kind, facts) =>
  facts?.section || kindSection[kind] || "";
const counted = (s, where, ...v) =>
  s.one(
    `SELECT coalesce(sum(amount_paise-advance_paise),0) amount,coalesce(sum(taxed_paise),0) taxed,coalesce(sum(certificate_paise),0) certificate FROM fin_ap_tds WHERE company_id=? AND deleted_at IS NULL AND ${where}`,
    s.c,
    ...v,
  );
/** What an advance of this order was taxed for and no bill took off yet. */
export const openAdvance = (s, orderId, code) => {
  if (!orderId) return 0;
  const r = s.one(
    "SELECT coalesce(sum(CASE source WHEN 'ADVANCE' THEN amount_paise ELSE -advance_paise END),0) n FROM fin_ap_tds WHERE company_id=? AND order_id=? AND section_code=? AND deleted_at IS NULL",
    s.c,
    orderId,
    code,
  );
  return Math.max(0, r.n);
};
const cut = (paise, bp) =>
  Number((BigInt(paise) * BigInt(bp) * 2n + 10000n) / 20000n);
/** The TDS of an amount before GST on the day of the bill or of the payment,
 * whichever comes first: the rate by the holder of the PAN, the rate without a
 * PAN, the yearly threshold of the partner, and the lower deduction certificate
 * up to its limit.
 * @returns {any} */
export function tdsOf(
  s,
  { projectId, partnerCode, code, day, amountPaise, orderId = null, bill = true },
) {
  const none = {
    code: code || null,
    basePaise: 0,
    rateBp: 0,
    tdsPaise: 0,
    advancePaise: 0,
    certificatePaise: 0,
    why: "No TDS on this bill",
  };
  if (!code) return none;
  const row = sectionOn(s, code, day);
  if (!row)
    return { ...none, missing: true, why: "Not in the TDS master" };
  const own = {
      ...none,
      section: row.section,
      section2025: row.section_code_2025 || null,
      nature: row.nature,
      thresholdPaise: row.threshold_paise,
    },
    year = financialYear(day + "T06:30:00Z"),
    facts = partnerTax(s, partnerCode, day),
    // Every GSTIN has the PAN of its holder inside.
    pan = facts?.pan || gstPan(facts?.gstins?.[0]?.gstin),
    // The higher rate of the law is not assumed: Finance enters it.
    noPanBp = settingOf(s, projectId, "ctr.tax.tds_no_pan"),
    advancePaise = bill
      ? Math.min(amountPaise, openAdvance(s, orderId, code))
      : 0,
    fresh = amountPaise - advancePaise,
    so = counted(
      s,
      "partner_code=? AND financial_year=? AND section_code=?",
      partnerCode,
      year,
      code,
    ),
    limit = row.threshold_paise,
    reached = so.amount + fresh;
  let basePaise = fresh;
  if (limit) {
    if (reached <= limit)
      return {
        ...own,
        advancePaise,
        yearPaise: reached,
        why: "Below the threshold of the year",
      };
    // For goods only what is above the limit is taxed. For the other natures
    // the whole year is, so the bill that crosses the limit catches up.
    basePaise = aboveLimitOnly.includes(code)
      ? Math.min(fresh, reached - limit)
      : reached - so.taxed;
  }
  if (!pan && noPanBp == null)
    return { ...own, missing: true, why: "No PAN: enter the rate without PAN" };
  const single = ["Individual", "Hindu undivided family"].includes(
      facts?.holder ?? "",
    ),
    plain = (single ? row.individual_milli : row.other_milli) / 10,
    ldc =
      facts?.ldc && [code, row.section].includes(facts.ldc.section)
        ? facts.ldc
        : null,
    used = ldc
      ? counted(s, "partner_code=? AND certificate_no=?", partnerCode, ldc.no)
          .certificate
      : 0,
    certificatePaise =
      ldc && pan ? Math.max(0, Math.min(basePaise, ldc.limitPaise - used)) : 0,
    rateBp = pan
      ? plain
      : Math.max(plain, noPanBp ?? 0),
    tdsPaise =
      cut(certificatePaise, ldc?.rateBp ?? 0) +
      cut(basePaise - certificatePaise, rateBp);
  return {
    ...own,
    basePaise,
    advancePaise,
    rateBp:
      certificatePaise && certificatePaise === basePaise ? ldc.rateBp : rateBp,
    tdsPaise,
    yearPaise: reached,
    certificatePaise,
    certificateNo: certificatePaise ? ldc.no : null,
    certificateLeftPaise: ldc ? ldc.limitPaise - used - certificatePaise : null,
    why: !pan
      ? "No PAN: the higher rate"
      : certificatePaise
        ? "Lower deduction certificate " + ldc.no
        : single
          ? "Rate of an individual"
          : "Rate of a company or firm",
  };
}
/** Writes the TDS of one paper, once. Called in the transaction of the paper. */
export function countTds(
  s,
  t,
  { projectId, partnerCode, source, id, no, day, amountPaise, orderId = null },
) {
  if (!t.code || t.missing) return null;
  return s.save("fin_ap_tds", {
    project_id: projectId,
    partner_code: partnerCode,
    financial_year: financialYear(day + "T06:30:00Z"),
    section_code: t.code,
    source,
    source_id: id,
    source_no: no,
    order_id: orderId,
    counted_on: day,
    amount_paise: amountPaise,
    advance_paise: t.advancePaise,
    taxed_paise: t.basePaise,
    rate_bp: t.rateBp,
    tds_paise: t.tdsPaise,
    certificate_no: t.certificateNo ?? null,
    certificate_paise: t.certificatePaise,
  });
}
/** An advance to a supplier: the TDS is due at the payment, because it comes
 * before the bill. The payment page (ERP-166) calls it in its transaction. */
export function advanceTds(
  s,
  { projectId, partnerCode, code, id, no, day, amountPaise, orderId },
) {
  check(s.deps.db.isTransaction, 500, "TDS is counted with its payment");
  const t = tdsOf(s, {
    projectId,
    partnerCode,
    code,
    day,
    amountPaise,
    orderId,
    bill: false,
  });
  check(!t.missing, 409, "No TDS rate in force");
  countTds(s, t, {
    projectId,
    partnerCode,
    source: "ADVANCE",
    id,
    no,
    day,
    amountPaise,
    orderId,
  });
  return { ...t, netPaise: amountPaise - t.tdsPaise };
}
