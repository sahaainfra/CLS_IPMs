import {
  issueKindWord,
  issuePhotos,
  issueType,
  returnPhotos,
  returnType,
} from "../../../shared/stores.js";
import { longDay, longTime, paper } from "../proc/print.js";
import { approvalsOf } from "./protocolPrint.js";
import {
  issueLines,
  issueScope,
  oneIssue,
  oneReturn,
  returnScope,
} from "./issueRead.js";
import { quantity } from "./service.js";
// The issue slip and the return note, with the box of the receiver. Material
// is on them by quantity: its value stays inside the company.
const columns = [
  { k: "no", label: "No.", type: "num" },
  { k: "item", label: "Description", min: 50 },
  { k: "qty", label: "Quantity", type: "qty" },
  { k: "unit", label: "Unit", nowrap: true },
  { k: "note", label: "Remarks", min: 26, weight: 0.5 },
];
const how = {
  APP: "Confirmed on the phone",
  CODE: "By code",
  PAPER: "On paper",
};
const box = (role, name, at) => ({
  role,
  name: name ?? "",
  designation: "",
  at: name && at ? longTime(at) : "",
  state: name ? "signed" : "none",
});
function receiverBox(role, said, org) {
  // Without a confirmation the box stays open for a signature on paper.
  if (!said.at || said.how === "PAPER") return { role, state: "outside", org };
  return {
    ...box(role, said.name, said.at),
    designation: [how[said.how], said.mobile].filter(Boolean).join(" · "),
  };
}
const photoRows = (photos, labels) =>
  Object.entries(labels)
    .map(([purpose, label]) => [
      label,
      String(photos.filter((p) => p.purpose === purpose).length),
    ])
    .filter(([, n]) => n !== "0");
const line = (l, i, refs, note) => ({
  no: i + 1,
  item: [
    { t: l.item, bold: true },
    { t: l.itemCode },
    { t: refs.filter(Boolean).join(" · "), soft: true, pt: 7.25 },
  ],
  qty: l.quantityMilli,
  unit: l.unit,
  note: note.filter(Boolean).join(". "),
});
export async function printIssue(deps, actor, id, q) {
  const { g, slip } = issueScope(deps, actor, id),
    d = oneIssue(deps, actor, slip.id),
    said = d.acknowledgement,
    photos = photoRows(d.photos, issuePhotos);
  return paper(g, {
    q,
    formatNo: "CLS/STR/F-03",
    reportKey: "inv-issue",
    filters: { issueId: slip.id },
    issued: slip.state === "POSTED",
    issueType,
    issueId: slip.id,
    people: [
      box("Issued by", d.issuedBy, slip.posted_at),
      receiverBox("Received by", said, d.to.who),
    ],
    data: {
      approvals: approvalsOf(g, [issueType], slip.id),
      number: slip.reference,
      date: longDay(slip.day),
      party: d.kindLabel + ": " + d.to.name,
      boxes: [
        [
          {
            title: "ISSUED TO",
            name: d.to.name,
            rows: [
              ["Receiver", d.to.who],
              ...(d.wbsCode ? [["Work", d.wbsCode]] : []),
              ...(d.machine
                ? [
                    ["Meter", quantity(d.machine.meterMilli)],
                    ["Operator", d.machine.operator],
                  ]
                : []),
            ],
            region: "shipto",
          },
          {
            title: "DETAILS",
            rows: [
              ["Number", slip.reference],
              ["Date", longDay(slip.day)],
              ["Project", slip.project_id],
              ["Store", d.store.name],
              ...(d.requisition
                ? [["Requisition", d.requisition.reference]]
                : []),
              ["State", d.label],
              ...photos,
            ],
            region: "number",
          },
        ],
      ],
      columns,
      lines: d.lines.map((l, i) =>
        line(
          l,
          i,
          [l.wbsCode, ...l.lots.map((t) => "Week " + t.week)],
          [
            ...l.words,
            l.returnable && "To come back by " + longDay(l.dueOn),
            issueLines(g.s, slip.id)[i].returned_milli > 0 &&
              "Came back " + quantity(l.returnedMilli) + " " + l.unit,
          ],
        ),
      ),
      after: [
        ...(d.recoveryWords
          ? [{ title: "RECOVERY", text: d.recoveryWords }]
          : []),
        ...(slip.note ? [{ title: "NOTE", text: slip.note }] : []),
      ],
    },
  });
}
export async function printReturn(deps, actor, id, q) {
  const { g, row } = returnScope(deps, actor, id),
    d = oneReturn(deps, actor, row.id);
  return paper(g, {
    q,
    formatNo: "CLS/STR/F-04",
    reportKey: "inv-return",
    filters: { returnId: row.id },
    docType: returnType,
    docId: row.id,
    ...(d.subcontractor && { accepts: d.subcontractor }),
    data: {
      approvals: approvalsOf(g, [returnType], row.id),
      number: row.reference,
      date: longDay(row.day),
      party: "Returned by: " + (d.subcontractor ?? d.from.name),
      boxes: [
        [
          {
            title: "RETURNED TO",
            name: d.store,
            rows: [
              ["From", d.subcontractor ?? d.from.name],
              ...(row.receiver_name
                ? [["Handed back by", row.receiver_name]]
                : []),
              ...(d.acknowledgement.at
                ? [
                    [
                      "Confirmed",
                      [
                        d.acknowledgement.name,
                        d.acknowledgement.mobile,
                        longTime(d.acknowledgement.at),
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    ],
                  ]
                : []),
            ],
            region: "shipto",
          },
          {
            title: "DETAILS",
            rows: [
              ["Number", row.reference],
              ["Date", longDay(row.day)],
              ["Project", row.project_id],
              ["Issue", d.issue.reference + " · " + issueKindWord(d.issue.kind, d.issue.purpose)],
              ["State", d.label],
              ...photoRows(d.photos, returnPhotos),
            ],
            region: "number",
          },
        ],
      ],
      columns,
      lines: d.lines.map((l, i) =>
        line(
          l,
          i,
          [l.wbsCode, "Issued " + quantity(l.issuedMilli) + " " + l.unit],
          [l.conditionLabel, l.bin && "Damaged bin"],
        ),
      ),
      after: [{ title: "REASON", text: row.reason }],
    },
  });
}
