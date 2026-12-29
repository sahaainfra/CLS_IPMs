import { store } from "../../src/server/modules/updates/store.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { addManpower, recordDay } from "../../src/server/modules/ctr/labour.js";
import {
  complianceRow,
  saveMonth,
  verifyMonth,
} from "../../src/server/modules/ctr/compliance.js";
import { complianceItems } from "../../src/shared/labour.js";
import { certificate } from "./plant.js";
// The days that the site diary has. The two Sundays were days off.
const days = [4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17],
  at = (day, time = "12:30") =>
    Date.parse("2026-12-" + String(day).padStart(2, "0") + "T" + time + ":00Z");
export const sites = [
  {
    projectId: "LVR-A",
    partner: "BHC",
    surveyor: "pavan.r",
    engineer: "kiran.j",
    days,
    trades: { "Bar benders": 30, "Concrete gang": 50 },
    diary: {
      "Bar benders": [28, 28, 28, 27, 27, 27, 27, 27, 26, 26, 25, 22],
      "Concrete gang": [48, 47, 46, 47, 46, 45, 45, 44, 44, 43, 43, 36],
    },
    wages: [
      { category: "Mason", skill: "Skilled", ratePaise: 95000 },
      { category: "Helper", skill: "Unskilled", ratePaise: 70000 },
    ],
    verified: 8,
  },
  {
    projectId: "NH44-B",
    partner: "PILING",
    surveyor: "mounika.s",
    engineer: "gopal.k",
    days,
    trades: { "Piling crew": 24 },
    diary: { "Piling crew": [24, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 22] },
    wages: [{ category: "Rigger", skill: "Skilled", ratePaise: 90000 }],
    verified: 9,
  },
];
export function seedLabour(deps) {
  const base = store(deps, { companyId: "CLS", userId: "seed" }),
    person = (login) => base.person("CLS:" + login);
  for (const x of sites) {
    const order = base.one(
      `SELECT o.id,o.reference,o.subcontractor_id,o.ends_on FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE o.company_id='CLS' AND o.project_id=? AND c.code=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY o.reference LIMIT 1`,
      x.projectId,
      x.partner,
    );
    if (
      !order ||
      base.one(
        "SELECT 1 FROM ctr_labour_commitments WHERE work_order_id=?",
        order.id,
      )
    )
      continue;
    const on = (day, time) =>
        withCtr({ ...deps, deliver: () => {}, clock: () => at(day, time) }),
      projectId = x.projectId,
      subcontractorId = order.subcontractor_id;
    for (const [i, [trade, workers]] of Object.entries(x.trades).entries())
      addManpower(on(4, "03:30"), {
        actor: person(x.surveyor),
        body: {
          projectId,
          workOrderId: order.id,
          trade,
          workers,
          from: "2026-12-04",
          to: order.ends_on > "2026-12-31" ? order.ends_on : "2027-03-31",
          ...(i && { reason: "Labour schedule of the work order" }),
        },
      });
    for (const [i, day] of days.entries())
      recordDay(on(day), {
        actor: person(x.engineer),
        body: {
          projectId,
          subcontractorId,
          day: "2026-12-" + String(day).padStart(2, "0"),
          rows: Object.entries(x.diary).map(([trade, list]) => ({
            trade,
            workers: list[i],
          })),
        },
      });
    const g = { ...deps, s: base, projectId };
    if (complianceRow(g, subcontractorId, "2026-11")) continue;
    const maker = person(x.surveyor),
      entry = on(x.verified - 1, "09:00"),
      key = "demo-compliance-" + x.partner,
      items = {};
    for (const [k, v] of Object.entries(complianceItems))
      if (v.file) {
        const reference = "DEMO-" + k + "-1126";
        items[k] = {
          state: "OK",
          reference,
          fileId: files(entry).generatedPdf(
            maker,
            { projectId, name: v.label + " Nov 2026.pdf" },
            certificate(v.label, "Nov 2026"),
            key + "-" + k,
          ).id,
        };
      }
    const saved = saveMonth(
      entry,
      {
        actor: maker,
        body: {
          projectId,
          subcontractorId,
          month: "2026-11",
          items,
          wages: x.wages,
          submit: true,
        },
      },
      key,
    );
    verifyMonth(on(x.verified, "06:30"), {
      actor: person("anil.m"),
      params: { id: saved.id },
      body: { action: "verify", version: saved.version },
    });
  }
}
