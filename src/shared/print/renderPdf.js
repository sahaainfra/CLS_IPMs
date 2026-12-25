// @ts-nocheck
// Draws the pages of layout.js with pdf-lib and fontkit. No decision about position is made here.
import { PT, MIN_PT } from "./layout.js";
const RUNS = /[\u0C00-\u0C7F\u200c\u200d]+|[\u0900-\u097F₹]+|[^\u0C00-\u0C7F\u0900-\u097F₹\u200c\u200d]+/gu;
const kindOf = (run) => (/^[\u0C00-\u0C7F\u200c\u200d]/u.test(run) ? "te" : /^[\u0900-\u097F₹]/u.test(run) ? "hi" : "la");
function withRuntime(fn) {
  // @pdf-lib/fontkit 1.1 needs this for Indic text; see toPdf.js. Newer fontkit ignores it.
  const had = globalThis.regeneratorRuntime;
  if (!had)
    globalThis.regeneratorRuntime = {
      mark: (f) => f,
      *wrap(step) {
        const ctx = { next: 0, done: false, stop() { this.done = true; } };
        while (!ctx.done) {
          const value = step(ctx);
          if (!ctx.done) yield value;
        }
      },
    };
  try {
    return fn();
  } finally {
    if (!had) delete globalThis.regeneratorRuntime;
  }
}
// fonts: { la, laBold, te, hi } as bytes. Latin has a real bold; Telugu and Hindi get a thin outline.
export function createFaces(fontkit, fonts) {
  const faces = { la: fontkit.create(fonts.la), laBold: fontkit.create(fonts.laBold), te: fontkit.create(fonts.te), hi: fontkit.create(fonts.hi) };
  // Fontkit 1.1 stops at a letter that has no place for a mark, as in "ప్రతి".
  // The mark then stays where the font puts it, as other text engines do.
  for (const face of Object.values(faces)) {
    const gpos = face._layoutEngine?.engine?.GPOSProcessor,
      own = gpos?.applyAnchor;
    if (own)
      gpos.applyAnchor = function (mark, base, i) {
        if (base && mark.markAnchor) own.call(this, mark, base, i);
      };
  }
  const missing = new Set();
  const make = (s, bold) =>
    withRuntime(() =>
      (s.match(RUNS) || []).map((run) => {
        const kind = kindOf(run);
        const key = kind === "la" && bold ? "laBold" : kind;
        const face = faces[key];
        for (const ch of run)
          if (!/[\u200c\u200d]/.test(ch) && !face.hasGlyphForCodePoint(ch.codePointAt(0))) bad.push(ch);
        if (kind === "la") {
          let w = 0;
          for (const g of face.layout(run).glyphs) w += g.advanceWidth;
          return { run, key, w: w / face.unitsPerEm };
        }
        const shaped = face.layout(run);
        return { run, key, shaped, em: face.unitsPerEm, w: shaped.advanceWidth / face.unitsPerEm };
      }),
    );
  // The same words come back many times on a paper.
  const known = new Map();
  let bad = [];
  function shape(s, bold) {
    const key = (bold ? "b" : "r") + s;
    if (!known.has(key)) {
      bad = [];
      known.set(key, { runs: make(s, bold), bad });
    }
    const found = known.get(key);
    for (const ch of found.bad) missing.add(ch);
    return found.runs;
  }
  const measure = (s, pt, bold) => shape(s, bold).reduce((n, r) => n + r.w, 0) * pt;
  return { shape, measure, missing };
}
export async function renderPdf({ lib, fontkit, fonts, faces, images = {}, qrs = {}, title, subject = undefined }, pages) {
  const pdf = await lib.PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title);
  if (subject) pdf.setSubject(subject);
  const embedded = {};
  for (const k of ["la", "laBold", "te", "hi"])
    embedded[k] = null;
  const used = new Set();
  for (const p of pages)
    for (const o of [...p.ops, ...(p.marks ?? []).map((m) => ({ t: "text", s: m.s, bold: true }))])
      if (o.t === "text") for (const r of faces.shape(o.s, o.bold)) used.add(r.key);
  for (const k of used) embedded[k] = await pdf.embedFont(fonts[k], { subset: k.startsWith("la") });
  const pics = {};
  for (const [k, bytes] of Object.entries(images)) pics[k] = bytes[0] === 137 ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  const mm = 72 / 25.4;
  const col = (hex) => lib.rgb(...hex.slice(1).match(/../g).map((v) => parseInt(v, 16) / 255));
  for (const p of pages) {
    const page = pdf.addPage([p.w * mm, p.h * mm]);
    const X = (x) => x * mm;
    const Y = (y) => (p.h - y) * mm;
    const keys = {};
    const text = (o) => {
      if (o.pt < MIN_PT) throw Error("Text under " + MIN_PT + " pt: " + o.s);
      let x = X(o.x);
      const color = col(o.color);
      const indic = INDIC.test(o.s);
      if (indic)
        page.pushOperators(
          lib.PDFOperator.of(lib.PDFOperatorNames.BeginMarkedContentSequence, [lib.PDFName.of("Span"), pdf.context.obj({ ActualText: lib.PDFHexString.fromText(o.s) })]),
        );
      for (const r of faces.shape(o.s, o.bold)) {
        const font = embedded[r.key];
        if (!r.shaped) page.drawText(r.run, { x, y: Y(o.y), size: o.pt, font, color });
        else {
          keys[r.key] ??= page.node.newFontDictionary(font.name, font.ref);
          const scale = o.pt / r.em;
          let left = x;
          const ops = [lib.pushGraphicsState(), lib.beginText(), lib.setFillingColor(color), lib.setFontAndSize(keys[r.key], o.pt)];
          if (o.bold)
            ops.push(lib.setStrokingColor(color), lib.setLineWidth(o.pt * 0.035), lib.setTextRenderingMode(lib.TextRenderingMode.FillAndOutline));
          r.shaped.glyphs.forEach((g, i) => {
            const pos = r.shaped.positions[i];
            ops.push(lib.setTextMatrix(1, 0, 0, 1, left + scale * pos.xOffset, Y(o.y) + scale * pos.yOffset), lib.showText(lib.PDFHexString.of(g.id.toString(16).padStart(4, "0"))));
            left += pos.xAdvance * scale;
          });
          page.pushOperators(...ops, lib.endText(), lib.popGraphicsState());
        }
        x += r.w * o.pt;
      }
      if (indic) page.pushOperators(lib.endMarkedContent());
    };
    const line = (x1, y1, x2, y2, c, lw) => page.drawLine({ start: { x: X(x1), y: Y(y1) }, end: { x: X(x2), y: Y(y2) }, thickness: lw * mm, color: col(c) });
    const order = { rect: 0, line: 1, image: 2, qr: 2, text: 3, chip: 4 };
    for (const o of [...p.ops].sort((a, b) => (o2(a) - o2(b)))) {
      if (o.t === "rect") {
        if (o.fill) page.drawRectangle({ x: X(o.x), y: Y(o.y + o.h), width: o.w * mm, height: o.h * mm, color: col(o.fill) });
        if (o.line) page.drawRectangle({ x: X(o.x), y: Y(o.y + o.h), width: o.w * mm, height: o.h * mm, borderColor: col(o.line), borderWidth: o.lw * mm });
      } else if (o.t === "line") line(o.x1, o.y1, o.x2, o.y2, o.color, o.lw);
      else if (o.t === "image" && pics[o.name]) {
        const s = pics[o.name].scaleToFit(o.w * mm, o.h * mm);
        page.drawImage(pics[o.name], { x: X(o.x), y: Y(o.y + o.h), ...s });
      } else if (o.t === "qr") {
        const m = qrs[o.name];
        const u = o.size / m.length;
        m.forEach((row, r) => [...row].forEach((v, c2) => { if (v === "1") page.drawRectangle({ x: X(o.x + c2 * u), y: Y(o.y + (r + 1) * u), width: u * mm + 0.03, height: u * mm + 0.03, color: col("#000000") }); }));
      } else if (o.t === "text") text(o);
      else if (o.t === "chip") {
        // Only for the picture that shows where each part goes.
        page.drawRectangle({ x: X(o.x), y: Y(o.y + o.h), width: o.w * mm, height: o.h * mm, color: col("#C2410C") });
        const w = faces.measure(o.s, 10, true);
        page.drawText(o.s, { x: X(o.x + o.w / 2) - w / 2, y: Y(o.y + o.h - 1.3), size: 10, font: embedded.laBold, color: col("#FFFFFF") });
      }
    }
    function o2(o) { return o.t === "rect" && o.fill ? -1 : order[o.t]; }
    // Marks across the page (SAMPLE, DRAFT, SUPERSEDED) are drawn last and pale so the text stays readable.
    for (const m of p.marks ?? []) {
      const size = m.pt ?? 70;
      const w = faces.measure(m.s, size, true);
      const a = m.angle ?? 45;
      const rad = (a * Math.PI) / 180;
      const cx = (p.w * mm) / 2 + (m.dx ?? 0) * mm;
      const cy = (p.h * mm) / 2 + (m.dy ?? 0) * mm;
      page.drawText(m.s, { x: cx - (w / 2) * Math.cos(rad) + (size * 0.35) * Math.sin(rad), y: cy - (w / 2) * Math.sin(rad) - (size * 0.35) * Math.cos(rad), size, font: embedded.laBold, color: col(m.color ?? "#5B6B7E"), opacity: m.opacity ?? 0.13, rotate: lib.degrees(a) });
    }
  }
  return pdf.save();
}
const INDIC = /[\u0900-\u0D7F]/;
