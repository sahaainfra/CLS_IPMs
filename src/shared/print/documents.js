// @ts-nocheck
// The documents. Each one only names its parts; the look comes from layout.js.
import { drawingRefsBlocks } from "./drawingRefs.js";
import { inr, qty, amountInWords } from "./format.js";
export const TERMS_PLACES = ["annexure", "same-page"];
const pct = (bp) => (bp / 100).toString() + " %";
const sum = (list, k) => list.reduce((n, x) => n + (x[k] ?? 0), 0);
export function gstOf(lines, interState) {
  const map = new Map();
  for (const l of lines) {
    const k = l.hsn + "|" + l.gstBp;
    const g = map.get(k) ?? { hsn: l.hsn, gstBp: l.gstBp, taxable: 0 };
    g.taxable += l.amount;
    // The tax that the document keeps for its lines is printed as it is kept.
    if (l.tax) g.kept = Object.fromEntries(["cgst", "sgst", "igst"].map((k) => [k, (g.kept?.[k] ?? 0) + (l.tax[k] ?? 0)]));
    map.set(k, g);
  }
  const rows = [...map.values()].map(({ kept, ...g }) => {
    if (kept) return interState ? { ...g, igst: kept.igst } : { ...g, cgst: kept.cgst, sgst: kept.sgst };
    const tax = Math.round((g.taxable * g.gstBp) / 10000);
    const half = Math.round((g.taxable * g.gstBp) / 20000);
    return interState ? { ...g, igst: tax } : { ...g, cgst: half, sgst: half };
  });
  return { rows, taxable: sum(rows, "taxable"), cgst: sum(rows, "cgst"), sgst: sum(rows, "sgst"), igst: sum(rows, "igst") };
}
const taxRows = (g, inter, rounding = 0) => {
  // With one rate the rate stands beside the tax; with more, the tax table shows every rate.
  const rates = new Set(g.rows.map((r) => r.gstBp));
  const at = (part) => (rates.size === 1 ? " " + pct([...rates][0] / part) : "");
  const total = g.taxable + g.cgst + g.sgst + g.igst + rounding;
  return {
    total,
    rows: [
      ["Taxable value", inr(g.taxable)],
      ...(inter ? [["IGST" + at(1), inr(g.igst)]] : [["CGST" + at(2), inr(g.cgst)], ["SGST" + at(2), inr(g.sgst)]]),
      ...(rounding ? [["Rounding", inr(rounding)]] : []),
      ["Total ₹", inr(total), true],
    ],
  };
};
const taxTable = (g, inter) => ({
  region: "taxes",
  columns: [
    { k: "hsn", label: "HSN/SAC", min: 26 },
    { k: "taxable", label: "Taxable value ₹", type: "money" },
    ...(inter
      ? [{ k: "r", label: "IGST rate", type: "num" }, { k: "igst", label: "IGST ₹", type: "money" }]
      : [{ k: "r", label: "CGST rate", type: "num" }, { k: "cgst", label: "CGST ₹", type: "money" }, { k: "r2", label: "SGST rate", type: "num" }, { k: "sgst", label: "SGST ₹", type: "money" }]),
    { k: "tax", label: "Total tax ₹", type: "money" },
  ],
  rows: g.rows.map((r) => ({
    hsn: r.hsn,
    taxable: inr(r.taxable),
    r: pct(inter ? r.gstBp : r.gstBp / 2),
    r2: pct(r.gstBp / 2),
    igst: inr(r.igst),
    cgst: inr(r.cgst),
    sgst: inr(r.sgst),
    tax: inr((r.igst ?? 0) + (r.cgst ?? 0) + (r.sgst ?? 0)),
  })),
  totals: g.rows.length > 1 ? [{ hsn: "Total", taxable: inr(g.taxable), igst: inr(g.igst), cgst: inr(g.cgst), sgst: inr(g.sgst), tax: inr(g.cgst + g.sgst + g.igst) }] : [],
});
const itemCell = (l) => [{ t: l.name, bold: true }, ...(l.detail ? [{ t: l.detail }] : []), ...(l.refs ? [{ t: l.refs, soft: true, pt: 7.25 }] : [])];

