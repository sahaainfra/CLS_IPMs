// What the client asked for and the quantities against the limit, up to 18 Dec 2026
// (ERP-137): COS-02 of NH-44; CLI-0009, its extra item EI-04 with the analysis RA-EI-04 and
// the order WO-0006 beside it, and DS-03 at Lakeview. All of it is invented.
import { withBill } from "../../src/server/modules/bill/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { withEst } from "../../src/server/modules/est/index.js";
import { estimates } from "../../src/server/modules/est/service.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { openingItem, saveStatement } from "../../src/server/modules/bill/deviations.js";
import { linkWork, saveExtraItem } from "../../src/server/modules/bill/extraItems.js";
import { recordInstruction } from "../../src/server/modules/bill/instructions.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  rupees = (n) => Math.round(n * 100);
// code, item, unit, and in thousandths: contract, done before the book of the ERP, to come
const items = [
  ["E-2.01", "FRLS wire 1.5 sq mm", "m", 18800000, 6400000, 40000],
  ["E-1.03", "Conduit 25 mm", "m", 29500000, 20000000, 10895000],
  ["C-3.03", "RCC M30 in slabs and beams", "m³", 9800000, 5413150, 4167600],
];
export function billVariations({ db, config, deps, call, paper, who, surveyor }) {
  // The rate of the extra item: labour and material of one metre with the overheads and
  // the profit of the company, released by the two who release every analysis.
  function analysis() {
    const est = withEst({ db, config, clock: deps.clock }),
      doc = estimates(est, who("lakshmi.k"), lake).document({
        kind: "ANALYSIS",
        title: "Chasing and making good for conduits in RCC walls",
        reference: "RA-EI-04",
        basisDay: "2026-12-03",
        region: "TS",
        due: "2026-12-19",
        settings: { scope: "Variation", basis: "1 m", workItem: "Chasing and making good", utilities: 1000, overhead: 7500, profit: 7500 },
        resources: [
          { type: "LABOUR", label: "Chasing and making good, labour", unit: "m", ratePaise: rupees(150), quantityMilli: 1000 },
          { type: "MATERIAL", label: "Non-shrink mortar and mesh", unit: "m", ratePaise: rupees(56.9), quantityMilli: 1000 },
        ],
        submit: true,
      }),
      flow = workflow(est);
    for (const login of ["anil.m", "mahesh.r"]) {
      const { taskId } = flow.protocol(who(login), { docType: "EST_ANALYSIS", docId: doc.id });
      flow.transition(who(login), taskId, "act", { action: "approve" }, "demo-RA-EI-04-" + login);
    }
    return doc.id;
  }
  return {
    scope() {
      saveExtraItem(
        deps,
        call(surveyor(bridge), bridge, {
          kind: "CHANGE_OF_SCOPE",
          description: "Two box culverts at the Kurnool-side approach",
          amountPaise: rupees(6240000),
          rateBasis: "Our proposal with its cost sheet, as on paper",
        }),
        "demo-cos-2",
        { reference: "COS-02", source: "EARLIER", state: "WITH_CLIENT", sent_on: "2026-11-28" },
      );
    },
    extra() {
      const asked = recordInstruction(
          deps,
          call(surveyor(lake), lake, {
            fileId: paper(lake, "site-order-book-46", "Site order book, page 46"),
            givenOn: "2026-12-02",
            givenBy: "Arvind S",
            level: "Resident Engineer",
            firm: "Spectrum Consultants",
            channel: "SITE_ORDER_BOOK",
            documentRef: "Page 46",
            description: "Chase and make good for conduits in RCC walls",
            leadsTo: "EXTRA",
          }),
          "demo-cli-9",
          { source: "EARLIER" },
        );
      saveExtraItem(
          deps,
          call(surveyor(lake), lake, {
            kind: "EXTRA",
            instructionId: asked.id,
            description: "Chasing and making good for conduits in RCC walls",
            unit: "m",
            quantityMilli: 1600000,
            analysisId: analysis(),
          }),
          "demo-ei-4",
          { reference: "EI-04", source: "EARLIER", state: "WITH_CLIENT", sent_on: "2026-12-05" },
        );
    },
  };
}
function tools(db, config, time) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const now = Date.parse(time),
    deps = withBill({ db, config, clock: () => now }),
    s = store(deps, { companyId: "CLS", userId: "seed" });
  return { deps, s, call: (body, params) => ({ actor: s.person("CLS:pavan.r"), params, body: { projectId: lake, ...body } }) };
}
// The items near their limit and DS-03. They read the measurements of November, which the
// client's measurement book brings (clientBook.js), so they come after it.
export function seedBillLimits(db, config) {
  const { deps, s, call } = tools(db, config, "2026-12-10T11:00:00+05:30");
  if (
    !s.one("SELECT 1 FROM bill_mb_checks WHERE company_id=?", s.c) ||
    ["bill_qty_forecasts", "bill_deviation_statements"].some((t) => s.one(`SELECT 1 FROM ${t} WHERE company_id=?`, s.c))
  )
    return 0;
  const start = s.one("SELECT total_changes() n").n;
  return atomic(db, () => {
    for (const [itemCode, description, unit, contractMilli, earlierMilli, forecastMilli] of items)
      openingItem(deps, call({ itemCode, description, unit, contractMilli, earlierMilli, forecastMilli }));
    saveStatement(
      deps,
      call({ itemKey: "E-2.01", reason: "More light points in the flats than in the tender drawings" }),
      "demo-ds-3",
      { reference: "DS-03", source: "EARLIER", state: "WITH_CLIENT", sent_on: "2026-12-10" },
    );
    return s.one("SELECT total_changes() n").n - start;
  });
}
// WO-0006 does the work of EI-04. It is seeded with the work orders, after the bills.
export function seedExtraWork(db, config) {
  const { deps, s, call } = tools(db, config, "2026-12-18T10:20:00+05:30"),
    extra = s.one("SELECT * FROM bill_extra_items WHERE company_id=? AND reference='EI-04' AND deleted_at IS NULL", s.c),
    work = s.one(
      "SELECT i.id FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE o.company_id=? AND o.reference='WO-0006' AND i.deleted_at IS NULL",
      s.c,
    );
  if (!extra?.analysis_id || !work || extra.work_order_item_id) return 0;
  const start = s.one("SELECT total_changes() n").n;
  linkWork(deps, call({ version: extra.version, workOrderItemId: work.id }, { id: extra.id }));
  return s.one("SELECT total_changes() n").n - start;
}
