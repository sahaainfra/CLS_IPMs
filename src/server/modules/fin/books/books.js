import {
  books,
  manualReasons,
  paperTypes,
  typeOfVoucher,
  voucherType,
  voucherTypes,
} from "../../../../shared/finBooks.js";
import { noteType } from "../../../../shared/payables.js";
import { check } from "../../eng/validators.js";
import { salaryFree } from "../salary.js";
import { paperLinks } from "../trace.js";
import { bookScope, days, seen } from "./access.js";
import { bankBook, cashBook, most } from "./ledger.js";
// The books that an auditor reads first. Each one is read from the posted
// journals, or for the two tax registers from the approved bills, and every
// line opens its voucher.
const size = 100,
  monthStart = (to) => to.slice(0, 7) + "-01",
  quoted = (x) => "'" + x + "'",
  // The type of a voucher as SQL, the same as typeOfVoucher.
  typeSql = `CASE WHEN j.voucher_type<>'JV' AND j.voucher_type IN (${Object.keys(voucherTypes).map(quoted).join()}) THEN j.voucher_type ${Object.entries(
    paperTypes,
  )
    .map(([k, v]) => `WHEN j.source_type='${k}' THEN '${v}'`)
    .join(" ")} WHEN j.module='pay' THEN 'PAY' ELSE 'JV' END`;
/** GET /fin/books/:book */
export function readBook(deps, a, book, q = {}) {
  check(Object.hasOwn(books, book), 404, "Book not found");
  const g = bookScope(deps, a, q.projectId),
    period = days(deps, q, book === "day" ? (to) => to : monthStart),
    gstin = q.gstin ? String(q.gstin) : null,
    take = q.all === true ? most + 1 : size,
    page = take === size ? Math.max(1, Number.parseInt(q.page, 10) || 1) : 1,
    registrations = g.s.all(
      "SELECT gstin FROM fin_gst_settings WHERE company_id=? AND deleted_at IS NULL ORDER BY gstin",
      g.s.c,
    );
  check(
    !gstin || registrations.some((r) => r.gstin === gstin),
    422,
    "Choose one of our GST registrations",
  );
  const more = {
    day: () => vouchers(g, { ...period, gstin, page, take, q }),
    journal: () =>
      vouchers(g, { ...period, gstin, page, take, q, type: "JV" }),
    cash: () => ({ accounts: cashBook(g, { ...period, gstin, page }, take) }),
    bank: () => ({ accounts: bankBook(g, { ...period, gstin, page }, take) }),
    purchase: () => register(purchases(g, period), gstin),
    sales: () => register(sales(g, period), gstin),
  }[book]();
  return {
    book,
    ...period,
    gstin,
    gstins: registrations.map((r) => r.gstin),
    ...more,
  };
}
function vouchers(g, { from, to, gstin, page, take, q, type = null }) {
  const { s, actor } = g,
    { asked } = g,
    mine = seen(g, "j"),
    where = ["j.company_id=?", "j.posting_date BETWEEN ? AND ?"],
    values = [s.c, from, to];
  // A project shows also the vouchers of another place with a line on it.
  if (asked) {
    where.push(
      "(j.project_id=? OR EXISTS(SELECT 1 FROM fin_journal_lines l WHERE l.journal_id=j.id AND l.project_id=?))",
    );
    values.push(asked, asked);
  } else {
    where.push(mine.sql);
    values.push(...mine.values);
  }
  if (gstin) {
    where.push(
      "EXISTS(SELECT 1 FROM fin_journal_lines l WHERE l.journal_id=j.id AND l.gstin=?)",
    );
    values.push(gstin);
  }
  if (type) {
    where.push(typeSql + "=?");
    values.push(type);
  }
  if (q.manual === "true" || q.manual === true) {
    where.push("j.source_type=?");
    values.push(voucherType);
  }
  const base = `FROM fin_journals j LEFT JOIN fin_vouchers v ON v.id=j.source_id AND v.company_id=j.company_id AND j.source_type='${voucherType}' WHERE ${where.join(" AND ")}`,
    sums = s.all(
      `SELECT j.module,j.project_id,count(*) n,sum(j.debit_paise) paise ${base} GROUP BY 1,2`,
      ...values,
    ),
    free = sums.every((r) => salaryFree(actor, r.module, r.project_id)),
    count = sums.reduce((n, r) => n + r.n, 0),
    rows = s.all(
      `SELECT j.*,v.reason manual,(SELECT u.name FROM iam_users u WHERE u.id=v.created_by) maker,
        (SELECT r.number FROM fin_journals r WHERE r.reverses_id=j.id) back ${base} ORDER BY j.posting_date,j.number LIMIT ${Number(take)} OFFSET ${(page - 1) * take}`,
      ...values,
    ),
    paper = paperLinks(
      s,
      actor,
      rows.map((j) => ({ type: j.source_type, id: j.source_id })),
    );
  return {
    count,
    page,
    more: page * take < count,
    hidden: !free,
    // The debits of the vouchers, which are their credits too.
    totalPaise: free ? sums.reduce((n, r) => n + r.paise, 0) : null,
    rows: rows.map((j) => {
      const open = salaryFree(actor, j.module, j.project_id);
      return {
        id: j.id,
        number: j.number,
        type: typeOfVoucher(j),
        day: j.posting_date,
        module: j.module,
        project: j.project_id,
        sourceNo: j.source_no,
        narration: open ? j.narration : j.source_no,
        amountPaise: open ? j.debit_paise : null,
        state:
          j.kind === "REVERSAL" ? "REVERSAL" : j.back ? "REVERSED" : "POSTED",
        reversedBy: j.back ?? null,
        maker: j.maker ?? null,
        reason: j.manual ? manualReasons[j.manual] : null,
        paper: paper(j.source_type, j.source_id),
      };
    }),
  };
}
const taxes = ["taxablePaise", "cgstPaise", "sgstPaise", "igstPaise", "totalPaise", "creditPaise"];
function register(all, gstin) {
  const rows = gstin ? all.filter((r) => r.ourGstin === gstin) : all,
    sum = (list) =>
      Object.fromEntries(
        taxes.map((k) => [k, list.reduce((n, r) => n + r[k], 0)]),
      );
  return {
    count: rows.length,
    rows,
    totals: sum(rows),
    byGstin: [...new Set(rows.map((r) => r.ourGstin))]
      .sort()
      .map((x) => ({
        gstin: x,
        ...sum(rows.filter((r) => r.ourGstin === x)),
      })),
  };
}
/** The approved bills of suppliers and the debit notes to them, by the day they
 * entered the books. The credit is the GST that no rule blocks. Whether an
 * invoice stands in GSTR-2B is told by the GST page. */