// A clause is its text, or a title with its text. The office copy also says what is not standard.
export const clauseParts = (c, office) =>
  typeof c === "string"
    ? c
    : [
        { t: c.title, bold: true },
        { t: c.text },
        office && c.office && { t: c.office, soft: true, pt: 7.25 },
      ].filter(Boolean);
// Terms: clauses grouped by heading, numbered 1.1, 1.2. Same function for 5 and for 40 clauses.
function termsBlocks(B, groups, w, office) {
  const out = [];
  groups.forEach((g, gi) => {
    out.push(B.heading(gi + 1 + ". " + g.title, { width: w, region: g.region ?? "terms" }));
    g.clauses.forEach((c, ci) => out.push(...B.para(clauseParts(c, office), w, { indent: 8.5, label: gi + 1 + "." + (ci + 1), region: g.region ?? "terms", after: ci === g.clauses.length - 1 ? 2.2 : 0.8 })));
  });
  return out;
}
function termsSections(B, d, before, sign) {
  const place = d.termsPlace ?? "annexure";
  const cols = d.termsColumns ?? 2;
  if (!d.terms?.length) return [{ blocks: [...before, sign] }];
  if (place === "same-page")
    return [
      { blocks: before },
      { title: B.heading("Terms and conditions", { region: "terms" }), cols, make: (w) => termsBlocks(B, d.terms, w, d.office) },
      { blocks: [B.space(2), sign] },
    ];
  const annex = [
    { newPage: true, annexure: true, blocks: [B.heading("Annexure A: Terms and conditions of " + d.number, { pt: 11, region: "annexure" }), B.space(1)] },
    { cols, make: (w) => termsBlocks(B, d.terms, w, d.office) },
  ];
  if (d.signaturesAt === "end") return [{ blocks: before }, ...annex, { blocks: [B.space(2), sign] }];
  return [{ blocks: [...before, sign] }, ...annex, { blocks: [B.space(1), ...B.para("This annexure is part of " + d.number + ". The signatures on the order cover it.", B.BW)] }];
}
const partyRows = (p) => [
  ["Address", p.address],
  ["GSTIN", p.gstin],
  ["State", p.state],
  ["Contact", p.contact],
];

