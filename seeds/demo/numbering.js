import { ensureSeries } from "../../src/server/modules/core/numbering/index.js";
// Initial values only. Later module seeds own their document examples.
const groups = {
  "iam.access.create": "IAM",
  "proj.project.create": "PRJ",
  "proj.wbs.create": "WBS",
  "hr.joining.create": "EMP",
  "hr.employee.create": "ATT LEV HR",
  "hr.expense.create": "EXP",
  "pay.payroll.create": "PAY",
  "mdm.item.create": "item:CEM item:STL",
  "mdm.vendor.create": "VEN SUP",
  "plant.machine.create": "machine:EXC machine:TMX",
  "plant.log.create": "LOG FUEL MNT",
  "rmc.batch.create": "RMC MIX BAT DC",
  "est.estimate.create": "EST RA",
  "proj.version.create": "BOQ",
  "ctr.contract.create": "CTR SUB",
  "ctr.workorder.create": "WO",
  "ctr.jms.create": "JMS",
  "ctr.subbill.create": "SRA RTR",
  "ctr.advance.create": "SAD",
  "ctr.matrecon.create": "SMR",
  "ctr.debitnote.create": "SDN",
  "ctr.closure.create": "NDC SCC",
  "bud.budget.create": "BUD",
  "bud.change.create": "BCR",
  "plan.schedule.create": "SCH ACT BL WP DL",
  "site.dpr.create": "DPR",
  "proc.request.create": "PR",
  "proc.indent.create": "MR",
  "proc.rfq.create": "RFQ",
  "proc.cs.create": "CS",
  "proc.order.create": "PO HO SO OPN PPL SCR WOP",
  "inv.receipt.create": "GR MIN",
  "inv.grn.create": "GRN",
  "inv.req.create": "SRQ",
  "inv.issue.create": "ISS",
  "inv.return.create": "MRT",
  "inv.transfer.create": "STO",
  "inv.gatepass.create": "GP",
  "inv.count.create": "OPS CNT ADJ VRD",
  "inv.recon.create": "MRC",
  "fin.invoice.create": "INV BILL",
  "fin.change.create": "FMC",
};
// The paper work orders went up to WO-0004.
const starts = { WO: 5, SRQ: 14, MR: 198, RFQ: 31, CS: 16, PO: 398, HO: 21, SO: 9, PPL: 5, WP:98, DL:9, BUD: 7, BCR: 4, EST: 12, "item:CEM": 20, "machine:EXC": 4 };
export const numberSeries = Object.entries(groups).flatMap(
  ([createPermission, keys]) =>
    keys.split(" ").map((series) => ({
      series,
      createPermission,
      next_no: starts[series] ?? 1,
    })),
);
export function seedNumbering(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const priorOwners = {
    EMP: "hr.employee.create",
    WBS: "proj.project.create",
    BOQ: "est.estimate.create",
    BCR: "bud.budget.create",
    DPR: "plan.schedule.create",
    MR: "proc.request.create",
    WO: "ctr.contract.create",
    RFQ: "proc.request.create",
    GRN: "inv.receipt.create",
  };
  for (const row of numberSeries)
    ensureSeries(db, {
      companyId: "CLS",
      previousSeedPermission: priorOwners[row.series],
      ...row,...(["SCH","BL","WP","DL"].includes(row.series)?{padding:5,format:"{PREFIX}/{SEQ:5}"}:row.series==="FMC"?{padding:1}:{}),
    });
}
