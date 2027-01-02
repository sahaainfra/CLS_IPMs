// One paper from its format, its layout and its data: pages, faults and, when asked, the PDF.
import {
  deliveryChallan,
  goodsReceipt,
  letter,
  note,
  paymentVoucher,
  purchaseOrder,
  raBill,
  taxInvoice,
  workOrder,
} from "./documents.js";
import { checkLayout } from "./check.js";
import { createLayout, layoutDocument } from "./layout.js";
import { dailyReport } from "./dprPaper.js";
import { slip } from "./papers.js";
import { createFaces, renderPdf } from "./renderPdf.js";
const titled = (build, title) => (d) => build({ title, ...d });
const debit = titled(note, "DEBIT NOTE"),
  credit = titled(note, "CREDIT NOTE");
export const builders = {
  "CLS/PUR/F-01": purchaseOrder,
  "CLS/PUR/F-02": titled(purchaseOrder, "HIRE ORDER"),
  "CLS/PUR/F-03": titled(purchaseOrder, "SERVICE ORDER"),
  "CLS/PUR/F-04": titled(slip, "REQUEST FOR QUOTATION"),
  "CLS/PUR/F-05": titled(slip, "COMPARATIVE STATEMENT"),
  "CLS/SUB/F-01": workOrder,
  "CLS/SUB/F-02": titled(slip, "MEASUREMENT SHEET"),
  "CLS/SUB/F-03": titled(raBill, "SUBCONTRACTOR RUNNING ACCOUNT BILL"),
  "CLS/SUB/F-04": titled(slip, "COMPLETION CERTIFICATE"),
  "CLS/SUB/F-05": debit,
  "CLS/ADM/F-01": letter,
  "CLS/STR/F-01": goodsReceipt,
  "CLS/STR/F-02": deliveryChallan,
  "CLS/STR/F-03": titled(slip, "ISSUE SLIP"),
  "CLS/STR/F-04": titled(slip, "RETURN NOTE"),
  "CLS/STR/F-05": titled(slip, "GATE PASS"),
  "CLS/STR/F-06": titled(slip, "STOCK ADJUSTMENT"),
  "CLS/STR/F-07": titled(slip, "MATERIAL RECONCILIATION"),
  "CLS/BIL/F-30": taxInvoice,
  "CLS/BIL/F-31": credit,
  "CLS/BIL/F-32": debit,
  "CLS/ACC/F-30": paymentVoucher,
  "CLS/ACC/F-31": titled(paymentVoucher, "PAYMENT ADVICE"),
  "CLS/ACC/F-32": titled(slip, "RECEIPT VOUCHER"),
  "CLS/ACC/F-33": titled(slip, "JOURNAL VOUCHER"),
  "CLS/ACC/F-34": debit,
  "CLS/SIT/F-01": dailyReport,
  "CLS/HSE/F-07": titled(letter, "WRITTEN SAFETY WARNING"),
};
// Marks across the page. The text under them stays readable.
export const marks = {
  draft: { s: "DRAFT · NOT APPROVED", pt: 40 },
  superseded: (by) => ({ s: "SUPERSEDED BY R" + by, pt: 44 }),
  cancelled: { s: "CANCELLED", pt: 64 },
  sample: { s: "SAMPLE", pt: 90 },
};
// The texts a reader must find again on the paper.
function textsOf(d) {
  const parties = [
    "vendor",
    "billTo",
    "shipTo",
    "client",
    "from",
    "to",
    "payee",
  ];
  return [
    d.number,
    ...(d.lines ?? []).flatMap((l) => [l.name, l.detail, l.refs]),
    ...parties.flatMap((k) => [d[k]?.name, d[k]?.address]),
    ...(d.terms ?? []).flatMap((g) =>
      g.clauses.flatMap((c) => (typeof c === "string" ? c : [c.title, c.text])),
    ),
    ...(d.paras ?? []),
    ...[d.scope, d.subject, d.narration, d.declaration],
  ].filter((s) => typeof s === "string" && s);
}
// A tax invoice without one of these is refused. Rates and rules: confirm with the tax adviser.
export function missingInvoiceParts(d) {
  const line = (test) => d.lines?.length > 0 && d.lines.every(test);
  return [
    [
      "supplier name, address and GSTIN",
      d.company?.name && d.company.address && d.company.gstin,
    ],
    [
      "invoice number of 1 to 16 characters",
      /^\S(.{0,14}\S)?$/.test(d.number ?? ""),
    ],
    ["invoice date", d.date],
    ["recipient name and address", d.client?.name && d.client.address],
    ["recipient GSTIN", d.client?.gstin],
    ["HSN or SAC", line((l) => l.hsn)],
    ["description", line((l) => l.name)],
    ["quantity and unit", line((l) => l.qty != null && l.unit)],
    ["taxable value", line((l) => Number.isSafeInteger(l.amount))],
    ["rate of tax", line((l) => Number.isSafeInteger(l.gstBp))],
    ["place of supply", d.shipTo?.name && (!d.interState || d.shipTo.state)],
    ["reverse charge", typeof d.reverseCharge === "boolean"],
    ["signature", d.people?.length],
    ["IRN with its QR code", !d.eInvoice || (d.irn?.length && d.qr)],
  ]
    .filter(([, ok]) => !ok)
    .map(([part]) => part);
}
export function paperDocument(
  { format, layout, data, words, mono = layout.mono, marks: over = [], paper },
  copyMark,
) {
  const people = data.people ?? [];
  return builders[format.no]({
    ...data,
    format,
    copyMark: copyMark ?? data.copyWord,
    words,
    mono,
    paper,
    marks: over,
    style: layout.style,
    termsPlace: layout.termsPlace,
    termsColumns: layout.termsColumns,
    signaturesAt: layout.signaturesAt,
    signPerRow: Math.min(layout.signPerRow, people.length || 1),
    orientation: format.no === "CLS/SUB/F-02" ? "landscape" : format.orientation,
    showTaxTable: data.showTaxTable,
  });
}
// `copies` are the marks of the copies wanted. Every copy has its own page numbers.
export async function makePaper(
  input,
  { fontkit, lib, fonts, faces = createFaces(fontkit, fonts), pdf = true },
) {
  faces.missing.clear();
  const engine = createLayout({
      measure: faces.measure,
      settings: { margin: input.margin },
    }),
    expect = textsOf(input.data),
    pages = [],
    faults = [];
  for (const mark of input.copies?.length ? input.copies : [undefined]) {
    const doc = {
        ...paperDocument(input, mark),
        line: input.line,
        check: input.check?.words,
      },
      laid = layoutDocument(engine, doc);
    faults.push(...checkLayout(laid, { expect, missing: faces.missing, doc }));
    pages.push(...laid.pages);
  }
  const { qr } = input.data;
  const bytes =
    pdf && pages.length
      ? await renderPdf(
          {
            lib,
            fontkit,
            fonts,
            faces,
            images: input.images,
            qrs: { ...input.data.qrs, irn: qr, check: input.check?.qr },
            title: input.data.number,
            subject: input.format.no + " " + input.format.rev,
          },
          pages,
        )
      : null;
  return { pages, faults, bytes };
}