export function purchaseOrder(d) {
  const inter = d.interState;
  const g = gstOf(d.lines, inter);
  const t = taxRows(g, inter, d.rounding);
  return {
    ...d,
    title: d.title ?? "PURCHASE ORDER",
    party: "Vendor: " + d.vendor.name,
    sections: (B) => {
      const table = B.table({
        region: "items",
        carry: "amount",
        keepWithNext: true,
        columns: [
          { k: "no", label: "No.", type: "num" },
          { k: "item", label: "Item description", min: 50 },
          { k: "hsn", label: "HSN", nowrap: true },
          { k: "qty", label: "Quantity", type: "qty" },
          { k: "unit", label: "Unit", nowrap: true },
          { k: "rate", label: "Rate ₹", type: "money" },
          { k: "gst", label: "GST", type: "num" },
          { k: "amount", label: "Amount ₹", type: "money" },
        ],
        rows: d.lines.map((l, i) => ({ no: i + 1, item: itemCell(l), hsn: l.hsn, qty: qty(l.qty), unit: l.unit, rate: inr(l.rate), gst: pct(l.gstBp), amount: inr(l.amount), value: l.amount })),
      });
      if (table.wide) return [{ blocks: table }];
      const before = [
        B.boxRow([{ title: "VENDOR", name: d.vendor.name, rows: partyRows(d.vendor), region: "vendor" }, { title: "ORDER DETAILS", rows: d.details, region: "number" }], { gap: B.st.grid ? 0 : undefined }),
        B.boxRow([{ title: "BILL TO", name: d.billTo.name, rows: partyRows(d.billTo), region: "billto" }, { title: d.placeTitle ?? "DELIVER TO", name: d.shipTo.name, rows: partyRows(d.shipTo), region: "shipto" }]),
        ...table,
        B.totalsBlock({ rows: t.rows, words: amountInWords(t.total), left: d.totalsNotes ?? [] }),
        ...(d.showTaxTable || g.rows.length > 1 ? B.table(taxTable(g, inter)) : []),
        ...(d.schedule?.length ? [B.heading("Delivery schedule", { region: "schedule" }), ...B.table({ region: "schedule", columns: [{ k: "n", label: "No.", type: "num" }, { k: "d", label: "Date", nowrap: true }, { k: "q", label: "Quantity", type: "qty" }, { k: "r", label: "Remarks", min: 40 }], rows: d.schedule.map((s, i) => ({ n: i + 1, d: s.date, q: qty(s.qty) + " " + s.unit, r: s.note ?? "" })) })] : []),
        B.boxRow([{ title: "PAYMENT TERMS", rows: d.paymentTerms, region: "payment" }, { title: d.termsTitle ?? "DELIVERY AND OTHER TERMS", rows: d.deliveryTerms, region: "delivery" }]),
      ];
      const sign = B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote });
      return termsSections(B, d, before, sign);
    },
  };
}
export function workOrder(d) {
  const o = purchaseOrder({ ...d, title: "WORK ORDER" });
  o.party = "Subcontractor: " + d.vendor.name;
  o.sections = (B) => {
    const inter = d.interState;
    const g = gstOf(d.lines, inter);
    const t = taxRows(g, inter, d.rounding);
    const table = B.table({
      region: "items",
      carry: "amount",
      keepWithNext: true,
      columns: [
        { k: "no", label: "No.", type: "num" },
        { k: "item", label: "Description of work", min: 56 },
        { k: "qty", label: "Quantity", type: "qty" },
        { k: "unit", label: "Unit", nowrap: true },
        { k: "rate", label: "Rate ₹", type: "money" },
        { k: "amount", label: "Amount ₹", type: "money" },
      ],
      rows: d.lines.map((l, i) => ({ no: i + 1, item: itemCell(l), qty: qty(l.qty), unit: l.unit, rate: inr(l.rate), amount: inr(l.amount), value: l.amount })),
    });
    if (table.wide) return [{ blocks: table }];
    const before = [
      B.boxRow([{ title: "SUBCONTRACTOR", name: d.vendor.name, rows: partyRows(d.vendor), region: "vendor" }, { title: "ORDER DETAILS", rows: d.details, region: "number" }], { gap: B.st.grid ? 0 : undefined }),
      B.boxRow([{ title: "ORDER BY", name: d.billTo.name, rows: partyRows(d.billTo), region: "billto" }, { title: "PLACE OF WORK", name: d.shipTo.name, rows: partyRows(d.shipTo), region: "shipto" }]),
      ...(d.scope ? [B.heading("Scope of work", { region: "scope" }), ...B.para(d.scope, B.BW, { after: B.st.gap, region: "scope" })] : []),
      ...table,
      B.totalsBlock({ rows: t.rows, words: amountInWords(t.total), left: d.totalsNotes ?? [] }),
      B.boxRow([{ title: "PAYMENT TERMS", rows: d.paymentTerms, region: "payment" }, { title: "TIME, RETENTION AND TAXES", rows: d.deliveryTerms, region: "delivery" }]),
      ...(d.free?.length ? [B.heading("Material given free by us", { region: "free" }), ...B.table({ region: "free", columns: [{ k: "n", label: "No.", type: "num" }, { k: "m", label: "Material", min: 60 }, { k: "q", label: "Quantity", type: "qty" }, { k: "a", label: "Wastage allowed", type: "num" }, { k: "b", label: "Excess recovered at", min: 34 }], rows: d.free.map((s, i) => ({ n: i + 1, m: s.name, q: s.qty == null ? s.unit : qty(s.qty) + " " + s.unit, a: s.allow, b: s.basis })) })] : []),
    ];
    return termsSections(B, d, before, B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote }));
  };
  return o;
}
export function taxInvoice(d) {
  const inter = d.interState;
  const g = gstOf(d.lines, inter);
  const t = taxRows(g, inter, d.rounding);
  return {
    ...d,
    title: d.title ?? "TAX INVOICE",
    party: "Client: " + d.client.name,
    sections: (B) => {
      const table = B.table({
        region: "items",
        carry: "amount",
        keepWithNext: true,
        columns: [
          { k: "no", label: "No.", type: "num" },
          { k: "item", label: "Description of goods or services", min: 50 },
          { k: "hsn", label: "HSN/SAC", nowrap: true },
          { k: "qty", label: "Quantity", type: "qty" },
          { k: "unit", label: "Unit", nowrap: true },
          { k: "rate", label: "Rate ₹", type: "money" },
          { k: "disc", label: "Discount ₹", type: "money" },
          { k: "amount", label: "Taxable value ₹", type: "money" },
        ].filter((c) => c.k !== "disc" || d.lines.some((l) => l.disc)),
        rows: d.lines.map((l, i) => ({ no: i + 1, item: itemCell(l), hsn: l.hsn, qty: qty(l.qty), unit: l.unit, rate: inr(l.rate), disc: inr(l.disc), amount: inr(l.amount), value: l.amount })),
      });
      if (table.wide) return [{ blocks: table }];
      const irn = {
        h: 27 + B.st.gap,
        draw(x, y) {
          B.P.rect(x, y, B.BW, 27);
          B.P.qr("irn", x + 2, y + 2, 23);
          const w = B.BW - 30;
          let yy = y + 1.6;
          for (const [k, v] of d.irn) {
            B.P.text(B.lines(k, { pt: 7.25 }, 34), x + 28, yy, 34);
            yy += Math.max(4.2, B.P.text(B.lines(v, { pt: 8, bold: true }, w - 36), x + 63, yy, w - 36) + 0.8);
          }
          B.P.region("irn", x, y, B.BW, 27);
        },
      };
      return [
        {
          blocks: [
            ...(d.irn ? [irn] : []),
            B.boxRow([{ title: d.labels?.to ?? "BILL TO (RECIPIENT)", name: d.client.name, rows: partyRows(d.client), region: "billto" }, { title: d.labels?.details ?? "INVOICE DETAILS", rows: d.details, region: "number" }], { gap: B.st.grid ? 0 : undefined }),
            B.boxRow([{ title: d.labels?.ship ?? "PLACE OF SUPPLY AND DELIVERY", name: d.shipTo.name, rows: partyRows(d.shipTo), region: "shipto" }, { title: d.labels?.contract ?? "CONTRACT AND BILL", rows: d.contract, region: "contract" }]),
            ...table,
            B.totalsBlock({ rows: t.rows, words: amountInWords(t.total), left: [["Total tax", amountInWords(g.cgst + g.sgst + g.igst)]] }),
            ...(d.showTaxTable || g.rows.length > 1 ? B.table(taxTable(g, inter)) : []),
            ...(d.photos ?? []).flatMap((p, i) => (i % 4 ? [] : B.table({ region: "photos", columns: d.photos.slice(i, i + 4).map((x) => ({ k: x.name, label: x.label, min: 30 })), rows: [Object.fromEntries(d.photos.slice(i, i + 4).map((x) => [x.name, { image: x.name, h: 32 }]))] }))),
            B.boxRow([{ title: d.labels?.bank ?? "BANK DETAILS FOR PAYMENT", rows: d.bank, region: "bank" }, { title: d.labels?.terms ?? "PAYMENT TERMS AND DECLARATION", text: d.declaration, region: "payment" }]),
            B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote }),
          ],
        },
      ];
    },
  };
}
export function raBill(d) {
  const rows = d.lines.map((l) => ({ ...l, prevAmt: l.previousValue ?? Math.round((l.prev * l.rate) / 1000), thisAmt: l.billValue ?? Math.round((l.now * l.rate) / 1000) }));
  const gross = sum(rows, "thisAmt");
  const net = gross + sum(d.adds, "amount") - sum(d.cuts, "amount");
  return {
    ...d,
    title: d.title ?? "RUNNING ACCOUNT BILL: ABSTRACT",
    party: "Client: " + d.client.name,
    sections: (B) => {
      const body = [];
      let part = null;
      rows.forEach((l, i) => {
        if (l.part !== part) {
          part = l.part;
          body.push({ item: part, bold: true, fill: true, value: 0, keepNext: true });
        }
        body.push({ no: l.no, item: [{ t: l.name }, ...(l.refs ? [{ t: l.refs, soft: true, pt: 7.25 }] : [])], unit: l.unit, cq: qty(l.contract), rate: inr(l.rate), pq: qty(l.prev), nq: qty(l.now), uq: qty(l.prev + l.now), pa: inr(l.prevAmt), na: inr(l.thisAmt), ua: inr(l.prevAmt + l.thisAmt), value: l.thisAmt });
      });
      const table = B.table({
        region: "items",
        carry: "na",
        keepWithNext: true,
        columns: [
          { k: "no", label: "Item", nowrap: true },
          { k: "item", label: "Description of item", min: 52 },
          { k: "unit", label: "Unit", nowrap: true },
          { k: "cq", label: "Contract qty", type: "qty" },
          { k: "rate", label: "Rate ₹", type: "money" },
          { k: "pq", label: "Previous qty", type: "qty" },
          { k: "nq", label: "This bill qty", type: "qty" },
          { k: "uq", label: "Up to date qty", type: "qty" },
          { k: "pa", label: "Previous amount ₹", type: "money" },
          { k: "na", label: "This bill amount ₹", type: "money" },
          { k: "ua", label: "Up to date amount ₹", type: "money" },
        ],
        rows: body,
        totals: [{ item: "Gross value of work", pa: inr(sum(rows, "prevAmt")), na: inr(gross), ua: inr(sum(rows, "prevAmt") + gross) }],
      });
      if (table.wide) return [{ blocks: table }];
      return [
        {
          blocks: [
            B.boxRow([{ title: d.clientLabel || "CLIENT", name: d.client.name, rows: partyRows(d.client), region: "billto" }, { title: "BILL DETAILS", rows: d.details, region: "number" }, { title: "CONTRACT", rows: d.contract, region: "contract" }]),
            ...table,
            B.totalsBlock({
              rightW: 110,
              words: amountInWords(net),
              left: d.totalsNotes ?? [],
              rows: [["Gross value of this bill", inr(gross)], ...d.adds.map((a) => ["Add: " + a.name, inr(a.amount)]), ...d.cuts.map((a) => ["Less: " + a.name, inr(a.amount)]), ["Net payable ₹", inr(net), true]],
            }),
            ...drawingRefsBlocks(B, d.drawings),
            B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote }),
          ],
        },
      ];
    },
  };
}
// Who made the paper, who checked it and who approved it, one line each.
export const approvalLines = (B, d) =>
  d.approvals?.length
    ? [
        B.heading("Approvals", { region: "narration" }),
        ...d.approvals.flatMap(([label, text], i) =>
          B.para(text, B.BW, {
            indent: 26,
            label,
            region: "narration",
            after: i === d.approvals.length - 1 ? B.st.gap : 0.4,
          }),
        ),
      ]
    : [];
