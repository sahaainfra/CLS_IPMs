import { queuePosting } from "../../src/server/platform/events/index.js";
import { repository } from "../../src/server/platform/workflow/repository.js";
import { writeJournal } from "../../src/server/modules/fin/journals.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
// Papers with GST for the tests of the GST ledgers, on the server and in the browser:
// an approved bill with its entry, and the tax of an invoice of ours, which its
// module posts (ERP-139). The figures of the prompt are `november26`.
export const south = "36AAKCC4821M1Z3",
  coast = "37AAKCC4821M1Z1",
  lake = "LVR-A",
  road = "NH44-B";
export function gstStory({ db, deps }) {
  const s = store(deps, { companyId: "CLS", userId: "CLS:lakshmi.v" }),
    person = store(deps, { companyId: "CLS", userId: "system" }).person("CLS:lakshmi.v");
  let n = 0;
  const queued = (event, payload) =>
    atomic(db, () => {
      const doc = { taxSplit: {}, ...payload },
        { id: eventId } = repository(db).insert("outbox", person, "2026-12-18T05:00:00Z", {
          event,
          payload: JSON.stringify(doc),
        });
      queuePosting(deps, person, { ...doc, eventId, module: "fin", eventName: event });
    });
  // An approved supplier bill of a day, with its entry in the books.
  function bill({ no, day, taxable, cgst = 0, sgst = 0, igst = 0, reverse = 0, blocked = false, head = "SITE", project = lake, gstin = south, partner = "SKA", name = "Sai Krishna Aggregates", theirs = "36AASKA1234F1Z5", invoiceDate = day }) {
    const tax = cgst + sgst + igst,
      interstate = +(igst > 0),
      id = s.save("fin_ap_bills", {
        project_id: project,
        number: "APB/T/" + ++n,
        kind: "DIRECT",
        state: "APPROVED",
        partner_code: partner,
        partner_name: name,
        partner_gstin: theirs,
        our_gstin: gstin,
        interstate,
        invoice_no: no,
        invoice_key: no.replace(/\W/g, ""),
        invoice_date: invoiceDate,
        received_on: invoiceDate,
        financial_year: "2026-27",
        place: "HO",
        department: "Accounts",
        expense_head: head,
        reverse_charge: +(reverse > 0),
        taxable_paise: taxable,
        cgst_paise: cgst,
        sgst_paise: sgst,
        igst_paise: igst,
        reverse_paise: reverse,
        total_paise: taxable + tax,
        tds_json: JSON.stringify({ tdsPaise: 0, advancePaise: 0 }),
        approved_on: day,
      });
    s.save("fin_ap_bill_lines", {
      project_id: project,
      bill_id: id,
      position: 1,
      description: no,
      quantity_milli: 1000,
      unit: "lump sum",
      rate_paise: taxable,
      taxable_paise: taxable,
      cgst_paise: cgst,
      sgst_paise: sgst,
      igst_paise: igst,
      reverse_paise: reverse,
      itc_blocked: +blocked,
      itc_reason: blocked ? "Section 17(5): Food and refreshments" : null,
      cost_code: "SOH-UTIL",
    });
    queued("ap.expense.approved", {
      projectId: project,
      docType: "FIN_AP_DIRECT",
      docId: id,
      docNo: "APB/T/" + n,
      postingDate: day,
      amountPaise: taxable + tax,
    });
    return id;
  }
  const accountId = (code) =>
      db.prepare("SELECT id FROM fin_accounts WHERE company_id='CLS' AND code=?").get(code).id;
  // The tax of an invoice of ours, as its module will post it.
  function output({ no, day, cgst = 0, sgst = 0, igst = 0, gstin = south, project = lake, back = false }) {
    const tax = cgst + sgst + igst,
      [dr, cr] = back ? ["creditPaise", "debitPaise"] : ["debitPaise", "creditPaise"];
    atomic(db, () =>
      writeJournal(s, {
        projectId: project,
        kind: "POSTING",
        postingDate: day,
        module: "bill",
        sourceType: "BILL_TAX_INVOICE",
        sourceId: no,
        sourceNo: no,
        sourceKey: "invoice:" + no,
        narration: "Tax invoice " + no,
        lines: [
          { accountId: accountId("240018"), [dr]: tax, gstin, project, partner: { code: "LHC", name: "Lakeview Housing" } },
          ...[["240007", cgst], ["240008", sgst], ["240009", igst]]
            .filter(([, x]) => x)
            .map(([code, x]) => ({ accountId: accountId(code), [cr]: x, gstin, project })),
        ],
      }),
    );
  }
  return { bill, output, accountId };
}
/** November 2026 of the prompt: output, credit in GSTR-2B, a cement bill that is not in
 * it, staff food, and the freight of a transporter under reverse charge. */
export function november26({ bill, output }) {
  output({ no: "TI/26-27/0041", day: "2026-11-29", cgst: 364770000, sgst: 364770000 });
  output({ no: "TI/26-27/0042", day: "2026-11-30", cgst: 232200000, sgst: 232200000, gstin: coast, project: road });
  return {
    good: bill({ no: "SKA/88", day: "2026-11-10", taxable: 2665283333, cgst: 239875500, sgst: 239875500 }),
    held: bill({ no: "GCA/1187", day: "2026-11-25", taxable: 357500000, cgst: 32175000, sgst: 32175000, partner: "GCA", name: "Godavari Cement Agencies" }),
    food: bill({ no: "MESS/11", day: "2026-11-28", taxable: 52800000, cgst: 1320000, sgst: 1320000, blocked: true, head: "FOOD" }),
    freight: bill({ no: "SRL/77", day: "2026-11-20", taxable: 129600000, reverse: 6480000, head: "TRANSPORT", partner: "SRW", name: "Srinivasa Roadlines", theirs: null }),
    there: bill({ no: "RSS/9", day: "2026-11-12", taxable: 1733583333, cgst: 156022500, sgst: 156022500, gstin: coast, project: road, partner: "RSS", name: "Rayalaseema Steel Stockists" }),
  };
}
