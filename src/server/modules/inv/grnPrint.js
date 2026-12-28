import {
  grnPhotos,
  exceptionType,
  grnType,
  qualityStates,
  receiptKinds,
} from "../../../shared/stores.js";
import { longDay, paper } from "../proc/print.js";
import { files } from "../core/files/service.js";
import { approvalsOf } from "./protocolPrint.js";
import { grnScope, itemOf, linesOf, oneGrn, orderSide } from "./grns.js";
import { quantity } from "./service.js";
// The small copy of a photo. A paper without its photo still prints.
function photoBytes(deps, actor, id) {
  try {
    const all = files(deps),
      { previewUrl } = all.get(actor, id),
      { bytes } = all.download(
        actor,
        id,
        Object.fromEntries(new URL(previewUrl, "http://erp").searchParams),
      );
    return new Uint8Array(bytes);
  } catch {
    return null;
  }
}
// The goods receipt note. Every word of the receipt is on the paper as it is on
// the screen: an order still awaited, a test report that is not there.
export async function printGrn(deps, actor, id, q) {
  const { g, grn } = grnScope(deps, actor, id),
    { s } = g,
    d = oneGrn(deps, actor, grn.id),
    rows = linesOf(s, grn.id),
    vendor = grn.vendor_id && s.find("mdm_catalog", grn.vendor_id),
    active = d.links.filter((k) => k.state === "ACTIVE"),
    posted = grn.state === "POSTED",
    awaited = d.noPo && !d.noPo.settled,
    photos = Object.entries(grnPhotos)
      .map(([purpose, label]) => [
        label,
        String(d.photos.filter((f) => f.purpose === purpose).length),
      ])
      .filter(([, n]) => n !== "0"),
    quality = d.lines.find((l) => l.qualityBy);
  // The first photos of the receipt, small.
  const shown = d.photos.slice(0, 4).map((f, i) => ({
      name: "photo" + i,
      label: grnPhotos[f.purpose] ?? "Photo",
      bytes: photoBytes(deps, actor, f.id),
    })),
    pictures = shown.filter((p) => p.bytes);
  const signed = (role, name, at) => ({
    role,
    name: name ?? "",
    designation: "",
    at: name && at ? longDay(at) : "",
    state: name ? "signed" : "none",
  });
  return paper(g, {
    q,
    formatNo: "CLS/STR/F-01",
    reportKey: "inv-grn",
    filters: { grnId: grn.id },
    issued: posted,
    issueType: grnType,
    issueId: grn.id,
    people: [
      signed("Received by", d.receivedBy, grn.received_on),
      signed("Checked by", d.checkedBy, grn.checked_on),
      signed("Quality", quality?.qualityBy, quality?.qualityOn),
      { role: "Delivered by", state: "outside", org: d.vendor },
    ],
    pictures: Object.fromEntries(pictures.map((p) => [p.name, p.bytes])),
    data: {
      pictures: pictures.map(({ name, label }) => ({ name, label })),
      approvals: approvalsOf(g, [grnType, exceptionType], grn.id),
      number: grn.reference,
      vendor: {
        name: d.vendor,
        code: vendor?.code,
        gstin: vendor ? JSON.parse(vendor.details).gstin || null : null,
        phone: d.supplierPhone,
      },
      details: [
        ["Number", grn.reference],
        ["Received on", longDay(grn.received_on)],
        ["Order", d.order?.reference ?? receiptKinds[grn.kind]],
        ...(awaited ? [["Order state", receiptKinds.AWAITED]] : []),
        ...active.map((k) => [
          "Linked order",
          k.reference + ", received before the PO",
        ]),
        ["State", d.label],
      ],
      shipTo: {
        name: d.store.name,
        rows: [
          ["Store", d.store.code],
          ["Project", grn.project_id],
          ["Received by", d.receivedBy],
        ],
      },
      vehicle: [
        ["Vehicle", grn.vehicle_no ?? "Not written"],
        [
          "Challan",
          [grn.challan_no, grn.challan_on && longDay(grn.challan_on)]
            .filter(Boolean)
            .join(" · ") || "Not written",
        ],
      ],
      quality: d.lines.map((l) => [
        l.item,
        (l.quality ?? "Not posted") +
          (l.testReport ? " · " + l.testReport : "") +
          (l.madeOn ? " · made " + longDay(l.madeOn) : ""),
      ]),
      photos: photos.length ? photos : [["Photos", "0"]],
      lines: [
        // Counted in the order's unit. The note says what the store keeps.
        ...rows.map((l, i) => ({
          name: itemOf(s, l.item_id).name,
          detail: d.lines[i].itemCode,
          unit: orderSide(l).unit,
          open: d.lines[i].schedule?.quantityMilli ?? 0,
          delivered: orderSide(l).delivered,
          accepted: orderSide(l).accepted,
          short: orderSide(l).short,
          rejected: orderSide(l).rejected,
          note: [
            l.order_unit &&
              "In stock: " + quantity(l.accepted_milli) + " " + l.unit,
            l.reject_reason,
            l.quality_state !== "NO_TEST" && qualityStates[l.quality_state],
            awaited && receiptKinds.AWAITED,
          ]
            .filter(Boolean)
            .join(". "),
        })),
        ...d.typed.map((t) => ({
          name: t.name,
          detail: "Item code to come",
          unit: t.unit,
          open: 0,
          delivered: t.deliveredMilli,
          accepted: t.acceptedMilli,
          short: 0,
          rejected: 0,
          note: receiptKinds.AWAITED,
        })),
      ],
    },
  });
}