export function goodsReceipt(d) {
  return {
    ...d,
    title: d.title ?? "GOODS RECEIPT NOTE",
    party: "Vendor: " + d.vendor.name,
    sections: (B) => {
      const table = B.table({
        region: "items",
        columns: [
          { k: "no", label: "No.", type: "num" },
          { k: "item", label: "Material", min: 44 },
          { k: "unit", label: "Unit", nowrap: true },
          { k: "o", label: "On order", type: "qty" },
          { k: "d", label: "Delivered", type: "qty" },
          { k: "a", label: "Accepted", type: "qty" },
          { k: "s", label: "Short", type: "qty" },
          { k: "r", label: "Rejected", type: "qty" },
          { k: "n", label: "Remarks", min: 24, weight: 0.6 },
        ],
        rows: d.lines.map((l, i) => ({ no: i + 1, item: itemCell(l), unit: l.unit, o: qty(l.open), d: qty(l.delivered), a: qty(l.accepted), s: qty(l.short), r: qty(l.rejected), n: l.note })),
      });
      if (table.wide) return [{ blocks: table }];
      return [
        {
          blocks: [
            B.boxRow([{ title: "RECEIVED FROM", name: d.vendor.name, rows: partyRows(d.vendor), region: "vendor" }, { title: "RECEIPT DETAILS", rows: d.details, region: "number" }], { gap: B.st.grid ? 0 : undefined }),
            B.boxRow([{ title: "RECEIVED AT", name: d.shipTo.name, rows: d.shipTo.rows, region: "shipto" }, { title: "VEHICLE AND PAPERS", rows: d.vehicle, region: "vehicle" }]),
            ...table,
            B.boxRow([{ title: "QUALITY CHECK", rows: d.quality, region: "quality" }, { title: "PHOTOS KEPT IN THE ERP", rows: d.photos, region: "photos" }]),
            ...(d.pictures?.length ? B.table({ region: "photos", columns: d.pictures.map((p, i) => ({ k: "p" + i, label: p.label, min: 30 })), rows: [Object.fromEntries(d.pictures.map((p, i) => ["p" + i, { image: p.name, h: 34 }]))] }) : []),
            ...approvalLines(B, d),
            B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote }),
          ],
        },
      ];
    },
  };
}
export function deliveryChallan(d) {
  const total = sum(d.lines, "amount");
  return {
    ...d,
    title: d.title ?? "DELIVERY CHALLAN",
    party: "Consignee: " + d.to.name,
    sections: (B) => {
      const table = B.table({
        region: "items",
        carry: "amount",
        keepWithNext: true,
        columns: [
          { k: "no", label: "No.", type: "num" },
          { k: "item", label: "Description of goods", min: 50 },
          { k: "hsn", label: "HSN", nowrap: true },
          { k: "qty", label: "Quantity", type: "qty" },
          { k: "unit", label: "Unit", nowrap: true },
          { k: "rate", label: "Rate ₹", type: "money" },
          { k: "amount", label: "Value ₹", type: "money" },
        ],
        rows: d.lines.map((l, i) => ({ no: i + 1, item: itemCell(l), hsn: l.hsn, qty: qty(l.qty), unit: l.unit, rate: inr(l.rate), amount: inr(l.amount), value: l.amount })),
      });
      if (table.wide) return [{ blocks: table }];
      return [
        {
          blocks: [
            B.boxRow([{ title: "CONSIGNOR (FROM)", name: d.from.name, rows: partyRows(d.from), region: "billto" }, { title: "CONSIGNEE (TO)", name: d.to.name, rows: partyRows(d.to), region: "shipto" }], { gap: B.st.grid ? 0 : undefined }),
            B.boxRow([{ title: "CHALLAN DETAILS", rows: d.details, region: "number" }, { title: "TRANSPORT", rows: d.transport, region: "vehicle" }]),
            ...table,
            B.totalsBlock({ rows: [["Total value ₹", inr(total), true]], words: amountInWords(total), left: d.totalsNotes ?? [] }),
            ...approvalLines(B, d),
            B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote }),
          ],
        },
      ];
    },
  };
}
export function paymentVoucher(d) {
  const gross = sum(d.lines, "gross");
  const cut = sum(d.lines, "tds") + sum(d.lines, "other");
  const net = gross - cut;
  return {
    ...d,
    title: d.title ?? "PAYMENT VOUCHER",
    party: "Paid to: " + d.payee.name,
    sections: (B) => {
      const table = B.table({
        region: "items",
        carry: "net",
        keepWithNext: true,
        columns: [
          { k: "no", label: "No.", type: "num" },
          { k: "item", label: "Bill or reference", min: 44 },
          { k: "date", label: "Bill date", nowrap: true },
          { k: "gross", label: "Bill amount ₹", type: "money" },
          { k: "tds", label: "TDS ₹", type: "money" },
          { k: "other", label: "Other deductions ₹", type: "money" },
          { k: "net", label: "Paid now ₹", type: "money" },
        ],
        rows: d.lines.map((l, i) => ({ no: i + 1, item: itemCell(l), date: l.date, gross: inr(l.gross), tds: inr(l.tds), other: inr(l.other), net: inr(l.gross - l.tds - l.other), value: l.gross - l.tds - l.other })),
      });
      if (table.wide) return [{ blocks: table }];
      return [
        {
          blocks: [
            B.boxRow([{ title: "PAID TO", name: d.payee.name, rows: partyRows(d.payee), region: "vendor" }, { title: "VOUCHER DETAILS", rows: d.details, region: "number" }], { gap: B.st.grid ? 0 : undefined }),
            B.boxRow([{ title: "PAID BY (BANK)", rows: d.bank, region: "bank" }, { title: "CHARGED TO", rows: d.heads, region: "contract" }]),
            ...table,
            B.totalsBlock({ rows: [["Bill amount", inr(gross)], ["Less: deductions", inr(cut)], ["Net paid ₹", inr(net), true]], words: amountInWords(net) }),
            ...(d.narration ? [B.heading("Narration", { region: "narration" }), ...B.para(d.narration, B.BW, { after: B.st.gap, region: "narration" })] : []),
            B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote }),
          ],
        },
      ];
    },
  };
}
// Debit note to a vendor or subcontractor, and credit or debit note to a client.
export function note(d) {
  return { ...taxInvoice(d), title: d.title, party: (d.partyWord ?? "To") + ": " + d.client.name };
}
export function letter(d) {
  return {
    ...d,
    title: d.title ?? "LETTER",
    party: "To: " + d.to.name,
    sections: (B) => [
      {
        blocks: [
          B.boxRow([{ title: "TO", name: d.to.name, rows: partyRows(d.to), region: "billto" }, { title: "REFERENCE", rows: d.details, region: "number" }]),
          B.heading("Subject: " + d.subject, { region: "scope" }),
          B.space(1),
          ...d.paras.flatMap((p) => B.para(p, B.BW, { after: 2.6, pt: B.st.body + 1 })),
          B.signatures({ people: d.people, perRow: d.signPerRow, note: d.signNote }),
        ],
      },
    ],
  };
}

