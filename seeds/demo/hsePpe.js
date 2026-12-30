// The scenario of PPE: the equipment of both projects in Stores, the kits, what the
// two work orders say, and the issues of December. It is not part of the standard
// demo, because new stock and a new recovery would change the pages of Stores and of
// Subcontracts. The tests and the pictures of ERP-120 use it. All of it is invented.
import { importStock } from "../../src/server/modules/inv/openingStock.js";
import { setItemRule, storesOf } from "../../src/server/modules/inv/stores.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import { issuePpe } from "../../src/server/modules/hse/ppe.js";
import { saveItem, saveKit } from "../../src/server/modules/hse/ppeKits.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { openingType } from "../../src/shared/stores.js";
import { hseDesk } from "./hse.js";
const lake = "LVR-A",
  bridge = "NH44-B";
// Equipment, item of Stores, unit, days until it is replaced.
const equipment = {
  HEL: ["Helmet", "Safety helmet with chin strap", "no.", 365],
  SHO: ["Safety shoes", "Safety shoes, steel toe", "pair", 365],
  VES: ["Vest", "Reflective vest", "no.", 180],
  GLC: ["Cut-resistant gloves", "Cut-resistant gloves", "pair", 14],
  HAR: ["Full-body harness", "Full-body harness, double lanyard", "no.", 730],
  FSH: ["Face shield", "Welding face shield", "no.", 365],
  APR: ["Apron", "Leather apron", "no.", 180],
  GLW: ["Welding gloves", "Welding gloves", "pair", 30],
};
const codes = (prefix, list) => list.map((n) => `${prefix}-W-${String(n).padStart(3, "0")}`);
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const benders = codes("BHV", [87, ...range(101, 13)]),
  piling = codes("KRP", range(4, 6));
const sites = [
  {
    projectId: lake,
    keeper: "naresh.p",
    pm: "ramesh.p",
    safety: "anil.r",
    order: "WOP-0001",
    term: "FREE",
    stock: { HEL: [40, 420], SHO: [30, 980], VES: [40, 160], GLC: [60, 180], HAR: [12, 3280] },
    kits: { "": ["HEL", "SHO", "VES"], "Bar bender": ["HEL", "SHO", "VES", "GLC"] },
    issues: [
      ["2026-12-02 09:10", (n) => ({ HEL: n < 10, SHO: n < 8, VES: n < 7, HAR: n < 7 }), benders.slice(0, 10)],
      ["2026-12-08 09:00", () => ({ GLC: true }), benders],
    ],
  },
  {
    projectId: bridge,
    keeper: "yadagiri.m",
    pm: "venkat.s",
    safety: "farhan.s",
    order: "WOP-0002",
    term: "RECOVER",
    stock: { HEL: [30, 420], SHO: [20, 980], VES: [20, 160], GLC: [30, 180], HAR: [6, 3080], FSH: [6, 640], APR: [6, 760], GLW: [10, 340] },
    kits: { "": ["HEL", "SHO", "VES"], "Piling crew": ["HEL", "SHO", "VES", "GLC"], Welder: ["HEL", "SHO", "FSH", "APR", "GLW"] },
    issues: [
      ["2026-12-03 08:30", (n) => ({ HEL: true, SHO: true, VES: n < 3, HAR: n < 3 }), piling],
      ["2026-12-08 08:40", () => ({ GLC: true }), piling],
    ],
  },
];
export function seedHsePpe(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = hseDesk(db, config),
    { s, at, call, who } = d;
  if (
    s.one("SELECT 1 FROM hse_ppe_items WHERE company_id=?", s.c) ||
    !s.one("SELECT 1 FROM hse_workers WHERE company_id=? AND code='KRP-W-001'", s.c)
  )
    return 0;
  return atomic(db, () => {
    const deps = withInv(d.deps),
      flow = workflow(deps);
    for (const x of sites) {
      const { projectId } = x,
        keeper = who(x.keeper),
        g = { deps, actor: keeper, s: store(deps, keeper), projectId },
        order = s.one("SELECT * FROM ctr_work_orders WHERE company_id=? AND reference=?", s.c, x.order),
        detail = JSON.parse(order.order_detail || "{}"),
        items = {},
        // The code of an item is its own in the whole company.
        codeOf = (key) => `PPE-${projectId === lake ? "L" : "N"}-${key}`;
      at("2026-12-01 10:00");
      // An order from before the ERP: its term on PPE is entered with it.
      s.save(
        "ctr_work_orders",
        { order_detail: JSON.stringify({ ...detail, terms: { ...detail.terms, ppeIssue: x.term } }) },
        order,
      );
      const place = storesOf(g).find((p) => p.kind === "MAIN");
      for (const key of Object.keys(x.stock)) {
        const [, name, unit] = equipment[key];
        items[key] = s.save("mdm_items", { project_id: projectId, code: codeOf(key), name, in_use: 1 });
        s.save("mdm_item_profiles", { category: "PPE", unit }, null, items[key]);
        setItemRule(g, { itemId: items[key], unit });
      }
      const { document } = importStock(
        deps,
        keeper,
        {
          storeId: place.id,
          asOf: "2026-12-01",
          dryRun: false,
          rows: Object.entries(x.stock).map(([key, [quantity, rate]]) => ({
            store: place.code,
            item: codeOf(key),
            quantity: String(quantity),
            unit: equipment[key][2],
            rate: String(rate),
          })),
        },
        "demo-ppe-" + projectId,
      );
      for (const login of [x.pm, "lakshmi.v"]) {
        const { taskId } = flow.protocol(who(login), { docType: openingType, docId: document.id });
        flow.transition(who(login), taskId, "act", { action: "approve", comment: "Agrees with the count sheets" }, "demo-ppe-" + projectId + login);
      }
      const kinds = {};
      for (const key of Object.keys(x.stock)) {
        const page = call(saveItem, "naveen.t", { projectId, ppe: equipment[key][0], itemId: items[key], replaceDays: equipment[key][3] });
        kinds[key] = page.items.find((i) => i.itemId === items[key]).id;
      }
      for (const [trade, list] of Object.entries(x.kits))
        call(saveKit, "naveen.t", { projectId, trade, ppe: list.map((key) => equipment[key][0]) });
      for (const [n, [time, given, crew]] of x.issues.entries()) {
        at(time);
        call(
          issuePpe,
          x.safety,
          {
            projectId,
            storeId: place.id,
            workOrderId: order.id,
            workers: crew.map((code, i) => ({
              code,
              ack: "CARD",
              items: Object.entries(given(i))
                .filter(([, yes]) => yes)
                .map(([key]) => ({ ppeItemId: kinds[key] })),
            })),
          },
          undefined,
          `demo-ppe-issue-${projectId}-${n}`,
        );
      }
    }
    return 1;
  });
}
