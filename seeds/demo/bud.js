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
import { snapshot, sources } from "../../src/server/modules/bud/baseline.js";
import { activePack } from "../../src/server/modules/proj/commercial.js";
import { distribute } from "../../src/client/modules/bud/saleByWbs.js";
import { bySplit } from "../../src/client/modules/bud/budgetSplit.js";
const lakh = 10000000;
const itemCodes = [
  { Cement: "CEM-00019" },
  { Cement: "ITM-04100", "Concrete boom pump 36 m, hire": "ITM-05986" },
];
// Totals in lakhs. Named BOQ lines are deducted before allocating the balance.
const splits = [
  [4680, 1460, 2430, 970, 1940, 340, 940, 236, 144],
  [2170, 1280, 1140, 1090, 1020, 260, 510, 139, 81],
];
const resources = [
  ["Other contract materials", "MATERIAL"],
  ["Concrete M30 from own plant BP-1", "PLANT_CONCRETE"],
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
    let time = "05:30:00";
    let day = "2025-04-15";
    const deps = withBudget({
        db,
        config,
        clock: () => Date.parse(day + "T" + time + "Z"),
      }),
      s = store(deps, { companyId: "CLS" }),
      person = (k) => s.person("CLS:" + k),
      maker = person("kavitha.n");
    const count = () => s.one("SELECT total_changes() n").n,
      start = count();
    const existing = (scopesCode) =>
      s.one(
        "SELECT * FROM bud_documents WHERE company_id=? AND kind='BUDGET' AND project_id=? AND deleted_at IS NULL LIMIT 1",
        s.c,
        scopesCode,
      );
    if (existing("LVR-A") && existing("NH44-B")) return 0;
    for (const name of [
      "Variation",
      "Scope change",
      "Rate escalation",
      "Re-estimate",
      "Transfer between lines",
      "Risk realised",
      "Cost code mapping",
      "New item",
      "Rate change",
      "Quantity change",
      "Drawing change",
      "Other",
    ]) {
      const code = name.toUpperCase().replace(/[ -]/g, "_");
      if (
        !s.one(
          "SELECT id FROM bud_reason_codes WHERE company_id=? AND code=?",
          s.c,
          code,
        )
      )
        store(deps, maker).save("bud_reason_codes", { name, code, active: 1 });
    }
    const f = workflow(deps);
    for (const chain of ["BUD_BUDGET", "BUD_CHANGE", "BUD_CONTINGENCY"])
      f.activate(
        person("sridhar.v"),
        chain + (chain === "BUD_CHANGE" ? ":4" : ":3"),
        "demo-" + chain,
      );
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
      const revised = d.reference === "BUD-0011";
      if (revised) {
        day = "2026-12-18";
        time = "04:35:00";
      }
      if (sendBack) day = "2025-04-18";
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
                ? "Attach the rate basis for the plant concrete lines"
                : revised && login === finance
                  ? "TMT rate checked against the supplier letter"
                  : "Costs checked",
          },
          r.taskId + "-" + login,
        );
      };
      if (sendBack) {
        day = "2025-04-19";
        decide(control);
        day = "2025-04-20";
        decide(pm[0]);
        day = "2025-04-21";
        decide(finance, "return");
        day = "2025-04-21";
        r = submit(g, own(g, d.id), d.id + "-resubmit");
      }
      for (const [i, user] of users.entries()) {
        if (sendBack) day = "2025-04-" + [22, 24, 25, 26, 28][i];
        if (revised) time = ["05:10:00", "06:12:00", "07:00:00"][i];
        decide(user);
      }
      time = "05:30:00";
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
      const saved = existing(g.projectId);
      if (saved) {
        console.info("skipped: bud, existing budget", g.projectId);
        return { ...saved, __existing: true };
      }
      const policy = (d) => review(g, d, [pm[i], finance, pd]);
      if (!config.baselineOnly)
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
      if (i && !config.baselineOnly) prior(g, "BUD", "BUD-0008");
      const svc = service[i];
      const pack = activePack(g),
        snap = snapshot(g, pack),
        remaining = splits[i].slice(0, 6).map((v) => v * lakh);
      const partNames = [
        "Civil and structure",
        "Lifts and E&M",
        "External development",
      ];
      const parts = i
        ? [remaining.reduce((a, b) => a + b)]
        : distribute(11820 * lakh, [10462, 1932, 602]);
      const direct = [];
      for (const l of sources(g, pack).lines) {
        const entry = snap.itemsByLine[l.id];
        const [rate, k] = rates[l.wbs_code];
        entry.rate = rate;
        if (l.wbs_code === "LVR-A.03.004") {
          for (const row of entry.rows)
            if (row.resource === "Needle vibrator") row.category = "EQUIPMENT";
        } else
          entry.rows = [
            {
              resource:
                l.wbs_code === "LVR-A.04.002"
                  ? "TMT Fe550D · Reinforcement"
                  : entry.title ||
                    sources(g, pack).wbs.find((w) => w.code === l.wbs_code)
                      .name,
              category: resources[k][1],
              quantity_milli: 1000,
              unit: l.unit,
              rate_paise: rate,
            },
          ];
        for (const r of entry.rows) {
          const value = Math.round(
            (Math.round(
              ((l.quantity_milli * r.quantity_milli) / 1000) *
                (1 + (r.waste || 0) / 100000),
            ) *
              r.rate_paise) /
              1000,
          );
          remaining[resources.findIndex((a) => a[1] === r.category)] -= value;
          parts[0] -= value;
          r.billing_part = i ? "Bridge works" : partNames[0];
          direct.push({ ...r, amount_paise: value });
        }
      }
      snap.additional = [];
      function extra(
        resource,
        category,
        unit,
        quantity_milli,
        rate_paise,
        index = 0,
        wbs_code = g.projectId + (index === 1 ? ".02" : ".01"),
      ) {
        const amount_paise = Math.round((quantity_milli * rate_paise) / 1000);
        const line = {
          ...(["Reinforcement fixing", "Placing of RCC M30"].includes(resource) && { cost_code: "LAB-CON" }),
          resource,
          category,
          unit,
          quantity_milli,
          rate_paise,
          // The item each budget line is bought as. Other lines find it by name.
          ...(itemCodes[i][resource] && { item_code: itemCodes[i][resource] }),
          wbs_code,
          billing_part: i ? "Bridge works" : partNames[index],
        };
        remaining[resources.findIndex((a) => a[1] === category)] -=
          amount_paise;
        parts[index] -= amount_paise;
        snap.additional.push(line);
        direct.push({ ...line, amount_paise });
      }
      if (!i)
        for (const n of ["001", "003", "004"])
          extra(
            "TMT Fe550D · Reinforcement",
            "MATERIAL",
            "MT",
            715000,
            6695000,
            0,
            "LVR-A.04." + n,
          );
      extra("Cement", "MATERIAL", "bag", 100000000, 35000);
      // What Procurement orders apart from the lump sum of the other materials.
      if (i)
        extra(
          "TMT Fe550D · Reinforcement",
          "MATERIAL",
          "MT",
          230400,
          6350000,
          0,
          "NH44-B.02",
        );
      if (i) {
        // Hire and a service that Procurement orders on their own, at the WBS
        // code of their work. They are split from the lump sums.
        extra(
          "Concrete boom pump 36 m, hire",
          "EQUIPMENT",
          "month",
          4000,
          32000000,
          0,
          "NH44-B.04.001",
        );
        extra(
          "Routine load test on pile",
          "SUBCONTRACT",
          "no.",
          4000,
          48000000,
          0,
          "NH44-B.03.002",
        );
        // Work that goes to subcontractors, split from the same lump sums.
        extra(
          "Bored piling, cages and concrete by us",
          "SUBCONTRACT",
          "lot",
          1000,
          1620000000,
          0,
          "NH44-B.03.002",
        );
        extra(
          "Launching of PSC girders",
          "SUBCONTRACT",
          "no.",
          72000,
          13333333,
          0,
          "NH44-B.05.003",
        );
      } else {
        for (const [wbs, name, unit, quantity, rate, part] of [
          ["04.002", "Reinforcement fixing", "MT", 2140000, 650000, 0],
          ["03.004", "Placing of RCC M30", "m³", 18640000, 45000, 0],
          ["06.003", "Internal electrical wiring", "lot", 1000, 520000000, 1],
        ])
          extra(
            name,
            "SUBCONTRACT",
            unit,
            quantity,
            rate,
            part,
            "LVR-A." + wbs,
          );
        extra("20 mm aggregate", "MATERIAL", "m³", 15100000, 148000);
        extra("M-sand", "MATERIAL", "m³", 9420000, 112000);
      }
      for (const [k, [name, category]] of resources.slice(0, 6).entries()) {
        for (let j = 0; j < parts.length && remaining[k] > 0; j++) {
          const value = Math.min(remaining[k], parts[j]);
          if (value > 0) extra(name, category, "lot", 1000, value, j);
        }
      }
      Object.assign(snap.build, bySplit(direct), {
        "Site overheads": splits[i][6] * lakh,
        Contingency: splits[i][7] * lakh,
      });
      if (!i)
        Object.assign(snap.build, {
          "Head office overhead": 394 * lakh,
          Profit: 1251 * lakh,
        });
      snap.taxDay = "2025-07-30";
      g.s.save("proj_records", { budget_snapshot: JSON.stringify(snap) }, pack);
      g.s.save("proj_projects", { margin_target_bp: 500 }, g.projects[0]);
      if (config.baselineOnly) return null;
      const d = svc.generate({});
      svc.phase(d, { profile: "SCURVE" });
      return review(g, d, [control, pm[i], finance, pd, dir], !i);
    });
    if (config.baselineOnly) return count() - start;
    const [a, b] = scopes;
    if (!originals[0].__existing) {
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
        review(a, d, [
          pm[0],
          finance,
          pd,
          // The CFO approves how the head office cost is shared.
          ...(d.kind === "ALLOCATION" ? ["suresh.b"] : []),
        ]);
      day = "2026-12-16";
      if (originals[1].__existing) prior(a, "BUD", "BUD-0008");
      prior(a, "BUD", "BUD-0010");
      let rev = service[0].amend(originals[0], {
        reasonType: "RATE_ESCALATION",
        reason:
          "Rate escalation: TMT Fe550D up by ₹2,800 a tonne from Nov 2026",
        due: "2026-12-19",
      });
      rev = service[0].adjust(rev, {
        reason: rev.reason,
        lines: effective(a, rev)
          .filter((l) => l.resource.startsWith("TMT"))
          .map((l) => ({ id: l.id, ratePaise: 6975000 })),
      });
      service[0].phase(rev, { profile: "SCURVE" });
      review(a, rev, [control, pm[0], finance]);
    }
    if (originals[1].__existing) return count() - start;
    const lines = effective(b, originals[1]),
      // The work of our own, not the part that goes to a subcontractor.
      ourWork = (code) =>
        lines.find((l) => l.wbs_code === code && l.category !== "SUBCONTRACT")
          .id,
      to = ourWork("NH44-B.03.002");
    review(
      b,
      changeBudget(b, {
        from: lines.find((l) => l.category === "CONTINGENCY").id,
        to,
        amountPaise: 35 * lakh,
        kind: "DRAWDOWN",
        reasonType: "RISK_REALISED",
        reason:
          "Risk realised: Pile liner extra length at P3 to P5, rock at 14 m",
      }),
      [pm[1], finance, pd],
    );
    prior(b, "BCR", "BCR-0005");
    review(
      b,
      changeBudget(b, {
        from: ourWork("NH44-B.05.003"),
        to,
        amountPaise: 60 * lakh,
        kind: "TRANSFER",
        reasonType: "TRANSFER_BETWEEN_LINES",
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
