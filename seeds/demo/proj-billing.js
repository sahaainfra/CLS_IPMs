import { loadConfig } from "../../src/server/platform/config/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  access,
  withProjects,
} from "../../src/server/modules/proj/provision.js";
import {
  activePack,
  list,
  clientAction,
} from "../../src/server/modules/proj/commercial.js";
import {
  prepareStage,
  certifyBill,
} from "../../src/server/modules/proj/billing.js";
import { projectData } from "../../src/server/modules/proj/setup.js";
import { building } from "../../src/client/modules/proj/billingBasis.js";
import { stageTemplates } from "../../src/server/modules/bill/types/stage/templates.js";

import { emit, eventTypes } from "../../src/server/platform/events/index.js";
for (const name of ["fin.receipt.posted", "fin.payment.posted"])
  eventTypes.define(name, { module: "fin", money: true });
const on = "2026-12-18";
export function demoParts(nh) {
  const parts = nh
    ? [
        {
          name: "Bridge works",
          valuePaise: 86000000000,
          basis: "STAGE",
          template: "Bridge",
          // The schedule of Step 11 with the numbers and the evidence of its template (ERP-148).
          stages: stageTemplates["BRIDGE-NH44"].lines(),
        },
      ]
    : [
        {
          name: "Civil and structure",
          valuePaise: 118400000000,
          basis: "STAGE",
          template: "Building",
          stages: ["A", "B"].flatMap((k) =>
            building(k).map((r) => (r.code === k ? { ...r, weight: 50 } : r)),
          ),
        },
        {
          name: "Lifts and E&M",
          valuePaise: 22200000000,
          basis: "BOQ",
          stages: [],
        },
        {
          name: "External development",
          valuePaise: 7400000000,
          basis: "MILESTONE",
          stages: [
            { code: "EXT-01", name: "Roads and drains", weight: 60 },
            { code: "EXT-02", name: "Landscaping and handover", weight: 40 },
          ],
        },
      ];
  for (const r of parts[0].stages) {
    if (r.code === "A-FR-S5") r.wbs = ["LVR-A.03.004"];
    if (r.code.startsWith("01-P-")) r.wbs = ["NH44-B.03.002"];
    if (["A-PS-7", "B-MA-7", "01-C-P7"].includes(r.code))
      r.target = "2026-12-31";
  }
  return parts;
}
function achieved(code) {
  if (
    /^[AB]-(FD|PL|FR-[CS]\d+)$/.test(code) ||
    /^A-MA-\d+$/.test(code) ||
    /^(A-PS|B-MA)-[1-6]$/.test(code)
  )
    return true;
  return (
    /^01-P-/.test(code) ||
    /^(01-C|02-P)-(A1|P[1-6])$/.test(code) ||
    /^02-C-(A1|P[1-5])$/.test(code)
  );
}
export function seedProjBillingRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const deps = withProjects({ db, config }),
      s = store(deps, { companyId: "CLS" }),
      count = () => s.one("SELECT total_changes() n").n,
      start = count();
    for (const [i, projectId] of ["LVR-A", "NH44-B"].entries()) {
      if (
        s.one(
          "SELECT id FROM bill_client_bills WHERE company_id=? AND project_id=? AND reference='Opening billing'",
          s.c,
          projectId,
        )
      )
        continue;
      const g = access(deps, s.person("CLS:sravani.t"), "project", projectId);
      const p = projectData(g),
        pack = activePack(g);
      if (
        !p ||
        !pack ||
        p.approval !== "APPROVED" ||
        list(g, "proj_payment_stages").some((r) => r.milestone_id)
      )
        continue;
      if (!list(g, "proj_payment_stages").some((r) => r.parent_code)) continue;
      const stages = list(g, "proj_payment_stages");
      for (const r of stages.filter((r) => achieved(r.code)))
        prepareStage(g, r.id, on);
      const billing = access(
        deps,
        s.person("CLS:anil.m"),
        "project",
        projectId,
      );
      clientAction(billing, "createClient", { packId: pack.id }, {});
      const reference = "Opening billing";
      const bill = i
        ? certifyBill(billing, {
            reference,
            on,
            lines: stages
              .filter(
                (r) =>
                  achieved(r.code) &&
                  (/^01-/.test(r.code) || /^02-P-(A1|P[1-5])$/.test(r.code)),
              )
              .map((r) => ({ kind: "STAGE", stageId: r.id, claimedBp: 10000 })),
          }).id
        : g.s.save("bill_client_bills", {
            project_id: projectId,
            reference,
            kind: "RA",
            posted_on: on,
            amount_paise: 85840000000,
          });
      if (!i)
        emit(deps, g.actor, "bill.client.certified", {
          docType: "CLIENT_BILL",
          docId: bill,
          docNo: reference,
          projectId,
          postingDate: on,
          amountPaise: 85840000000,
          party: p.contract.client,
          costCode: "CLIENT",
          taxSplit: {},
        });
      g.s.save("bill_deductions", {
        project_id: projectId,
        bill_id: bill,
        kind: "Retention",
        basis: "Certified opening balance",
        amount_paise: i ? 1460000000 : 4290000000,
        party_type: "CLIENT",
      });
      for (const received of [true, false]) {
        const amountPaise = received
          ? i
            ? 21400000000
            : 70120000000
          : i
            ? 27850000000
            : 68300000000;
        const docNo = received ? "Opening collections" : "Opening site costs";
        const docId = g.s.save(received ? "fin_receipts" : "fin_payments", {
          project_id: projectId,
          posted_on: on,
          reference: docNo,
          amount_paise: amountPaise,
          ...(received
            ? { bill_id: bill }
            : {
                account_head: "Unallocated opening payments",
                account_group: "Other",
              }),
        });
        emit(
          deps,
          g.actor,
          received ? "fin.receipt.posted" : "fin.payment.posted",
          {
            docType: received ? "RECEIPT" : "PAYMENT",
            docNo,
            docId,
            projectId,
            postingDate: on,
            amountPaise,
            party: p.contract.client,
            costCode: "OPENING",
            taxSplit: {},
          },
        );
      }
    }
    return count() - start;
  });
}

import {requestChange} from "../../src/server/modules/proj/amendments.js"
export function seedProjectReports(db,config=loadConfig(process.env)){
 if(!config.demo)return
 const deps=withProjects({db,config,clock:()=>Date.parse("2026-12-18T06:00:00Z")})
 const s=store(deps,{companyId:"CLS"}),g=access(deps,s.person("CLS:sravani.t"),"project","LVR-A")
 if(list(g,"proj_eot").length||list(g,"proj_amendments").some(r=>["SUBMITTED","RETURNED"].includes(r.status)))return
 if(projectData(g)?.contract.completion==="2027-09-30")requestChange(g,"EOT",{newCompletion:"2027-12-31",cause:"Design",reason:"Client design change"},"demo-project-eot")
}