function purchases(g, { from, to }) {
  const { s } = g,
    codes = JSON.stringify(g.codes),
    bills = s.all(
      `SELECT b.*,sum(CASE WHEN l.itc_blocked=1 THEN 0 ELSE l.cgst_paise+l.sgst_paise+l.igst_paise END) credit,sum(l.itc_blocked) blocked,count(*) n,
        (SELECT j.number FROM fin_journals j WHERE j.company_id=b.company_id AND j.source_id=b.id AND j.source_type IN ('FIN_AP_BILL','FIN_AP_DIRECT') AND j.kind<>'REVERSAL' ORDER BY j.number DESC LIMIT 1) journal
       FROM fin_ap_bills b JOIN fin_ap_bill_lines l ON l.bill_id=b.id AND l.deleted_at IS NULL
       WHERE b.company_id=? AND b.state='APPROVED' AND b.approved_on BETWEEN ? AND ? AND b.project_id IN (SELECT value FROM json_each(?)) AND b.deleted_at IS NULL GROUP BY b.id`,
      s.c,
      from,
      to,
      codes,
    ),
    notes = s.all(
      `SELECT n.*,b.our_gstin,b.partner_gstin,b.partner_name,b.invoice_no,b.invoice_date,
        (SELECT j.number FROM fin_journals j WHERE j.company_id=n.company_id AND j.source_id=n.id AND j.source_type='${noteType}' AND j.kind<>'REVERSAL' ORDER BY j.number DESC LIMIT 1) journal
       FROM fin_ap_debit_notes n JOIN fin_ap_bills b ON b.id=n.bill_id
       WHERE n.company_id=? AND n.state='APPROVED' AND n.approved_on BETWEEN ? AND ? AND n.project_id IN (SELECT value FROM json_each(?)) AND n.deleted_at IS NULL`,
      s.c,
      from,
      to,
      codes,
    );
  const common = (r) => ({
    id: r.id,
    day: r.approved_on,
    number: r.number,
    project: r.project_id,
    party: r.partner_name,
    partyGstin: r.partner_gstin,
    ourGstin: r.our_gstin,
    invoiceNo: r.invoice_no,
    invoiceDate: r.invoice_date,
    journal: r.journal,
  });
  // The credit that a note takes back is that of the lines it stands on.
  const blocked = new Map(
    s
      .all(
        "SELECT l.id,l.itc_blocked FROM fin_ap_bill_lines l WHERE l.company_id=? AND l.itc_blocked=1",
        s.c,
      )
      .map((l) => [l.id, true]),
  );
  return [
    ...bills.map((b) => {
      const gst = b.cgst_paise + b.sgst_paise + b.igst_paise;
      return {
        ...common(b),
        type: "PI",
        taxablePaise: b.taxable_paise,
        cgstPaise: b.cgst_paise,
        sgstPaise: b.sgst_paise,
        igstPaise: b.igst_paise,
        totalPaise: b.total_paise,
        creditPaise: b.credit,
        credit: b.reverse_charge
          ? "REVERSE"
          : !gst
            ? "NONE"
            : !b.credit
              ? "BLOCKED"
              : b.credit < gst
                ? "PART"
                : "CREDIT",
      };
    }),
    ...notes.map((n) => {
      const lines = JSON.parse(n.lines_json),
        gst = (list) =>
          list.reduce((x, l) => x + l.cgstPaise + l.sgstPaise + l.igstPaise, 0),
        credit = gst(lines.filter((l) => !blocked.has(l.lineId))),
        all = gst(lines);
      return {
        ...common(n),
        type: "DN",
        taxablePaise: -n.taxable_paise,
        cgstPaise: -n.cgst_paise,
        sgstPaise: -n.sgst_paise,
        igstPaise: -n.igst_paise,
        totalPaise: -n.total_paise,
        creditPaise: -credit,
        credit: !all
          ? "NONE"
          : !credit
            ? "BLOCKED"
            : credit < all
              ? "PART"
              : "CREDIT",
      };
    }),
  ].sort(
    (x, y) => x.day.localeCompare(y.day) || x.number.localeCompare(y.number),
  );
}
/** @type {Set<(g:any,period:{from:string,to:string})=>any[]>} */
const salesPapers = new Set();
/** The step that makes the tax invoices and the credit notes joins here with
 * rows of the same shape as those of the purchase register. */
export const registerSalesPapers = (read) => {
  salesPapers.add(read);
  return () => salesPapers.delete(read);
};
const sales = (g, period) =>
  [...salesPapers].flatMap((read) => read(g, period));
