import { ewayFrom, ewayFromPaise } from "../../../shared/stores.js";
import { check } from "../eng/validators.js";
import { itemTaxCode, taxBook } from "../mdm/tax.js";
import { share } from "./posting.js";
// Two GST registrations of the company are two taxable persons, so a transfer
// between them is a supply with an invoice. Confirm with the tax adviser.
export const setting = (s, projectId, code) =>
  s.one(
    "SELECT setting_value v FROM core_parameters WHERE company_id=? AND project_id=? AND code=? AND state='Live' AND deleted_at IS NULL",
    s.c,
    projectId,
    code,
  )?.v;
export const registrationOf = (s, projectId, day) =>
  s.one(
    `SELECT * FROM fin_gst_settings WHERE company_id=? AND state='ACTIVE' AND effective_from<=? AND deleted_at IS NULL
     AND EXISTS(SELECT 1 FROM json_each(projects) j WHERE j.value=?) ORDER BY effective_from DESC LIMIT 1`,
    s.c,
    day,
    projectId,
  );
export function gstOf(s, t, lines, day) {
  const none = {
    supply: false,
    eway: false,
    igstPaise: 0,
    taxSplit: {},
    rates: [],
  };
  if (t.project_id === t.to_project_id) return none;
  const from = registrationOf(s, t.project_id, day),
    to = registrationOf(s, t.to_project_id, day);
  for (const [r, projectId] of [
    [from, t.project_id],
    [to, t.to_project_id],
  ])
    check(r, 422, "Finance has not set the GST registration of " + projectId);
  if (from.gstin === to.gstin) return { ...none, from, to };
  // The first two digits of a GSTIN are its state.
  const inter = from.gstin.slice(0, 2) !== to.gstin.slice(0, 2),
    { current, hsn } = taxBook(s, t.project_id, day),
    rates = lines.map((l) => {
      const item = s.find("mdm_items", l.item_id),
        tax = current.get(itemTaxCode(s, t.project_id, item, hsn));
      check(tax && !tax.closed, 422, item.name + " has no GST rate in force");
      return { lineId: l.id, code: tax.code, tax, paise: l.value_paise };
    }),
    // Per cent with four decimals, so that half rates stay exact.
    part = (key) =>
      rates.reduce(
        (n, r) => n + share(r.paise, Math.round(r.tax[key] * 10000), 1000000),
        0,
      ),
    taxSplit = inter
      ? { igstPaise: part("igst") }
      : { cgstPaise: part("cgst"), sgstPaise: part("sgst") },
    value = lines.reduce((n, l) => n + l.value_paise, 0),
    least =
      Number(setting(s, t.project_id, ewayFrom) ?? ewayFromPaise) ||
      ewayFromPaise;
  return {
    supply: true,
    from,
    to,
    eway: value >= least,
    ewayFrom: least,
    igstPaise: taxSplit.igstPaise ?? 0,
    taxSplit,
    rates: rates.map(({ lineId, code, tax }) => ({
      lineId,
      code,
      percent: tax.rate,
    })),
  };
}
