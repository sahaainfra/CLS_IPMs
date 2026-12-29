import { workflow } from "../../src/server/platform/workflow/service.js";
import { token } from "../../src/server/platform/auth/crypto.js";
import { store } from "../../src/server/modules/updates/store.js";
import { newVersion } from "../../src/server/modules/proc/terms.js";
import {
  changeTerms,
  orderTerms,
  termsInForce,
} from "../../src/server/modules/proc/orderTerms.js";
import {
  acceptTerms,
  acknowledgeOrder,
  keepLink,
} from "../../src/server/modules/proc/vendorLinks.js";
import { libraryType } from "../../src/shared/orderTerms.js";
// Examples only. The company's legal adviser reviews them before real use.
// Code, category, title, kinds of order, mandatory, text.
const all = ["PO", "HIRE", "SERVICE", "RC"],
  goods = ["PO", "RC"],
  work = ["HIRE", "SERVICE"];
const first = [
  ["P-01", "PAYMENT", "Payment", goods, 1, "Payment is made {{creditDays}} days from goods received at {{deliverySite}}, against a correct invoice and the goods receipt note."],
  ["P-02", "PAYMENT", "Payment of bills", work, 1, "Payment follows the payment term of this order, against a bill for the work or the hours that the site has signed."],
  ["P-03", "PAYMENT", "Accepted quantity only", goods, 0, "Only the quantity that is received and accepted at the site store is paid."],
  ["P-04", "PAYMENT", "Tax deducted at source", all, 0, "Tax is deducted at source as the law asks on the day of payment, and the certificate is given to the vendor."],
  ["P-05", "PAYMENT", "No advance", all, 0, "No advance is paid on this order unless the order itself says so."],
  ["T-01", "PRICE", "Firm price", all, 1, "The rates of this order are firm until everything is supplied. No escalation is paid."],
  ["T-02", "PRICE", "GST shown separately", all, 1, "GST is shown separately on the invoice, with the HSN or SAC code, at the rate in force on the date of the invoice."],
  ["T-03", "PRICE", "What the rate includes", goods, 0, "The price basis is {{priceBasis}}. Loading, transport and insurance up to that point are in the rate."],
  ["D-01", "DELIVERY", "Place of delivery", goods, 1, "The goods are delivered at {{deliverySite}} on the dates of the delivery schedule."],
  ["D-02", "DELIVERY", "Notice before a load", goods, 0, "The vendor tells the site store one working day before each load, with the vehicle number and the quantity."],
  ["D-03", "DELIVERY", "Unloading", goods, 0, "The vendor brings the goods to the unloading point. The site unloads them within the day of arrival."],
  ["D-04", "DELIVERY", "E-way bill", goods, 0, "Every load that needs one comes with a valid e-way bill that names this order."],
  ["D-05", "DELIVERY", "Weighment", goods, 0, "Goods sold by weight are weighed at the weighbridge named by the site. The site weight decides the quantity."],
  ["Q-01", "QUALITY", "Test certificates", goods, 1, "A test certificate of the maker comes with every lot."],
  ["Q-02", "QUALITY", "Grade and standard", goods, 0, "The goods follow the grade and the Indian Standard written on this order. Bars and bags carry the mark of the maker."],
  ["Q-03", "QUALITY", "Tests in our laboratory", goods, 0, "The site may test samples of any load in its own laboratory. A load that fails is taken back."],
  ["Q-04", "QUALITY", "Third-party test per lot", goods, 0, "One sample of each lot is tested by an outside laboratory."],
  ["Q-05", "QUALITY", "Age of cement", goods, 0, "Cement is not older than six weeks from the week of packing on the day it is delivered."],
  ["Q-06", "QUALITY", "Rejection and replacement", goods, 1, "Rejected goods are taken back by the vendor."],
  ["W-01", "WARRANTY", "Warranty of the goods", goods, 0, "The vendor replaces or makes good, at no cost to us, goods that prove defective within {{warrantyMonths}} months from goods received."],
  ["W-02", "WARRANTY", "Machine fit for work", ["HIRE"], 0, "The machine comes in working order with its fitness papers, and the vendor keeps it so during the hire."],
  ["W-03", "WARRANTY", "Warranty of the work", ["SERVICE"], 0, "The vendor corrects, at no cost to us, a defect of the work found within {{warrantyMonths}} months from its completion."],
  ["L-01", "LATE", "Late delivery", goods, 1, "For each week of delay {{ldPctPerWeek}} % of the value of the delayed goods is deducted, up to {{ldCapPct}} % of the value of the order."],
  ["L-02", "LATE", "Breakdown of the machine", ["HIRE"], 0, "No hire is paid for the time a machine stands because of its own breakdown."],
  ["B-01", "DOCUMENTS", "Invoice", all, 1, "The invoice names {{poNo}}, the quantity and the HSN or SAC code, and carries the IRN where e-invoicing applies."],
  ["B-02", "DOCUMENTS", "Challan and weighbridge slip", goods, 0, "Every load comes with a delivery challan and, for goods sold by weight, the weighbridge slip."],
  ["I-01", "INSURANCE", "Risk until unloading", goods, 0, "The goods travel at the risk of the vendor until they are unloaded at {{deliverySite}}."],
  ["I-02", "INSURANCE", "Insurance of machine and people", work, 0, "The vendor insures its machine and its people for the time of this order and shows the papers before the work starts."],
  ["S-01", "SAFETY", "Protective equipment and induction", all, 1, "The people of the vendor wear helmet, shoes and vest on the site and take the safety induction before they work or unload."],
  ["S-02", "SAFETY", "Safe unloading", goods, 0, "Unloading starts only when the site supervisor has cleared the area."],
  ["S-03", "SAFETY", "Operator and machine papers", ["HIRE"], 0, "The operator holds a valid licence, and the inspection papers of the machine stay with it on the site."],
  ["C-01", "CANCEL", "Short-close by notice", all, 0, "We may close the balance of this order with a written notice of 7 days. What is supplied until then is paid."],
  ["C-02", "CANCEL", "Cancellation for default", all, 0, "We may cancel the balance when the vendor does not supply after a written reminder."],
  ["J-01", "DISPUTES", "Jurisdiction", all, 1, "The courts at Hyderabad decide on this order."],
  ["J-02", "DISPUTES", "Settlement by talks", all, 0, "A dispute first goes to the two managements, who try to settle it within 30 days."],
  ["G-01", "GENERAL", "This order stands", all, 0, "This order and its annexure stand over any other paper of the vendor. A change is valid only in writing."],
];
// The second version says who pays, the third adds what sites asked for.
const second = [
  ["Q-01", "QUALITY", "Test certificates", goods, 1, "A test certificate of the maker comes with every lot. A load without it is not unloaded."],
  ["Q-04", "QUALITY", "Third-party test per lot", goods, 0, "One sample of each lot is tested by an outside laboratory. The vendor bears the cost of a test that fails."],
  ["Q-06", "QUALITY", "Rejection and replacement", goods, 1, "Rejected goods are taken back within 7 days and replaced at the cost of the vendor."],
];
const third = [
  ["Q-01", "QUALITY", "Test certificates", goods, 1, "A test certificate of the maker comes with every lot and names the lot number. A load without it is not unloaded."],
  ["P-06", "PAYMENT", "Statement of account", all, 0, "The vendor sends a statement of account once a quarter. A difference is told within 15 days."],
  ["B-03", "DOCUMENTS", "Certificates with the invoice", goods, 0, "The invoice is complete only with the test certificates of the goods it bills."],
  ["G-02", "GENERAL", "No sub-letting", all, 0, "The vendor does not give this order or a part of it to another firm without our written consent."],
  // From the contract of the bridge.
  ["Q-07", "QUALITY", "Third-party testing by the contract", goods, 0, "Tests are made by the outside laboratory that the contract of {{project}} names, at the frequency it asks for."],
  ["Q-08", "QUALITY", "Inspection by the client", goods, 0, "The client and its engineer may inspect the goods at the works of the vendor and at the site at any time."],
  ["L-03", "LATE", "Back-to-back late delivery", goods, 0, "A deduction that the client makes because these goods came late is passed on to the vendor, within the limit of this order."],
];
const steel = ["P-01", "T-01", "T-02", "D-01", "D-02", "D-04", "D-05", "Q-01", "Q-02", "Q-04", "Q-06", "W-01", "L-01", "B-01", "S-01", "J-01"];
const supply = { ldWeekBp: 50, ldCapBp: 500, warrantyMonths: 12 };
const templates = [
  ["Cement and binders", "PO", "CEM", ["P-01", "T-01", "T-02", "D-01", "D-02", "D-04", "Q-01", "Q-05", "Q-06", "W-01", "L-01", "B-01", "S-01", "J-01"], supply],
  ["Steel", "PO", "STL", steel, supply],
  ["Aggregates and sand", "PO", "AGG", ["P-01", "T-01", "T-02", "D-01", "D-05", "Q-03", "Q-06", "L-01", "B-01", "B-02", "S-01", "J-01"], { ldWeekBp: 50, ldCapBp: 500 }],
  ["Hire of machinery", "HIRE", "HIR", ["P-02", "P-04", "T-01", "T-02", "W-02", "L-02", "B-01", "I-02", "S-01", "S-03", "C-01", "C-02", "J-01", "J-02", "G-01"], {}],
  ["Services", "SERVICE", "SRV", ["P-02", "P-04", "T-01", "T-02", "W-03", "B-01", "I-02", "S-01", "C-01", "J-01", "G-01"], { warrantyMonths: 6 }],
];
const clause = ([code, category, title, appliesTo, mandatory, text]) => ({
  code,
  category,
  title,
  appliesTo,
  mandatory: !!mandatory,
  text,
});
// `clock` sets the time of the story, `person` gives an actor by login.
export function seedTermsLibrary(deps, person, clock) {
  const s = store(deps, { companyId: "CLS" }),
    f = workflow(deps),
    maker = person("rajesh.b");
  const inForce = (no) =>
    s.one(
      "SELECT 1 FROM proc_tc_versions WHERE company_id=? AND library_no=?",
      s.c,
      no,
    );
  const version = (no, sent, approvals, body) => {
    if (inForce(no)) return;
    clock(sent);
    const key = "demo-terms-" + no,
      { id } = newVersion(deps, maker, body(), key);
    for (const [who, time] of approvals) {
      clock(time);
      const { taskId } = f.protocol(person(who), {
        docType: libraryType,
        docId: id,
      });
      f.transition(
        person(who),
        taskId,
        "act",
        { action: "approve", comment: "Read clause by clause" },
        key + "-" + who,
      );
    }
  };
  version(
    1,
    "2026-10-05T05:00:00Z",
    [
      ["suresh.b", "2026-10-06T06:00:00Z"],
      ["ravi.s", "2026-10-07T06:00:00Z"],
    ],
    () => ({
      reason: "First library of the company, to be reviewed by the legal adviser",
      clauses: first.map(clause),
      templates: templates.map(([name, orderType, itemGroup, codes, values]) => ({
        name,
        orderType,
        itemGroup,
        clauses: codes.map((code) => ({ code })),
        ...values,
      })),
    }),
  );
  version(2, "2026-10-26T05:00:00Z", [["suresh.b", "2026-10-27T06:00:00Z"]], () => ({
    reason: "Who pays for a failed test and for rejected goods",
    clauses: second.map(clause),
  }));
  version(
    3,
    "2026-11-09T05:00:00Z",
    [
      ["suresh.b", "2026-11-10T06:00:00Z"],
      ["ravi.s", "2026-11-11T06:00:00Z"],
    ],
    () => ({
      reason: "Clauses of the bridge contract and the lot number on certificates",
      clauses: third.map(clause),
      templates: [
        {
          name: "Steel, NH-44 Bridge",
          orderType: "PO",
          itemGroup: "STL",
          projectId: "NH44-B",
          baseId: s.one(
            "SELECT id FROM proc_tc_templates WHERE company_id=? AND state='ACTIVE' AND item_group='STL' AND project_id IS NULL",
            s.c,
          ).id,
          clauses: [...steel, "Q-07", "Q-08", "L-03"].map((code) => ({ code })),
          ...supply,
        },
      ],
    }),
  );
}
export function seedOrderTerms(deps, person, clock) {
  const s = store(deps, { companyId: "CLS" }),
    buyer = person("sunil.t"),
    orderOf = (reference) =>
      s.one(
        "SELECT * FROM proc_orders WHERE company_id=? AND reference=?",
        s.c,
        reference,
      );
  // The vendor opens the page, accepts and acknowledges by its own hand.
  const cement = orderOf("PO-0412");
  if (
    cement?.state === "ISSUED" &&
    cement.tc_template_id &&
    !s.one("SELECT 1 FROM proc_vendor_links WHERE order_id=?", cement.id)
  ) {
    clock("2026-12-17T11:05:00Z");
    const g = {
        deps,
        actor: buyer,
        s: store(deps, buyer),
        projectId: cement.project_id,
      },
      secret = token();
    keepLink(g, cement, termsInForce(g, cement), secret, "******3601");
    clock("2026-12-17T13:12:00Z");
    const req = {
      params: { token: secret },
      body: { accept: true, name: "Srinivas Rao G" },
      ip: "203.0.113.24",
    };
    acceptTerms(deps, req);
    acknowledgeOrder(deps, req);
  }
  const bars = orderOf("PO-0415");
  if (
    bars?.state === "DRAFT" &&
    bars.tc_template_id &&
    !s.one(
      "SELECT 1 FROM proc_po_tc WHERE order_id=? AND source='OWN'",
      bars.id,
    )
  ) {
    clock("2026-12-17T10:05:00Z");
    changeTerms(deps, buyer, orderTerms(deps, buyer, bars.id).id, {
      action: "own",
      category: "QUALITY",
      title: "Mill test certificate",
      text: "Mill test certificate for every heat number, original with each truck",
      reason: "The structural consultant asks for the certificate of every heat",
    });
  }
}
