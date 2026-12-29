// The scenario of the quality budget: the cost code SOH-QC, a line for each of its
// three heads in the budget of both projects, and what is ordered and received of
// them. It is not part of the standard demo, because both budgets have a revision
// that waits, and new lines and costs would change the budget pages. The tests use
// it, and ERP-102 takes it into the standard demo with its page. All figures are
// invented.
import {
  budgetScope,
  createBudgetService,
  current,
  effective,
  submit,
  withBudget,
} from "../../src/server/modules/bud/service.js";
import { createChange, withFinance } from "../../src/server/modules/fin/changes.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { emit } from "../../src/server/platform/events/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { qualityCode, qualityHeads } from "../../src/shared/qa.js";
const lakh = 10000000;
// Budget, ordered in all, and received of it, in lakhs.
const figures = {
  "LVR-A": {
    "QC-LAB": [12, 11.4, 11.4],
    "QC-TPT": [28, 15.8, 11.25],
    "QC-CON": [8, 4, 3.8],
  },
  "NH44-B": {
    "QC-LAB": [9, 8.6, 8.6],
    "QC-TPT": [21, 11.4, 9.1],
    "QC-CON": [6, 2.8, 2.2],
  },
};
const paise = (n) => Math.round(n * lakh);
export const seedQaBudget = (db, config) =>
  seedHeadBudget(db, config, {
    key: "qa",
    code: qualityCode,
    names: qualityHeads,
    label: "Quality control",
    title: "Quality control: site laboratory, third-party testing, consumables and calibration",
    reason: "The quality budget is followed on its own",
    figures,
  });
// The budget of a cost code that a module follows with its own heads. Safety uses
// it for SOH-HSE (hseMoney.js).
export function seedHeadBudget(db, config, { key, code, names, label, title, reason, figures }) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let now = Date.parse("2026-12-18T04:40:00Z");
  const deps = withBudget(withFinance({ db, config, clock: () => now })),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    who = (login) => s.person("CLS:" + login),
    flow = workflow(deps);
  if (s.one("SELECT 1 FROM fin_cost_codes WHERE company_id=? AND code=?", s.c, code))
    return 0;
  const people = { PCMGR: "sravani.t", ACCMGR: "lakshmi.v", PD: "mahesh.r", DIR: "ravi.s", CFO: "suresh.b" };
  // Every step that a paper still has, by the person of its role.
  function approve(docType, docId, projectId) {
    for (let step = 0; step < 6; step++) {
      const task = s.one(
        "SELECT t.id,t.role FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id WHERE w.company_id=? AND w.doc_type=? AND w.doc_id=? AND w.status='SUBMITTED' AND t.action IS NULL",
        s.c,
        docType,
        docId,
      );
      if (!task) return;
      now += 60000;
      flow.transition(
        who(task.role === "PM" ? (projectId === "LVR-A" ? "ramesh.p" : "venkat.s") : people[task.role]),
        task.id,
        "act",
        { action: "approve", comment: "Checked" },
        key + "-budget-" + task.id,
      );
    }
  }
  return atomic(db, () => {
    // A new cost code goes through the change of the finance masters.
    const change = createChange(
      deps,
      who("sravani.t"),
      {
        title: `New cost code ${code}, ${label}`,
        reason,
        items: [
          {
            kind: "COST_CODE",
            key: code,
            values: {
              name: title,
              head: "5.6",
              account: "560004",
            },
          },
        ],
      },
      "demo-FMC-" + key,
    );
    approve("FMC_CHANGE", change.id);
    for (const [projectId, heads] of Object.entries(figures)) {
      const g = budgetScope(deps, who("kavitha.n"), projectId),
        service = createBudgetService(g),
        revise = (reasonType, reason, work) => {
          now += 60000;
          const draft = service.amend(current(g), { reasonType, reason });
          work(draft);
          const row = s.find("bud_documents", draft.id);
          submit(g, row, key + "-budget-" + draft.id);
          approve("BUD_BUDGET", draft.id, projectId);
        };
      // The changes and the revision that wait are decided first.
      for (const x of s.all(
        "SELECT doc_type,doc_id FROM wf_instances WHERE company_id=? AND project_id=? AND doc_type LIKE 'BUD_%' AND status='SUBMITTED' AND deleted_at IS NULL ORDER BY doc_type DESC",
        s.c,
        projectId,
      ))
        approve(x.doc_type, x.doc_id, projectId);
      const total = Object.values(heads).reduce((n, [b]) => n + paise(b), 0);
      revise("RE_ESTIMATE", label + " apart from the site overheads", (draft) => {
        const overheads = effective(g, draft).find((l) => l.resource === "Site overheads");
        service.adjust(draft, {
          reason: label + " apart from the site overheads",
          lines: [
            { id: overheads.id, quantityMilli: 1000, ratePaise: overheads.amount_paise - total },
            ...Object.entries(heads).map(([head, [budget]]) => ({
              resource: names[head],
              category: "OVERHEAD",
              unit: "lot",
              quantityMilli: 1000,
              ratePaise: paise(budget),
              wbsCode: projectId + ".01",
            })),
          ],
        });
        service.phase(s.find("bud_documents", draft.id), { profile: "SCURVE" });
      });
      revise("COST_CODE_MAPPING", `Cost code of ${label}, total unchanged`, (draft) =>
        service.mapCodes(
          draft,
          effective(g, draft)
            .filter((l) => Object.values(names).includes(l.resource))
            .map((l) => ({ id: l.id, costCode: code })),
        ),
      );
      const lines = effective(g, current(g));
      for (const [head, [, ordered, received]] of Object.entries(heads)) {
        const item = names[head],
          line = lines.find((l) => l.resource === item),
          id = [key + "-budget", projectId, head].join(":"),
          fields = {
            projectId,
            wbsCode: line.wbs_code,
            costCode: code,
            item,
            budgetLine: line.id,
            docId: id,
            postingDate: "2026-12-18",
          };
        emit(deps, who("mahesh.r"), "proc.service_order.approved", {
          ...fields,
          docType: "PROC_SERVICE_ORDER",
          docNo: head + " orders",
          eventId: id,
          amountPaise: paise(ordered),
        });
        emit(deps, who("mahesh.r"), "ap.bill.posted", {
          ...fields,
          docType: "AP_BILL",
          docNo: head + " bills",
          eventId: id + ":received",
          consumes: id,
          amountPaise: paise(received),
        });
      }
    }
    return 1;
  });
}
