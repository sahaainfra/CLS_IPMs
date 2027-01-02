import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { withMdm } from "../../src/server/modules/mdm/service.js";
import { createBill, submitBill } from "../../src/server/modules/fin/ap.js";
import { createChange } from "../../src/server/modules/fin/changes.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { markInStatement } from "../../src/server/modules/fin/gst/moves.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { changeType } from "../../src/shared/finance.js";
import { ruleKind } from "../../src/shared/gstLedgers.js";
import { billEntity } from "../../src/shared/payables.js";
import { approveInDemo } from "./approve.js";
// GST of November 2026 in the demo: the dated rules by a change request, and five
// bills of the head office, each entered, photographed and approved on its day. The
// credits are a hundredth of the story of the prompt, like the bills of the
// payment run, because the demo buys no cement of crores. Every value is demo data:
// confirm with the tax adviser. Nothing is sent to a government site.
const picture = readFileSync(new URL("./challan.png", import.meta.url));
export const demoRules = {
  DUE_DAY: "20",
  SETOFF_ORDER: "IGST>IGST, IGST>CGST+SGST, CGST>CGST, CGST>IGST, SGST>SGST, SGST>IGST",
  INTEREST_BP: "1800",
  UNPAID_DAYS: "180",
  RCM_HEADS: "TRANSPORT,SECURITY,LEGAL,VEHICLE_RENT",
  COMMON_CREDIT: "OFF",
};
// Supplier, invoice, day, head, what, taxable paise, code, GST paise, in GSTR-2B.
const bills = [
  ["DTT", "DTT/CB/11", "2026-11-12", "SITE", "Cutting and bending of steel, November", 26652833, "GST18", 4797510, true],
  ["SRL", "SRL/77", "2026-11-20", "TRANSPORT", "Carrying formwork to the yard", 1296000, "GST5", 0, false],
  ["GCA", "GCA/1187", "2026-11-25", "SITE", "Cement for the office floor", 3575000, "GST18", 643500, false],
  ["MESS", "MESS/11", "2026-11-28", "FOOD", "Staff food of November", 528000, "GST5", 26400, false],
  ["RSS", "RSS/NOV/4", "2026-11-14", "SITE", "Cutting of anchor bars, November", 17335833, "GST18", 3120450, true, "NH44-B"],
];
// Two partners that the demo does not have: a transporter and a mess, without a GSTIN
// and with an invented one.
const partners = [
  ["SRL", "Srinivasa Roadlines", []],
  ["MESS", "Annapurna Mess", [{ gstin: "36DEMOA0031A1Z1", tradeName: "Annapurna Mess", status: "ACTIVE", checkedOn: "2026-11-02" }]],
];
/** The rules alone, for a test or a browser test with papers of its own. */
export function seedGstRules(deps, s) {
  const person = (login) => s.person("CLS:" + login),
    change = createChange(
      deps,
      person("naveen.k"),
      {
        title: "The dated rules of GST",
        reason: "Demo values from 1 Apr 2026, the tax adviser confirms them",
        items: Object.entries(demoRules).map(([key, value]) => ({
          kind: ruleKind,
          key,
          values: { value, effectiveFrom: "2026-04-01", state: "ACTIVE" },
        })),
      },
      "demo-FMC-gst-rules",
    );
  for (const who of ["lakshmi.v", "suresh.b"])
    approveInDemo(deps, person(who), { docType: changeType, docId: change.id }, "Checked", "demo-gst-rules-" + who);
}
export function seedGst(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-11-02T05:00:00Z";
    const deps = [withFinance, withMdm].reduceRight((d, add) => add(d), {
        db,
        config,
        clock: () => Date.parse(at),
      }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_gst_rules WHERE company_id=? LIMIT 1", s.c)) return 0;
    seedGstRules(deps, s);
    const naveen = person("naveen.k"),
      like = s.one(
        "SELECT * FROM mdm_catalog WHERE company_id=? AND page='partners' AND code='DTT' AND state='APPROVED' AND deleted_at IS NULL",
        s.c,
      );
    for (const [code, name, gstins] of partners) {
      const { id: _id, company_id: _c, created_at: _a, created_by: _b, updated_at: _u, updated_by: _w, version: _v, ...row } = like;
      s.save("mdm_catalog", {
        ...row,
        code,
        name,
        details: JSON.stringify({ kind: "Supplier", statutory: { gstins } }),
      });
    }
    const service = files(deps),
      made = new Map();
    for (const [supplier, no, day, head, what, taxable, gstCode, tax, , projectId = "LVR-A"] of [...bills].sort((a, b) => a[2].localeCompare(b[2]))) {
      at = day + "T06:00:00Z";
      const b = createBill(
          deps,
          naveen,
          {
            projectId,
            kind: "DIRECT",
            supplier,
            invoiceNo: no,
            invoiceDate: day,
            expenseHead: head,
            place: "HO",
            department: "Accounts",
            tdsCode: "",
            lines: [{ description: what, costCode: "HOH-ADMIN", amountPaise: taxable, gstCode }],
            totalPaise: taxable + tax,
          },
          "demo-gst-" + no,
        ),
        f = service.generatedSitePhoto(
          naveen,
          { projectId, name: "invoice.png", purpose: "OTHER" },
          picture,
          "demo-gst-photo-" + no,
        );
      service.attach(
        naveen,
        { entityType: billEntity, entityId: b.id, fileId: f.id, kind: "PROOF", caption: no, purpose: "OTHER" },
        "demo-gst-attach-" + no,
      );
      submitBill(deps, naveen, b.id, "demo-gst-send-" + no);
      for (const who of ["ravi.s", "lakshmi.v", "suresh.b"])
        approveInDemo(deps, person(who), { docType: b.docType, docId: b.id }, "Checked", "demo-gst-" + who + "-" + no);
      made.set(no, b);
    }
    postWaiting(deps, { companyId: "CLS", userId: "system" });
    // Naveen K saw two of them in the GSTR-2B of November.
    at = "2026-12-15T05:30:00Z";
    for (const r of s.all(
      "SELECT gstin,projects FROM fin_gst_settings WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL",
      s.c,
    )) {
      const projects = JSON.parse(r.projects);
      markInStatement(
        deps,
        naveen,
        { gstin: r.gstin, projects },
        "2026-11",
        bills
          .filter((x) => x[8] && projects.includes(x[9] ?? "LVR-A"))
          .map((x) => ({ type: made.get(x[1]).docType, id: made.get(x[1]).id, no: x[1] })),
      );
    }
    return count() - before;
  });
}
