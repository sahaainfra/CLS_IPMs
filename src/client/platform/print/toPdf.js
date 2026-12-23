import { resolveStandard } from "./printStandard.js";
import { display } from "./reportDocument.js";
export function layout(doc) {
  const style = resolveStandard(doc.printSettings);
  const size =
    style.paper === "A3" || doc.paper === "A3" ? [297, 420] : [210, 297];
  const [w, h] = doc.orientation === "portrait" ? size : size.reverse();
  const capacity = doc.photos
    ? Math.max(1, Math.floor((h - 2 * style.margin - 108) / 24))
    : Math.floor((h - 2 * style.margin - 46) / 8);
  const pages = [];
  for (let i = 0; i < doc.rows.length; i += capacity)
    pages.push(doc.rows.slice(i, i + capacity));
  if (!pages.length) pages.push([]);
  // Keep the total and signature block with the final rows of payroll registers.
  if (!doc.photos && pages.at(-1).length > capacity - 8) {
    const carry = doc.chain === "payroll" ? Math.max(0, capacity - 8) : 0;
    pages.push(carry ? pages.at(-1).splice(-carry) : []);
  }
  return pages.map((rows, i) => ({
    rows,
    w,
    h,
    last: i === pages.length - 1,
    footer: "Page " + (i + 1) + " of " + pages.length,
  }));
}
const mm = 72 / 25.4;
function draw(doc, { rows, w, h, last, footer }, pdf, fonts, lib, faces) {
  const faceKeys = new Map();
  const style = resolveStandard(doc.printSettings);
  const page = pdf.addPage([w * mm, h * mm]);
  const xAt = (x) => (x + style.margin) * mm;
  const yAt = (y) => (h - style.margin - y) * mm;
  const color = (hex) =>
    lib.rgb(
      ...hex
        .slice(1)
        .match(/../g)
        .map((part) => parseInt(part, 16) / 255),
    );
  function rect(x, y, width, height, fill) {
    page.drawRectangle({
      x: xAt(x),
      y: yAt(y + height),
      width: width * mm,
      height: height * mm,
      ...(fill
        ? { color: color(fill) }
        : { borderColor: color(style.line), borderWidth: 0.3 * mm }),
    });
  }
  const width = w - style.margin * 2,
    height = h - style.margin * 2;
  function text(
    value,
    x,
    y,
    max = width,
    size = 3.35,
    bold = false,
    right = false,
  ) {
    const runs =
      String(value ?? "")
        .replace(/[\r\n\t]/g, " ")
        .match(
          /[\u0C00-\u0C7F]+|[\u0900-\u097F₹]+|[^\u0C00-\u0C7F\u0900-\u097F₹]+/gu,
        ) || [];
    const pieces = runs.map((run) => {
      const font =
        fonts[
          /^[\u0C00-\u0C7F]/u.test(run)
            ? 1
            : /^[\u0900-\u097F₹]/u.test(run)
              ? 2
              : 0
        ];
      // Indic ligatures need the shaped advance and mark offsets. PDF viewers
      // otherwise substitute the default width for glyphs outside the cmap.
      const face = faces[fonts.indexOf(font)];
      const shaped = face?.layout(run);
      return {
        run,
        font,
        shaped,
        em: face?.unitsPerEm,
        width: shaped
          ? shaped.advanceWidth / face.unitsPerEm
          : font.widthOfTextAtSize(run, 1),
      };
    });
    const length = pieces.reduce((sum, p) => sum + p.width, 0);
    const actual = Math.min(size, max / (length || 1));
    if (right) x -= actual * length;
    if (bold)
      page.pushOperators(
        lib.pushGraphicsState(),
        lib.setStrokingRgbColor(
          ...style.ink
            .slice(1)
            .match(/../g)
            .map((v) => parseInt(v, 16) / 255),
        ),
        lib.setLineWidth(actual * 0.035),
        lib.setTextRenderingMode(lib.TextRenderingMode.FillAndOutline),
      );
    // ActualText preserves the original Unicode sequence for shaped glyphs.
    const indic = pieces.some((piece) => piece.font !== fonts[0]);
    if (indic)
      page.pushOperators(
        lib.PDFOperator.of(lib.PDFOperatorNames.BeginMarkedContentSequence, [
          lib.PDFName.of("Span"),
          pdf.context.obj({
            ActualText: lib.PDFHexString.fromText(runs.join("")),
          }),
        ]),
      );
    for (const p of pieces) {
      if (p.shaped) {
        if (!faceKeys.has(p.font))
          faceKeys.set(
            p.font,
            page.node.newFontDictionary(p.font.name, p.font.ref),
          );
        const scale = (actual * mm) / p.em;
        let left = xAt(x);
        const ops = [
          lib.pushGraphicsState(),
          lib.beginText(),
          lib.setFillingColor(color(style.ink)),
          lib.setFontAndSize(faceKeys.get(p.font), actual * mm),
        ];
        for (const [i, glyph] of p.shaped.glyphs.entries()) {
          const pos = p.shaped.positions[i];
          ops.push(
            lib.setTextMatrix(
              1,
              0,
              0,
              1,
              left + scale * pos.xOffset,
              yAt(y) + scale * pos.yOffset,
            ),
            lib.showText(
              lib.PDFHexString.of(glyph.id.toString(16).padStart(4, "0")),
            ),
          );
          left += pos.xAdvance * scale;
        }
        page.pushOperators(...ops, lib.endText(), lib.popGraphicsState());
      } else
        page.drawText(p.run, {
          font: p.font,
          x: xAt(x),
          y: yAt(y),
          size: actual * mm,
          color: color(style.ink),
        });
      x += p.width * actual;
    }
    if (indic) page.pushOperators(lib.endMarkedContent());
    if (bold) page.pushOperators(lib.popGraphicsState());
  }
  function line(y, x = 0, length = width) {
    rect(x, y, length, 0.4, style.line);
  }
  const c = doc.company;
  const logo = doc.logoImage || c.logo ? 14 : 0;
  if (doc.logoImage) {
    const scaled = doc.logoImage.scaleToFit(11 * mm, 11 * mm);
    page.drawImage(doc.logoImage, { x: xAt(0), y: yAt(11), ...scaled });
  } else if (logo) {
    rect(0, 0, 11, 11, style.line);
    text(c.logo, 2, 7, 7, 5, true);
  }
  text(c.name, logo, 5, width * 0.54 - logo, 5, true);
  text(c.address, logo, 11, width * 0.54 - logo);
  text(
    ["gstin", "pan", "cin"]
      .filter((k) => c[k])
      .map((k) => k.toUpperCase() + " " + c[k])
      .join(" · "),
    0,
    18,
    width * 0.56,
    3,
  );
  text(doc.title, width, 5, width * 0.42, 4.6, true, true);
  text(
    doc.period + " · " + doc.project,
    width,
    11,
    width * 0.42,
    3.4,
    false,
    true,
  );
  if (!doc.approved)
    text("NOT APPROVED", width, 18, width * 0.42, 3.6, true, true);
  line(22);
  let y = 26;
  const sum = doc.columns.reduce((n, c) => n + (c.width || 1), 0);
  function row(data, header = false, total = false) {
    if (header || total) {
      rect(0, y, width, 8, style.fill);
    }
    let x = 0;
    for (const col of doc.columns) {
      const space = (width * (col.width || 1)) / sum;
      const right = ["money", "number", "days"].includes(col.type);
      const photo = doc.images?.get(data[col.key]);
      if (photo) {
        const size = photo.scaleToFit((space - 4) * mm, 20 * mm);
        page.drawImage(photo, { x: xAt(x + 2), y: yAt(y + 22), ...size });
      } else
        text(
          header ? col.label : display(data[col.key], col.type),
          x + (right ? space - 2 : 2),
          y + 5.5,
          space - 4,
          3.45,
          header || total,
          right,
        );
      x += space;
    }
    y += doc.photos && !header && !total ? 24 : 8;
    line(y);
  }
  row({}, true);
  rows.forEach((r) => row(r));
  if (last) {
    row(doc.totals, false, true);
    text(doc.notes, 0, y + 7);
    y += 14;
    const size = width / 3;
    doc.signOff.forEach((s, i) => {
      const x = i * size;
      rect(x, y, size, 36);
      [s.role, s.name, s.designation, s.at].forEach((v, j) =>
        text(v, x + 3, y + 6 + j * 5, size - 6, 3.35, j === 0),
      );
      line(y + 32, x + 3, size - 6);
    });
  }
  line(height - 10);
  const user = doc.signOff[0];
  text(
    user.name
      ? "Generated by " + user.name + " on " + user.at
      : "Generated on " + (doc.generatedAt || ""),
    0,
    height - 5,
    width * 0.78,
    3,
  );
  text(
    [doc.filters, style.footer].filter(Boolean).join(" · "),
    0,
    height - 1,
    width * 0.78,
    3,
  );
  text(footer, width, height - 2, width * 0.2, 3, true, true);
}
// The browser loads only local font assets. Server print handlers can supply the same bytes.
export async function toPdf(doc, fontData) {
  const [lib, { default: fontkit }] = await Promise.all([
    import("pdf-lib"),
    import("@pdf-lib/fontkit"),
  ]);
  const pdf = await lib.PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(doc.title);
  if (doc.photos) {
    const images = new Map();
    for (const [key, bytes] of Object.entries(doc.photos))
      images.set(
        key,
        bytes[0] === 137
          ? await pdf.embedPng(bytes)
          : await pdf.embedJpg(bytes),
      );
    doc = { ...doc, images };
  }
  if (doc.logoBytes)
    doc = {
      ...doc,
      logoImage:
        doc.logoBytes[0] === 137
          ? await pdf.embedPng(doc.logoBytes)
          : await pdf.embedJpg(doc.logoBytes),
    };
  const bytes =
    fontData ?? (await (await import("./reportFonts.js")).reportFonts());
  const fonts = await Promise.all(
    // Subsetting composite Indic glyphs can remove vowel signs in PDF viewers.
    bytes.map((b, i) => pdf.embedFont(b, { subset: i === 0 })),
  );
  // Fontkit 1.1 emits one transpiled, synchronous iterator for Indic syllables.
  // Supply its two iterator operations only while shaping, never across an await.
  const runtime = globalThis.regeneratorRuntime;
  if (!runtime)
    globalThis.regeneratorRuntime = {
      mark: (fn) => fn,
      *wrap(step) {
        const ctx = {
          next: 0,
          done: false,
          stop() {
            this.done = true;
          },
        };
        while (!ctx.done) {
          const value = step(ctx);
          if (!ctx.done) yield value;
        }
      },
    };
  try {
    // The Latin subset uses PDF-lib's own mapping. Indic faces are embedded in full.
    const faces = bytes.map((b, i) => (i ? fontkit.create(b) : null));
    const sections=[doc];
    if(doc.gstRows?.length)sections.push({...doc,title:doc.title+" · With GST",rows:doc.gstRows,totals:{}});
    if(doc.approvals?.length)sections.push({...doc,title:doc.title+" · Approvals",totals:{},columns:["Cycle","Date","By","Role","Action","Remark"].map(key=>({key,label:key,type:"text",width:key==="Remark"?48:20})),rows:doc.approvals.map(h=>({Cycle:h.cycle,Date:h.at?.slice(0,10),By:h.by,Role:h.role,Action:h.action,Remark:h.remark||""}))});
    const pages=sections.flatMap(section=>layout(section).map(page=>({section,page})));
    pages.forEach(({section,page},i)=>draw(section,{...page,footer:"Page "+(i+1)+" of "+pages.length},pdf,fonts,lib,faces));
  } finally {
    if (!runtime) delete globalThis.regeneratorRuntime;
  }
  return new Blob([Uint8Array.from(await pdf.save())], {
    type: "application/pdf",
  });
}
