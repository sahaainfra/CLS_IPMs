import { adjustType } from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { longDay, longTime, paper } from "../proc/print.js";
import { store } from "../updates/store.js";
import { oneAdjustment } from "./adjustments.js";
import { approvalsOf, makerOf } from "./protocolPrint.js";
import { quantity } from "./service.js";
// The stock adjustment on paper. Its value is on it for the people who may see
// values.
export async function printAdjustment(deps, actor, id, q) {
  const a = oneAdjustment(deps, actor, id),
    g = { deps, actor, s: store(deps, actor), projectId: a.project };
  check(
    can(actor, "inv.home.view", { projectId: a.project }),
    403,
    "Stores access denied",
  );
  return paper(g, {
    q,
    formatNo: "CLS/STR/F-06",
    reportKey: "inv-adjustment",
    filters: { adjustmentId: a.id },
    docType: adjustType,
    docId: a.id,
    maker: makerOf(g, adjustType, a.id),
    data: {
      approvals: approvalsOf(g, [adjustType], a.id),
      number: a.reference,
      date: longDay(a.postedOn ?? a.madeAt.slice(0, 10)),
      party: a.store,
      boxes: [
        [
          {
            title: "STORE",
            name: a.store,
            rows: [
              ["Kind", a.kindLabel],
              ...(a.count
                ? [
                    ["Count", a.count.reference],
                    ["Counted", longTime(a.count.countedAt)],
                  ]
                : []),
              ...(a.transfer ? [["Transfer", a.transfer.reference]] : []),
            ],
            region: "shipto",
          },
          {
            title: "DETAILS",
            rows: [
              ["Number", a.reference],
              ["Project", a.project],
              ["Made by", a.madeBy],
              ["State", a.label],
              ...(a.postedOn ? [["Posted on", longDay(a.postedOn)]] : []),
            ],
            region: "number",
          },
        ],
      ],
      columns: [
        { k: "no", label: "No.", type: "num" },
        { k: "item", label: "Item", min: 40 },
        { k: "unit", label: "Unit", nowrap: true },
        { k: "book", label: "Book", type: "qty" },
        { k: "counted", label: "Counted", type: "qty" },
        { k: "difference", label: "Difference", nowrap: true },
        ...(a.values ? [{ k: "loss", label: "Loss ₹", type: "money" }] : []),
      ],
      lines: a.lines.map((l, i) => ({
        no: i + 1,
        item: [
          { t: l.item, bold: true },
          {
            t: [l.reasonLabel, l.note].filter(Boolean).join(". "),
            soft: true,
            pt: 7.25,
          },
        ],
        unit: l.unit,
        book: l.bookMilli,
        counted: l.countedMilli,
        difference:
          (l.differenceMilli < 0 ? "−" : "+") +
          quantity(Math.abs(l.differenceMilli)),
        loss: l.valuePaise,
      })),
      ...(a.values && a.lines.every((l) => l.valuePaise >= 0)
        ? { sum: "loss", sumLabel: "Loss at cost ₹" }
        : {}),
      after: a.reason ? [{ title: "REASON", text: a.reason }] : [],
    },
  });
}
