import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  budgetScope,
  withBudget,
  createBudgetService,
  effective,
  ledgerConfig,
  changeBudget,
  submit,
  own,
} from "../../src/server/modules/bud/service.js";
import { issueNumber } from "../../src/server/modules/core/numbering/index.js";
const lakh = 10000000;
// Totals in lakhs. Named BOQ lines are deducted before allocating the balance.
const splits = [
  [4680, 1460, 2430, 970, 1940, 340, 940, 236, 144],
  [2170, 1280, 1140, 1090, 1020, 260, 510, 139, 81],
];
const resources = [
  ["Other contract materials", "MATERIAL"],
  ["Concrete M30 from own plant BP-1", "MATERIAL"],
  ["Site labour", "LABOUR"],
  ["Equipment hire", "EQUIPMENT"],
  ["Subcontract work", "SUBCONTRACT"],
  ["Other direct costs", "OTHER"],
  ["Site overheads", "OVERHEAD"],
  ["Contingency", "CONTINGENCY"],
  ["Management reserve", "RESERVE"],
];
const rates = {
  "LVR-A.03.004": [583470, 1],
  "LVR-A.03.001": [561230, 1],
  "LVR-A.04.002": [6695000, 0],
  "NH44-B.03.002": [691240, 1],
  "NH44-B.04.001": [748000, 1],
  "NH44-B.05.003": [159600000, 0],
};
export function seedBudRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let day = "2025-04-15";
    const deps = withBudget({
        db,
        config,
        clock: () => Date.parse(day + "T05:30:00Z"),
      }),
      s = store(deps, { companyId: "CLS" }),
      person = (k) => s.person("CLS:" + k),
      maker = person("kavitha.n");
    const count = () => s.one("SELECT total_changes() n").n,
      start = count();
    if (s.one("SELECT 1 FROM bud_documents WHERE company_id=? LIMIT 1", s.c))
      return 0;
    const f = workflow(deps);
    for (const chain of ["BUD_BUDGET", "BUD_CHANGE", "BUD_CONTINGENCY"])
      f.activate(person("sridhar.v"), chain + ":2", "demo-" + chain);
    const pm = ["ramesh.p", "venkat.s"],
      finance = "lakshmi.v",
      pd = "mahesh.r",
      dir = "ravi.s",
      control = "sravani.t";
    const scopes = ["LVR-A", "NH44-B"].map((code) =>
      budgetScope(deps, maker, code),
    );
    const service = scopes.map(createBudgetService);
    function review(g, d, users, sendBack = false) {
      let r = submit(g, d, d.id + "-send");
      const decide = (login, action = "approve") => {
        r = f.transition(
          person(login),
          r.taskId,
          "act",
          {
            action,
            comment:
              action === "return"
                ? "Confirm escalation and reserve"
                : "Costs checked",
          },
          r.taskId + "-" + login,
        );
      };
      if (sendBack) {
        decide(control);
        decide(pm[0]);
        day = "2025-04-21";
        decide(finance, "return");
        day = "2025-04-28";
        r = submit(g, own(g, d.id), d.id + "-resubmit");
      }
      for (const user of users) decide(user);
      return own(g, d.id);
    }
    // Preserve gaps in the legacy demo series through the number service.
    const prior = (g, series, key) =>
      issueNumber(db, {
        companyId: s.c,
        projectId: g.projectId,
        actor: maker,
        series,
        requestKey: "demo-reserved-" + key,
      });
    const originals = scopes.map((g, i) => {
      day = i ? "2025-07-30" : "2025-04-15";
      const policy = (d) => review(g, d, [pm[i], finance, pd]);
      policy(
        ledgerConfig(g, "CONFIG", {
          pr: "Block",
          po: "Block",
          wo: "Block",
          other: "Warn",
          targetPct: 5,
          tolerance: 0,
          reason: "Budget check limits",
        }),
      );
      if (i) prior(g, "BUD", "BUD-0008");
      const svc = service[i];
      let d = svc.generate({}),
        remaining = splits[i].map((v) => v * lakh);
      const lines = effective(g, d).map((l) => {
        const [ratePaise, k] = rates[l.wbs_code];
        remaining[k] -= Math.round((ratePaise * l.quantity_milli) / 1000);
        return {
          id: l.id,
          ratePaise,
          category: resources[k][1],
          resource:
            k === 1
              ? l.resource + " · Concrete from own plant BP-1"
              : l.resource,
        };
      });
      if (!i) {
        const amount = 2145 * 6695000;
        remaining[0] -= amount;
        lines.push({
          resource: "TMT Fe550D in other reinforcement",
          category: "MATERIAL",
          unit: "MT",
          quantityMilli: 2145000,
          ratePaise: 6695000,
        });
      }
      remaining.forEach((amount, k) => {
        const [resource, category] = resources[k];
        if (k === 3) {
          lines.push({
            resource: "Site transport",
            category: "TRANSPORT",
            unit: "lot",
            quantityMilli: 1000,
            ratePaise: lakh,
          });
          amount -= lakh;
        }
        lines.push({
          resource,
          category,
          ratePaise: amount,
          unit: "lot",
          quantityMilli: 1000,
        });
      });
      d = svc.adjust(d, {
        reason: "Reconcile estimate indirects and remaining scope to contract",
        lines,
      });
      svc.phase(d, { profile: "SCURVE" });
      return review(g, d, [control, pm[i], finance, pd, dir], !i);
    });
    const [a, b] = scopes;
    day = "2026-04-01";
    for (const d of [
      ledgerConfig(a, "DEPARTMENT", {
        year: "2026-27",
        reason: "Head office budget",
        departments: [
          "Administration",
          "Accounts",
          "Estimation and tenders",
          "Design",
        ].map((name) => ({ name, amountPaise: 240 * lakh })),
      }),
      ledgerConfig(a, "ALLOCATION", {
        method: "REVENUE",
        reason: "Head office overhead by contract value",
      }),
    ])
      review(a, d, [pm[0], finance, pd]);
    day = "2026-12-16";
    prior(a, "BUD", "BUD-0010");
    let rev = service[0].amend(originals[0], {
      reason: "Rate escalation: TMT Fe550D up by ₹2,800 a tonne from Nov 2026",
      due: "2026-12-19",
    });
    rev = service[0].adjust(rev, {
      reason: rev.reason,
      lines: effective(a, rev)
        .filter((l) => l.unit === "MT")
        .map((l) => ({ id: l.id, ratePaise: 6975000 })),
    });
    service[0].phase(rev, { profile: "SCURVE" });
    review(a, rev, [control, pm[0], finance]);
    const lines = effective(b, originals[1]),
      to = lines.find((l) => l.wbs_code === "NH44-B.03.002").id;
    review(
      b,
      changeBudget(b, {
        from: lines.find((l) => l.category === "CONTINGENCY").id,
        to,
        amountPaise: 35 * lakh,
        kind: "DRAWDOWN",
        reason:
          "Risk realised: Pile liner extra length at P3 to P5, rock at 14 m",
      }),
      [pm[1], finance, pd],
    );
    prior(b, "BCR", "BCR-0005");
    review(
      b,
      changeBudget(b, {
        from: lines.find((l) => l.wbs_code === "NH44-B.05.003").id,
        to,
        amountPaise: 60 * lakh,
        kind: "TRANSFER",
        reason: "Transfer superstructure to foundations",
        due: "2026-12-20",
      }),
      [],
    );
    if (!s.one("SELECT 1 FROM bud_cost_entries WHERE company_id=?", s.c))
      console.info("skipped: bud, actuals, waits for Steps 15-17 and 23");
    return count() - start;
  });
}
