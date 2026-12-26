import { withCtr } from "../../src/server/modules/ctr/index.js";
import { store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import {
  nextNumber,
  budgetInForce,
} from "../../src/server/modules/proc/service.js";
import {
  createWork,
  sendWork,
  quoteWork,
  scope,
  boqOf,
} from "../../src/server/modules/proc/workRfqs.js";
import { closeRfq } from "../../src/server/modules/proc/rfqs.js";
import {
  createStatement,
  submit,
} from "../../src/server/modules/proc/workComparisons.js";

export function seedWorkRfqs(db, config) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withCtr({
    db,
    config,
    clock: () => Date.parse("2026-12-10T05:00:00Z"),
  });
  const base = store(deps, { companyId: "CLS", userId: "seed" });
  if (
    base.one(
      "SELECT 1 FROM proc_rfqs WHERE company_id=? AND kind='WORK' LIMIT 1",
      base.c,
    )
  )
    return;
  const wiring = [
    ["Point wiring, light and fan", 4800, "points", 790, 70000],
    ["Power points 16 A", 1200, "no.", 1150, 105000],
    ["Distribution boards, fixing and wiring", 120, "no.", 5300, 483333],
  ];
  for (const lake of [true, false]) {
    const p = lake ? "LVR-A" : "NH44-B",
      trade = lake ? "Electrical" : "Girder launching",
      wbs = lake ? "LVR-A.06.003" : "NH44-B.05.003";
    const user = base.person("CLS:" + (lake ? "sunil.t" : "anand.k"));
    const g = scope(deps, user, p, "proc.rfq.create"),
      { s } = g;
    const budget = budgetInForce(g).lines.find(
      (r) => r.wbs_code === wbs && r.cost_code === "SUB-CIV",
    );
    if (!budget) throw Error("Missing work package budget " + wbs);
    if (lake) {
      const record = s.one(
        "SELECT id FROM proj_records WHERE company_id=? AND project_id=? AND reference='BOQ-0005'",
        s.c,
        p,
      );
      const breakdown = {};
      for (const [i, [title, qty, unit, price, rate]] of wiring.entries()) {
        const item_code = "EL-" + (i + 1);
        breakdown[item_code] = rate;
        s.save("proj_boq_items", {
          project_id: p,
          record_id: record.id,
          section: "06",
          section_name: "Electrical",
          item_code,
          title,
          wbs_code: wbs + "." + (i + 1),
          unit,
          quantity_milli: qty * 1000,
          rate_paise: price * 100,
        });
      }
      s.save("bud_lines", { work_rates: JSON.stringify(breakdown) }, budget);
      // Numbers 35 and 22 were reserved in the sample sequence, before these two packages.
      for (const [prefix, expected] of [
        ["RFQ", 35],
        ["CS", 22],
      ]) {
        const counter = s.one(
          "SELECT c.* FROM core_number_counters c JOIN core_number_series n ON n.id=c.series_id WHERE n.company_id=? AND n.series=?",
          s.c,
          prefix,
        );
        if (counter?.next_no === expected)
          nextNumber(g, prefix, "work-demo-reserved-" + prefix);
      }
    }
    const lines = boqOf(g)
      .filter((l) =>
        lake ? l.wbsCode.startsWith(wbs + ".") : l.wbsCode === wbs,
      )
      .map((l) => ({ boqLineId: l.id, budgetLineId: budget.id }));
    const ids = (lake ? [5, 4, 6] : [7, 8]).map(
      (n) =>
        s.one(
          "SELECT id FROM ctr_subcontractors WHERE company_id=? AND reference=?",
          s.c,
          "SCR-000" + n,
        ).id,
    );
    const body = {
      projectId: p,
      trade,
      scope: lake
        ? "Internal electrical wiring Tower B, 120 flats"
        : "Launching 72 PSC girders of 40 m",
      closesOn: lake ? "2026-12-18" : "2026-12-10",
      lines,
      subcontractorIds: ids,
    };
    const find = (id) => s.find("proc_rfqs", id);
    const r = createWork(deps, user, body, "work-demo-rfq-" + p);
    sendWork(g, find(r.id));
    const prices = lake
      ? [
          [650, 980, 4700],
          [690, 1010, 4900],
          [720, 1050, 5200],
        ]
      : [[115000], [123000]];
    for (const [i, subcontractorId] of ids.entries()) {
      const firm = s.find("ctr_subcontractors", subcontractorId);
      quoteWork(g, find(r.id), {
        subcontractorId,
        gstRegistered: !!firm.gstin,
        mobilisationDays: 0,
        manpower: 0,
        validTo: "2026-12-31",
        lines: r.lines.map((l, j) => ({
          lineId: l.id,
          ratePaise: prices[i][j] * 100,
        })),
      });
    }
    closeRfq(deps, user, r.id);
    const c = createStatement(g, find(r.id), "work-demo-cs-" + p);
    if (!lake) {
      const flow = workflow(deps);
      submit(g, s.find("proc_comparisons", c.id), "work-demo-approve");
      for (const login of [
        "anil.m",
        "rajesh.b",
        "venkat.s",
        "lakshmi.v",
        "mahesh.r",
      ]) {
        const a = s.person("CLS:" + login),
          protocol = flow.protocol(a, { docType: "CTR_WORK_CS", docId: c.id });
        flow.transition(
          a,
          protocol.taskId,
          "act",
          { action: "approve", comment: "Checked the work package" },
          "work-demo-" + login,
        );
      }
    }
  }
}
