import { setDefaults, setting } from "../../src/server/modules/est/settings.js";
import { seedEditions } from "./rate-editions.js";
import {
  allocate,
  allocations,
  track,
} from "../../src/server/modules/est/provision.js";
import { seedEstimatePages } from "./estimate-pages.js";
import { estScope } from "../../src/server/modules/est/library.js";
import { records } from "../../src/server/modules/est/service.js";
import {
  projectRates,
  rateSettings,
} from "../../src/server/modules/plant/rates.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withEst } from "../../src/server/modules/est/index.js";
import { estimates } from "../../src/server/modules/est/service.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";

const day = (n) => "2026-12-" + String(n).padStart(2, "0");
const resource = (rateId, quantityMilli, waste = 0) => ({
  rateId,
  quantityMilli,
  waste,
});
function seedRegister(db, config = loadConfig(process.env)) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withEst({ db, config }),
    s = store(deps, { companyId: "CLS" }),
    flow = workflow(deps);
  return atomic(db, () => {
    if (
      s.one(
        "SELECT id FROM est_documents WHERE company_id=? AND source_code='RA-0231'",
        s.c,
      )
    )
      return 0;
    const changes = () => s.one("SELECT total_changes() AS n").n,
      start = changes();
    const person = (who) => s.person("CLS:" + who);
    const manager = store(deps, person("anil.m"));
    for (const [key, value] of Object.entries({
      "est.addons.default": {
        utilities: 1000,
        overhead: 7500,
        profit: 7500,
        contingency: 0,
        insurance: 0,
        escalation: 0,
      },
      "est.margin.target": 12000,
      "est.unbalanced.band": 10000,
    }))
      if (!setting(manager, key)) setDefaults(manager, key, value);
    for (const project of ["LVR-A", "NH44-B"]) {
      const lake = project === "LVR-A",
        region = lake ? "TS" : "AP",
        maker = person(lake ? "lakshmi.k" : "vamsi.d"),
        api = estimates(deps, maker, project);
      const concrete = s.one(
        "SELECT rate_id FROM est_rate_sources WHERE company_id=? AND project_id=? AND month='2026-11' AND grade=?",
        s.c,
        project,
        lake ? "M30" : "M35",
      ).rate_id;
      function rate(
        code,
        name,
        unit,
        ratePaise,
        sourceKind,
        source,
        hsn,
        gstCode,
      ) {
        const month = code === "EX-4" ? "2026-10" : "2026-11";
        return api.rate({
          code,
          name,
          unit,
          ratePaise,
          region,
          sourceKind: sourceKind === "MACHINE" ? "MACHINERY" : sourceKind,
          source,
          hsn,
          gstCode,
          month,
          machine: sourceKind === "MACHINE" ? code : null,
        });
      }
      const common = { basisDay: day(1), region, due: day(19) };
      const analysis = (title, resources, opts = {}, release = false) => {
        const doc = api.document({
          ...common,
          kind: "ANALYSIS",
          title,
          resources,
          submit: release,
          ...opts,
        });
        if (release)
          for (const name of ["anil.m", "mahesh.r"]) {
            const a = person(name),
              task = flow.protocol(a, {
                docType: "EST_ANALYSIS",
                docId: doc.id,
              });
            flow.transition(
              a,
              task.taskId,
              "act",
              { action: "approve" },
              doc.id + "-" + name,
            );
          }
        return doc;
      };
      let main, linked;
      if (lake) {
        rate(
          "CEM-00019",
          "Cement OPC 53",
          "bag",
          42000,
          "QUOTATION",
          "Quotation",
          "2523",
          "GST18",
        );
        rate(
          "FE550D",
          "TMT bars Fe550D",
          "MT",
          5840000,
          "PO",
          "Last purchase order",
          "7214",
          "GST18",
        );
        const curing = rate(
          "CURING",
          "Curing compound",
          "L",
          18000,
          "MARKET",
          "Market survey",
          null,
          "GST18",
        );
        const mason = rate(
          "MASON",
          "Mason",
          "day",
          95000,
          "WAGE",
          "Wage rate, Telangana",
        );
        const labour = rate(
          "BELDAR",
          "Beldar / mazdoor",
          "day",
          72000,
          "WAGE",
          "Wage rate, Telangana",
        );
        const pump = rate(
          "CP-1",
          "Concrete pump CP-1",
          "hour",
          325000,
          "MACHINE",
          "Machine rate, Nov 2026",
        );
        main = analysis(
          "RCC M30 slabs and beams",
          [
            resource(concrete, 1000, 2000),
            resource(mason, 100),
            resource(labour, 800),
            resource(pump, 40),
            {
              type: "EQUIPMENT",
              label: "Needle vibrator",
              unit: "day",
              quantityMilli: 70,
              ratePaise: 45000,
            },
            resource(curing, 250),
          ],
          {
            reference: "RA-0231",
            due: day(16),
            settings: {
              profileVersion: 1,
              scope: "Project",
              basis: "1 m³",
              workItem: "RCC slab and beam",
              gstAdded: false,
              utilities: 1000,
              overhead: 7500,
              profit: 7500,
            },
          },
          true,
        );
        linked = analysis(
          "Masonry labour",
          [resource(mason, 1000), resource(labour, 1000)],
          {
            revision: 2,
            settings: {
              supporting: true,
              scope: "Standard library",
              basis: "1 day",
            },
          },
          true,
        );
        analysis("Tower masonry review", [resource(mason, 500)], {
          submit: true,
          settings: { supporting: true, scope: "Variation", basis: "1 day" },
        });
      } else {
        rate(
          "FITTER",
          "Bar bender / fitter",
          "day",
          88000,
          "WAGE",
          "Wage rate, Andhra Pradesh",
        );
        const excavator = rate(
          "EX-4",
          "Excavator EX-4",
          "hour",
          184000,
          "MACHINE",
          "Machine rate, Oct 2026",
        );
        rate(
          "TP-08",
          "Tipper TP-08",
          "hour",
          145000,
          "MACHINE",
          "Machine rate, Nov 2026",
        );
        const current = projectRates(s, project, {
          ...rateSettings(s),
          month: "2026-11",
          months: ["2026-11"],
          current: "2026-12",
          asOf: day(18),
          basis: "HOUR",
          withDiesel: false,
        }).find((m) => m.tag === "EX-4");
        api.review(excavator, current.month, current.ratePaise, day(18));
        analysis(
          "Pile concrete M35",
          [
            {
              label: "M35 base quotation",
              unit: "m³",
              ratePaise: 525000,
              quantityMilli: 1000,
            },
          ],
          {
            reference: "RA-0244",
            due: day(18),
            settings: {
              scope: "Project",
              basis: "1 m³",
              workItem: "Bored pile",
              suggestedRateId: concrete,
            },
          },
        );
        for (const title of [
          "Pile excavation",
          "Abutment excavation",
          "Approach cutting",
        ])
          linked = analysis(
            title,
            [resource(excavator, 1000)],
            {
              revision: 2,
              settings: {
                supporting: true,
                scope: "Standard library",
                basis: "1 hour",
              },
            },
            true,
          );
        api.document({
          ...common,
          kind: "ESTIMATE",
          title: "Approach works",
          settings: { supporting: true },
          sections: [
            {
              code: "01",
              title: "Approach",
              items: [
                {
                  code: "01.01",
                  title: "Excavation",
                  quantityMilli: 1000,
                  unit: "hour",
                  analysisId: linked.id,
                },
              ],
            },
          ],
          submit: true,
        });
      }
      const sections = (
        lake
          ? ["Earthwork", "PCC", "RCC", "Reinforcement", "Masonry"]
          : ["Earthwork", "PCC", "Foundations"]
      ).map((title, i) => ({ code: "0" + (i + 1), title, items: [] }));
      const count = lake ? 412 : 186,
        missing = lake ? 14 : 15,
        stale = lake ? 3 : 6;
      // Distribute the unspecified balance of the selling price over the remaining priced BOQ lines.
      const balance =
        Math.round((lake ? 147850000000 : 85950000000) / 1.062) -
        (lake ? Math.round((main.direct_paise * 114000) / 100000) * 18640 : 0) -
        stale * (lake ? 155000 : 176000);
      const remaining = count - missing - stale - (lake ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const section = sections[i % sections.length],
          code =
            section.code +
            "." +
            String(section.items.length + 1).padStart(2, "0");
        let item = {
          code,
          title: section.title + " · " + code,
          unit: "item",
          quantityMilli: 1000,
        };
        if (code === (lake ? "03.04" : "03.02")) {
          Object.assign(
            item,
            lake
              ? {
                  title: "RCC M30 in slabs and beams",
                  quantityMilli: 18640000,
                  unit: "m³",
                  analysisId: main.id,
                  markup: 14000,
                  clientRatePaise: 710000,
                }
              : {
                  title: "RCC M35 in bored piles 1200 mm",
                  quantityMilli: 2860000,
                  unit: "m³",
                },
          );
        } else if (i < stale + (lake ? 0 : 1)) {
          Object.assign(item, {
            analysisId: linked.id,
            revision: 1,
            ratePaise: lake ? 155000 : 176000,
          });
        } else if (i < count - missing + (lake ? 0 : 1)) {
          item.ratePaise =
            Math.floor(balance / remaining) +
            (i === stale + (lake ? 0 : 1) ? balance % remaining : 0);
        }
        section.items.push(item);
      }
      const estimate = api.document({
        ...common,
        kind: "ESTIMATE",
        title: lake ? "Lakeview Residency" : "NH-44 Bridge",
        revision: lake ? 3 : 2,
        due: day(lake ? 20 : 19),
        settings: {
          profileVersion: 1,
          reason: "Tender cost plan",
          overhead: 3000,
          contingency: 2000,
          escalation: 1200,
          gstCode: "GST18",
          baseline: { direct: lake ? 118200000000 : 69600000000 },
          indirects: [
            {
              title: "Site establishment",
              months: 10,
              monthly: lake ? 940000000 : 510000000,
            },
          ],
          risks: [
            {
              title: "Programme delay",
              probability: 50000,
              impact: lake ? 4720000000 : 2780000000,
              owner: maker.name,
            },
          ],
          escalationPaise: lake ? 1440000000 : 810000000,
        },
        sections,
        submit: lake,
      });
      if (lake)
        estimates(deps, person("naveen.r"), project).document({
          ...common,
          kind: "BOQ",
          title: "Client BOQ, Towers C and D",
          settings: { parent: estimate.id },
        });
    }
    return changes() - start;
  });
}
export function seedEstRows(db, config = loadConfig(process.env)) {
  return atomic(db, () => {
    const count = seedRegister(db, config);
    const deps = withEst({ db, config });
    const s = store(deps, { companyId: "CLS" });
    const changes = () => s.one("SELECT total_changes() AS n").n,
      start = changes();
    for (const [project, login, code, weights] of [
      ["LVR-A", "lakshmi.k", "EST-0012", [58, 17, 7, 9, 9]],
      ["NH44-B", "vamsi.d", "EST-0015", [52, 12, 16, 11, 9]],
    ]) {
      const g = estScope(deps, s.person("CLS:" + login), project);
      seedEditions(g, project);
      for (const r of records(g).rows) {
        if (r.source_code === code && !allocations(s, r).length)
          allocate(g, r, weights);
        if (r.source_code === code) seedEstimatePages(g, r);
        if (
          ["EST-0012", "EST-0013", "EST-0015", "RA-0244", "EX-4"].includes(
            r.source_code,
          )
        )
          track(g.s, r);
      }
    }
    return count + changes() - start;
  });
}