// Every list and register: takes the report shape of reportDocument.js, so toPdf() can use it unchanged.
const REPORT_TYPES = { money: "money", number: "qty", days: "qty" };
export function report(r, display) {
  return {
    company: r.company,
    title: r.title,
    number: r.number ?? r.key,
    format: r.format ?? { no: r.key, rev: "0" },
    // The mark lies across the page. These words can also be searched and copied.
    copyMark: r.approved ? undefined : "NOT APPROVED",
    party: r.approved ? undefined : "NOT APPROVED",
    orientation: r.orientation,
    style: r.style,
    marks: r.approved ? r.marks : [{ s: "NOT APPROVED", pt: 44 }, ...(r.marks ?? [])],
    paper: r.paper,
    line: r.line,
    mayGrow: true,
    footer: r.footer,
    sections: (B) => {
      const cell = (row, c) => (r.photos && row[c.key] in r.photos ? { image: row[c.key], h: 22 } : display(row[c.key], c.type));
      const pick = (row) => Object.fromEntries(r.columns.map((c) => [c.key, cell(row, c)]));
      const table = B.table({
        region: "items",
        keepWithNext: true,
        columns: r.columns.map((c) => ({ k: c.key, label: c.label, type: REPORT_TYPES[c.type], nowrap: c.type === "date", weight: c.width ?? 1, min: 18 })),
        rows: r.rows.length ? r.rows.map(pick) : [{ [r.columns[0].key]: "No rows for this period" }],
        totals: Object.values(r.totals ?? {}).some((v) => v != null && v !== "") ? [pick(r.totals)] : [],
      });
      if (table.wide) return [{ blocks: table }];
      // The figures with GST and the approvals follow on pages of their own.
      const more = (r.more ?? []).map((m) => ({
        newPage: true,
        title: B.heading(m.title, { pt: 11 }),
        blocks: B.table({
          region: "more",
          columns: m.columns.map((c) => ({ k: c.key, label: c.label, type: REPORT_TYPES[c.type], nowrap: c.type === "date", weight: c.width ?? 1, min: 18 })),
          rows: m.rows.map((row) => Object.fromEntries(m.columns.map((c) => [c.key, display(row[c.key], c.type)]))),
        }),
      }));
      return [
        {
          blocks: [
            B.boxRow([{ title: "REPORT DETAILS", rows: [["Period", r.period], ["Project", r.project], ["Filters", r.filters]], region: "number" }]),
            ...table,
            ...drawingRefsBlocks(B, r.drawings),
            ...(r.notes ? B.para(r.notes, B.BW, { after: B.st.gap }) : []),
            // An empty box is left to sign by hand.
            B.signatures({ people: r.signOff.map((s) => ({ ...s, state: s.name ? "signed" : "none" })) }),
          ],
        },
        ...more,
      ];
    },
  };
}
