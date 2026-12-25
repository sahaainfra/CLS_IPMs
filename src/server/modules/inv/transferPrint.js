import { can } from "../../platform/authz/index.js";
import {
  gatepassType,
  issueCreate,
  storesHome,
  storesReport,
  transferEntity,
  transferType,
} from "../../../shared/stores.js";
import { check } from "../eng/validators.js";
import { longDay, longTime, paper } from "../proc/print.js";
import { today } from "../updates/store.js";
import { approvalsOf, makerOf } from "./protocolPrint.js";
import { onePass, passScope } from "./gatePasses.js";
import { quantity } from "./service.js";
import { transferLines } from "./transferCost.js";
import { registrationOf } from "./transferGst.js";
import { oneTransfer, photoCount, transferScope } from "./transferRead.js";
const box = (role, name = "", at = null) => ({
  role,
  name: name ?? "",
  designation: "",
  at: name && at ? longTime(at) : "",
  state: name ? "signed" : "none",
});
const open = (role, org) => ({ role, state: "outside", org });
// The delivery challan that goes with the truck, in three marked copies. It has
// the value of the goods, so it opens to the people who may see values.
export async function printChallan(deps, actor, id, q) {
  const { s, t, from, to } = transferScope(deps, actor, id);
  check(
    [t.project_id, t.to_project_id].some(
      (projectId) =>
        can(actor, storesReport, { projectId }) ||
        can(actor, issueCreate, { projectId }),
    ),
    403,
    "Stores access denied",
  );
  check(t.dispatched_at, 409, "The challan comes with the dispatch");
  const d = oneTransfer(deps, actor, t.id),
    // The paper belongs to the sending project. The receiving one may print it.
    projectId = can(actor, storesHome, { projectId: t.project_id })
      ? t.project_id
      : t.to_project_id,
    g = { deps, actor, s, projectId },
    party = (store) => {
      const r = registrationOf(s, store.project_id, t.dispatched_on);
      return {
        name: store.name,
        address: r?.address ?? store.project_id,
        gstin: r?.gstin ?? "",
        state: r?.state_name ?? "",
        contact: "",
      };
    };
  return paper(g, {
    q,
    formatNo: "CLS/STR/F-02",
    reportKey: "inv-transfer",
    filters: { transferId: t.id },
    issued: true,
    issueType: "INV_TRANSFER",
    issueId: t.id,
    people: [
      box("Issued by", s.person(t.dispatched_by)?.name, t.dispatched_at),
      d.between
        ? box("Authorised by", d.steps[1].by, d.steps[1].at)
        : open("Authorised by", ""),
      open("Carried by", t.driver_name ?? ""),
      t.received_at
        ? box("Received by", s.person(t.received_by)?.name, t.received_at)
        : open("Received by", to.name),
    ],
    data: {
      approvals: approvalsOf(g, [transferType], t.id),
      number: t.challan_no ?? t.reference,
      date: longDay(t.dispatched_on),
      from: party(from),
      to: party(to),
      details: [
        ["Challan", t.challan_no ?? t.reference],
        ["Date", longDay(t.dispatched_on)],
        ["Transfer", t.reference],
        [
          "Reason",
          d.between ? "Transfer between own sites" : "Within one project",
        ],
        ["For", t.reason],
      ],
      transport: [
        ["Vehicle", t.vehicle_no ?? ""],
        ["Driver", t.driver_name ?? ""],
        ["E-way bill", t.eway_bill_no ?? "Not needed"],
        ["Left at", longTime(t.dispatched_at)],
        ["Photos", String(photoCount(s, t.id, transferEntity))],
      ],
      lines: transferLines(s, t.id)
        .filter((l) => l.dispatched_milli)
        .map((l) => {
          const item = s.find("mdm_items", l.item_id);
          return {
            name: item.name,
            detail: item.code,
            hsn: item.hsn ?? "",
            qty: l.dispatched_milli,
            unit: l.unit,
            rate: l.rate_paise,
            amount: l.value_paise,
          };
        }),
    },
  });
}
const columns = [
  { k: "no", label: "No.", type: "num" },
  { k: "item", label: "What leaves", min: 50 },
  { k: "qty", label: "Quantity", type: "qty" },
  { k: "unit", label: "Unit", nowrap: true },
  { k: "due", label: "Back by", nowrap: true },
  { k: "back", label: "Came back", nowrap: true },
];
// The pass the guard keeps, with a box for his check at the gate.
export async function printPass(deps, actor, id, q) {
  const { g, row } = passScope(deps, actor, id),
    d = onePass(deps, actor, row.id);
  return paper(g, {
    q,
    formatNo: "CLS/STR/F-05",
    reportKey: "inv-gate-pass",
    filters: { gatePassId: row.id },
    ...(d.sent
      ? {
          docType: gatepassType,
          docId: row.id,
          maker: makerOf(g, gatepassType, row.id),
        }
      : {
          issued: ["OUT", "CLOSED"].includes(row.state),
          issueType: gatepassType,
          issueId: row.id,
          people: [box("Issued by", d.madeBy, row.created_at)],
        }),
    data: {
      approvals: approvalsOf(g, [gatepassType], row.id),
      number: row.reference,
      date: longDay(today({ clock: () => Date.parse(row.created_at) })),
      party: "Goes to: " + row.party,
      boxes: [
        [
          {
            title: "GOES TO",
            name: row.party,
            rows: [
              ["Reason", row.purpose],
              ["Vehicle", row.vehicle_no ?? ""],
            ],
            region: "shipto",
          },
          {
            title: "DETAILS",
            rows: [
              ["Number", row.reference],
              ["Project", row.project_id],
              ["Store", d.store],
              ["Kind", row.returnable ? "Returnable" : "Not returnable"],
              ...(row.for_sale ? [["Sale", "Yes"]] : []),
              ["State", d.label],
            ],
            region: "number",
          },
        ],
        [
          {
            title: "GATE CHECK BY THE GUARD",
            rows: [
              ["Name", ""],
              ["Out at", ""],
              ["Back at", ""],
              ["Signature", ""],
            ],
            region: "scope",
          },
        ],
      ],
      columns,
      lines: d.lines.map((l, i) => ({
        no: i + 1,
        item: [{ t: l.description, bold: true }],
        qty: l.quantityMilli,
        unit: l.unit,
        due: l.dueOn ? longDay(l.dueOn) : "",
        back: l.returnedMilli
          ? quantity(l.returnedMilli) +
            (l.returnedOn ? ", " + longDay(l.returnedOn) : "")
          : "",
      })),
    },
  });
}
