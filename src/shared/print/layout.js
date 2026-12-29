// @ts-nocheck
// One layout engine for every business document. It only decides where things go;
// renderPdf.js draws the result. Units are mm, text sizes are pt.
// Rules it never breaks: text wraps and is never made smaller to fit, numbers are
// never wrapped, no text goes under MIN_PT.
import { inr } from "./format.js";
export const PT = 25.4 / 72;
export const MIN_PT = 7;
export const INK = "#0F2540";
export const SOFT = "#44566C";
export const LINE = "#8AB6EE";
export const FILL = "#EEF4FC";
// Black and white printer: pale blue lines would come out broken, so they become grey.
const MONO = { [LINE]: "#6E6E6E", [FILL]: "#F0F0F0", [INK]: "#000000", [SOFT]: "#333333" };
export const STYLES = {
  boxes: { grid: true, table: 8.5, floor: 7.5, body: 8.5, small: 7.5, pad: 1.8, rowPad: 1.15, gap: 3 },
  light: { grid: false, table: 8.75, floor: 7.5, body: 8.75, small: 7.5, pad: 1.8, rowPad: 1.5, gap: 4 },
  compact: { grid: true, table: 7.75, floor: 7.25, body: 7.75, small: 7, pad: 1.4, rowPad: 0.6, gap: 2 },
};
// The fonts of the ERP do not hold these signs, so a known one is printed: m³ as m3, 2½ as 2 1/2.
const SWAP = { "≤": "<=", "≥": ">=", "≠": "<>", "±": "+/-", "φ": "Ø", "Φ": "Ø", "⌀": "Ø", "‑": "-", "−": "-", "⁄": "/", "\u00a0": " ", "\u202f": " ", "→": "->", "√": "sqrt ", "≈": "approx. ", "Ω": "ohm", "µ": "u", "μ": "u", "²": "2", "³": "3", "¹": "1", "½": " 1/2", "¼": " 1/4", "¾": " 3/4", "‰": " per 1000", "†": "*", "∞": "infinity" };
const SWAPPED = new RegExp("[" + Object.keys(SWAP).join("") + "]", "gu");
export const clean = (v) =>
  String(v ?? "").replace(SWAPPED, (c) => SWAP[c]).replace(/\r/g, "").replace(/\t/g, " ");
const INDIC = /[\u0900-\u0D7F]/;
const NUMERIC = new Set(["money", "qty", "num"]);
const graphemes = new Intl.Segmenter("te", { granularity: "grapheme" });

export function createLayout({ measure, settings = {} }) {
  const cache = new Map();
  const width = (s, pt, bold) => {
    const k = (bold ? "b" : "r") + s;
    if (!cache.has(k)) cache.set(k, measure(s, 1, bold));
    return cache.get(k) * pt * PT;
  };
  const lineH = (s, pt) => pt * PT * (INDIC.test(s) ? 1.72 : 1.32);
  const asc = (s, pt) => pt * PT * (INDIC.test(s) ? 1.12 : 0.98);

  function breakWord(word, pt, bold, max) {
    const out = [];
    let cur = "";
    const parts = word.match(/[^/\-_.,:;()+&]*[/\-_.,:;()+&]?/g).filter(Boolean);
    for (const part of parts) {
      if (width(cur + part, pt, bold) <= max) cur += part;
      else {
        if (cur) out.push(cur);
        cur = "";
        if (width(part, pt, bold) <= max) cur = part;
        else
          for (const { segment } of graphemes.segment(part)) {
            if (cur && width(cur + segment, pt, bold) > max) {
              out.push(cur);
              cur = "";
            }
            cur += segment;
          }
      }
    }
    if (cur) out.push(cur);
    return out;
  }
  function wrap(value, pt, bold, max) {
    const lines = [];
    for (const para of clean(value).split("\n")) {
      let cur = "";
      for (const word of para.split(/ +(?!₹)/).filter(Boolean)) {
        const next = cur ? cur + " " + word : word;
        if (width(next, pt, bold) <= max) cur = next;
        else {
          if (cur) lines.push(cur);
          if (width(word, pt, bold) <= max) cur = word;
          else {
            const pieces = breakWord(word, pt, bold, max);
            cur = pieces.pop();
            lines.push(...pieces);
          }
        }
      }
      lines.push(cur);
    }
    return lines.map((s) => ({ s, pt, bold, h: lineH(s, pt), a: asc(s, pt) }));
  }
  // A value may be a string or a list of parts { t, bold, pt, soft } under each other.
  function lines(value, base, max) {
    const parts = Array.isArray(value) ? value : [value];
    return parts.flatMap((p) => {
      const o = typeof p === "object" && p ? p : { t: p };
      if (o.image) return [{ image: o.image, h: o.h ?? 20, s: "", pt: base.pt ?? 8, a: 0 }];
      if (o.t == null || o.t === "") return [];
      const g = sources.size + 1;
      sources.set(g, clean(o.t).replace(/\s+/g, ""));
      return wrap(o.t, o.pt ?? base.pt, o.bold ?? base.bold ?? false, max).map((l) => ({
        ...l,
        g,
        color: o.soft ? SOFT : INK,
      }));
    });
  }
  // Every piece of text has a number; the check puts the printed lines together again and compares.
  const sources = new Map();
  const sumH = (ls) => ls.reduce((n, l) => n + l.h, 0);

  return function build(doc) {
    sources.clear();
    const look = STYLES[doc.style ?? settings.style ?? "boxes"];
    const st = doc.tight ? { ...look, pad: 1.4, rowPad: 0.6, gap: 1.5, table: STYLES.compact.table, floor: STYLES.compact.floor, body: STYLES.compact.body, small: STYLES.compact.small } : look;
    const landscape = doc.orientation === "landscape";
    const [short, long] = doc.paper === "A3" ? [297, 420] : [210, 297];
    const W = landscape ? long : short;
    const H = landscape ? short : long;
    // A second language stands beside the English words of the form.
    const tr = (s, gap = "  ·  ") => (doc.words?.[s] ? (doc.headingLanguage ? doc.words[s] : s + gap + doc.words[s]) : s);
    const M = settings.margin ?? 15;
    const BW = W - 2 * M;
    const FOOT = 12;
    const pages = [];
    const problems = [];
    let page;
    const P = {
      text(ls, x, y, w, { align = "left", cell, kind = "text" } = {}) {
        const y0 = y;
        const h = sumH(ls);
        const box = cell ?? [x, y0, w, h];
        for (const l of ls) {
          if (l.image) {
            page.ops.push({ t: "image", name: l.image, x, y: y + 0.5, w, h: l.h - 1 });
            y += l.h;
            continue;
          }
          const lw = width(l.s, l.pt, l.bold);
          const lx = align === "right" ? x + w - lw : align === "center" ? x + (w - lw) / 2 : x;
          if (l.s) page.ops.push({ t: "text", kind, g: l.g, s: l.s, x: lx, y: y + l.a, pt: l.pt, bold: !!l.bold, color: l.color ?? INK, w: lw, top: y, h: l.h, cell: box });
          y += l.h;
        }
        return y - y0;
      },
      rect(x, y, w, h, o = {}) {
        page.ops.push({ t: "rect", x, y, w, h, fill: o.fill, line: o.line === undefined ? LINE : o.line, lw: o.lw ?? 0.25 });
      },
      line(x1, y1, x2, y2, o = {}) {
        page.ops.push({ t: "line", x1, y1, x2, y2, color: o.color ?? LINE, lw: o.lw ?? 0.25 });
      },
      image(name, x, y, w, h) {
        page.ops.push({ t: "image", name, x, y, w, h });
      },
      qr(name, x, y, size) {
        page.ops.push({ t: "qr", name, x, y, size });
      },
      region(name, x, y, w, h) {
        page.regions.push({ name, x, y, w, h });
      },
    };

    // ---------- page frame: header on every page ----------
    const c = doc.company;
    const f = doc.format;
    const fmtW = 46;
    const nameLines = lines(c.name, { pt: 13, bold: true }, BW - fmtW - 20);
    const adrLines = lines(
      [{ t: c.address, pt: 7.5, soft: true }, { t: [c.gstin && "GSTIN " + c.gstin, c.pan && "PAN " + c.pan, c.cin && "CIN " + c.cin].filter(Boolean).join("  ·  "), pt: 7.5, soft: true }],
      {},
      BW - fmtW - 20,
    );
    const titleLines = lines(tr(doc.title), { pt: 13, bold: true }, BW - 4);
    const markLines = doc.copyMark ? lines(doc.copyMark, { pt: 7.5, bold: true }, BW - 4) : [];
    const topH = Math.max(sumH(nameLines) + sumH(adrLines), 18.4);
    const titleH = sumH(titleLines) + sumH(markLines) + 2;
    const FIRST = topH + 2 + titleH + 2.5;
    const contText = [{ t: c.name + "  ·  " + doc.title + "  ·  " + doc.number, bold: true, pt: 8.5 }, { t: doc.party ? doc.party : "", pt: 7.5, soft: true }];
    const contLines = lines(contText, {}, BW - fmtW - 4);
    const NEXT = Math.max(sumH(contLines), 13.8) + 3;
    const fmtRows = (n) => [
      ["Format no.", f.no],
      ["Revision", f.date ? f.rev + " of " + f.date : f.rev],
      ["Document", doc.number],
      ["Page", n],
    ];
    function formatBox(x, y, rows) {
      const rh = 4.6;
      P.rect(x, y, fmtW, rh * rows.length);
      rows.forEach(([k, v], i) => {
        if (i) P.line(x, y + rh * i, x + fmtW, y + rh * i);
        P.text(lines(k, { pt: 7 }, 16).map((l) => ({ ...l, color: SOFT })), x + 1.2, y + rh * i + 0.75, 16);
        // The number of the page is known only at the end.
        if (v === "PAGE") page.pageCell = [x + 17, y + rh * i + 0.75, fmtW - 18];
        else {
          let pt = 7.5;
          let ls = lines(v, { pt, bold: true }, fmtW - 18);
          if (ls.length > 1) ls = lines(v, { pt: MIN_PT, bold: false }, fmtW - 18);
          if (ls.length > 1) problems.push({ code: "FORMAT_BOX", text: v });
          P.text(ls.slice(0, 1), x + 17, y + rh * i + 0.75, fmtW - 18);
        }
      });
      P.region("format", x, y, fmtW, rh * rows.length);
    }
    function openPage() {
      page = { w: W, h: H, m: M, ops: [], regions: [], n: pages.length + 1, tables: [] };
      pages.push(page);
      let y = M;
      if (page.n === 1) {
        if (c.logoImage) P.image("logo", M, y, 16, 16);
        else P.rect(M, y, 16, 16, { fill: FILL });
        if (!c.logoImage) P.text(lines(c.logoText ?? "LOGO", { pt: 9, bold: true }, 16), M, y + 5.8, 16, { align: "center" });
        let h = P.text(nameLines, M + 19, y, BW - fmtW - 20);
        h += P.text(adrLines, M + 19, y + h, BW - fmtW - 20);
        P.region("company", M, y, BW - fmtW - 2, topH);
        formatBox(M + BW - fmtW, y, fmtRows("PAGE"));
        y += topH + 2;
        P.rect(M, y, BW, titleH, { fill: FILL });
        let th = 1 + P.text(titleLines, M + 2, y + 1, BW - 4, { align: "center" });
        th += P.text(markLines, M + 2, y + th, BW - 4, { align: "center" });
        P.region("title", M, y, BW, titleH);
        y += titleH + 2.5;
      } else {
        P.text(contLines, M, y, BW - fmtW - 4);
        formatBox(M + BW - fmtW, y, [["Format no.", f.no], ["Revision", f.date ? f.rev + " of " + f.date : f.rev], ["Page", "PAGE"]]);
        y += NEXT - 2;
        P.line(M, y, M + BW, y, { lw: 0.5 });
        y += 2;
      }
      page.top = y;
      page.bottom = H - M - FOOT;
      return y;
    }

    // ---------- blocks ----------
    const B = { P, st, BW, M, width, wrap, lines, sumH, landscape };
    function kvRows(rows, w, labelW, pt = st.body) {
      return rows
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => {
          const a = lines(tr(k), { pt: st.small }, labelW).map((l) => ({ ...l, color: SOFT }));
          const b = lines(v, { pt }, w - labelW - 1.5);
          return { a, b, h: Math.max(sumH(a), sumH(b)) + 0.5 };
        });
    }
    const labelWidth = (rows, max) =>
      Math.min(max, Math.max(...rows.map(([k]) => width(clean(tr(k)), st.small, false)), 0) + 0.5);
    function box({ title, name, rows = [], text, region }, w) {
      const inner = w - 2 * st.pad;
      const head = title ? lines(tr(title), { pt: st.small, bold: true }, inner) : [];
      const nm = name ? lines(name, { pt: st.body + 1, bold: true }, inner) : [];
      const tx = text ? lines(text, { pt: st.body }, inner) : [];
      const kv = kvRows(rows, inner, labelWidth(rows, inner * 0.42));
      const lw = labelWidth(rows, inner * 0.42);
      const headH = head.length ? sumH(head) + 1.2 : 0;
      const h = headH + st.pad * 0.7 + sumH(nm) + sumH(tx) + kv.reduce((n, r) => n + r.h, 0) + st.pad * 0.7;
      return {
        h,
        draw(x, y, H2) {
          if (st.grid) P.rect(x, y, w, H2);
          else P.line(x, y, x + w, y, { lw: 0.4 });
          if (head.length) {
            if (st.grid) P.rect(x, y, w, headH, { fill: FILL });
            P.text(head, x + st.pad, y + 0.6, inner);
          }
          let yy = y + headH + st.pad * 0.7;
          yy += P.text(nm, x + st.pad, yy, inner);
          yy += P.text(tx, x + st.pad, yy, inner);
          for (const r of kv) {
            P.text(r.a, x + st.pad, yy + 0.25, lw);
            P.text(r.b, x + st.pad + lw + 1.5, yy, inner - lw - 1.5);
            yy += r.h;
          }
          if (region) P.region(region, x, y, w, H2);
        },
      };
    }
    // A row of boxes with one common height. A box that is too tall for a page is a fault of the data.
    function boxRow(list, opt = {}) {
      const gap = st.grid ? 0 : 5;
      const total = list.reduce((n, b) => n + (b.weight ?? 1), 0);
      const full = opt.width ?? BW;
      const usable = full - gap * (list.length - 1);
      const made = list.map((b) => ({ w: (usable * (b.weight ?? 1)) / total, ...box(b, (usable * (b.weight ?? 1)) / total) }));
      const h = Math.max(...made.map((m) => m.h), opt.minH ?? 0);
      return {
        h: h + (opt.gap ?? st.gap),
        keepPrev: opt.keepPrev,
        keepNext: opt.keepNext,
        draw(x, y) {
          let xx = x;
          for (const m of made) {
            m.draw(xx, y, h);
            xx += m.w + gap;
          }
        },
      };
    }
    function heading(text, opt = {}) {
      const ls = lines(tr(text), { pt: opt.pt ?? st.body + 1, bold: true }, (opt.width ?? BW) - 1);
      return { h: sumH(ls) + 1.2, keepNext: true, draw: (x, y) => { P.text(ls, x, y, (opt.width ?? BW) - 1, { kind: "heading" }); if (opt.region) P.region(opt.region, x, y, opt.width ?? BW, sumH(ls)); } };
    }
    const space = (h) => ({ h, space: true, draw() {} });
    // Paragraph as single-line blocks so that it can run over a page, never leaving one line alone.
    function para(value, w, { indent = 0, label, after = 1, pt = st.body, region } = {}) {
      const ls = lines(value, { pt }, w - indent - 0.5);
      const lb = label ? lines(label, { pt, bold: true }, indent - 1) : [];
      return ls.map((l, i) => ({
        h: l.h + (i === ls.length - 1 ? after : 0),
        keepNext: i === 0 ? ls.length > 1 : i === ls.length - 2,
        draw(x, y) {
          if (i === 0 && lb.length) P.text(lb, x, y, indent - 1);
          P.text([l], x + indent, y, w - indent);
          if (region) P.region(region, x, y, w, l.h);
        },
      }));
    }

    // ---------- table ----------
    function table(t) {
      const cols = t.columns.map((col) => ({ ...col, label: tr(col.label, "\n") }));
      const pad = st.pad * 0.75;
      const cellParts = (row, col) => {
        const v = row[col.k];
        return Array.isArray(v) ? v : [v];
      };
      const fixed = (col) => NUMERIC.has(col.type) || col.nowrap;
      let pt = st.table;
      let widths;
      let whole = true; // first try to keep every ordinary word in one piece
      const show = [...t.rows, ...(t.totals ?? [])];
      for (;;) {
        widths = cols.map((col) => {
          if (!fixed(col)) return null;
          const head = Math.max(...clean(col.label).split(/\s+(?!₹)/).map((w) => width(w, pt, true)));
          let body = 0;
          for (const [ri, r] of show.entries())
            for (const p of cellParts(r, col)) {
              const o = typeof p === "object" && p ? p : { t: p };
              if (o.t == null) continue;
              for (const s of clean(o.t).split("\n")) body = Math.max(body, width(s, o.pt ?? pt, o.bold || r.bold || ri >= t.rows.length));
            }
          if (t.carry === col.k) body = Math.max(body, width(inr(t.rows.reduce((n, r) => n + (r.value ?? 0), 0)), pt, true));
          return Math.max(head, body, col.min ?? 0) + 2 * pad + 0.3;
        });
        const used = widths.reduce((n, w) => n + (w ?? 0), 0);
        const flex = cols.filter((col) => !fixed(col));
        const least = new Map(
          flex.map((col) => {
            let w = col.min ?? 20;
            if (whole)
              for (const r of show)
                for (const p of cellParts(r, col)) {
                  const o = typeof p === "object" && p ? p : { t: p };
                  for (const word of clean(o.t).split(/[\s/-]+/)) if (word.length <= 18) w = Math.max(w, width(word, o.pt ?? pt, o.bold || r.bold) + 2 * pad + 0.3);
                }
            return [col, w];
          }),
        );
        const need = [...least.values()].reduce((n, w) => n + w, 0);
        if (used + need <= BW) {
          const spare = BW - used - need;
          const tw = flex.reduce((n, col) => n + (col.weight ?? 1), 0) || 1;
          widths = widths.map((w, i) => w ?? least.get(cols[i]) + (spare * (cols[i].weight ?? 1)) / tw);
          if (!flex.length) widths = widths.map((w) => (w * BW) / used);
          break;
        }
        if (pt - 0.25 < (doc.floor ?? st.floor)) {
          if (!whole) return { wide: true };
          whole = false;
          pt = st.table;
          continue;
        }
        pt -= 0.25;
      }
      const xs = [];
      widths.reduce((n, w, i) => ((xs[i] = n), n + w), 0);
      const right = (col) => NUMERIC.has(col.type);
      const headCells = cols.map((col, i) => lines(col.label, { pt, bold: true }, widths[i] - 2 * pad));
      const headH = Math.max(...headCells.map(sumH)) + 2 * st.rowPad;
      const T = { id: t.region ?? "table", headH, carryH: 0, carry: t.carry };
      const cellsOf = (row) =>
        cols.map((col, i) => lines(cellParts(row, col), { pt, bold: row.bold }, widths[i] - 2 * pad));
      function drawRow(x, y, h, cells, { fill, top = false, columns = cols } = {}) {
        if (fill) P.rect(x, y, BW, h, { fill, line: null });
        cells.forEach((ls, i) => {
          if (st.grid) P.rect(x + xs[i], y, widths[i], h);
          P.text(ls, x + xs[i] + pad, y + st.rowPad, widths[i] - 2 * pad, {
            align: right(columns[i]) ? "right" : columns[i].align ?? "left",
            cell: [x + xs[i], y, widths[i], h],
            kind: top ? "head" : "cell",
          });
        });
        if (!st.grid) P.line(x, y + h, x + BW, y + h, { lw: 0.2 });
      }
      T.drawHead = (x, y) => {
        drawRow(x, y, headH, headCells, { fill: FILL, top: true });
        page.tables.push(T.id);
        P.region(T.id, x, y, BW, headH);
      };
      if (t.carry) {
        T.carryH = lineH("A", pt) + 2 * st.rowPad;
        T.drawCarry = (x, y, label, value) => {
          const ci = cols.findIndex((col) => col.k === t.carry);
          if (st.grid) P.rect(x, y, BW, T.carryH, { fill: FILL });
          P.text(lines(label, { pt, bold: true }, xs[ci] - 2 * pad), x + pad, y + st.rowPad, xs[ci] - 2 * pad, { align: "right" });
          P.text(lines(inr(value), { pt, bold: true }, widths[ci] - 2 * pad), x + xs[ci] + pad, y + st.rowPad, widths[ci] - 2 * pad, { align: "right" });
          if (!st.grid) P.line(x, y + T.carryH, x + BW, y + T.carryH, { lw: 0.2 });
        };
      }
      const rowBlock = (row, cells, last, first) => {
        cells.forEach((ls, i) => {
          // A number on two lines can be misread, so it is a fault, not a layout choice.
          if (NUMERIC.has(cols[i].type) && ls.length > cellParts(row, cols[i]).length) problems.push({ code: "NUMBER_SPLIT", text: ls.map((l) => l.s).join(" / ") });
        });
        const h = Math.max(...cells.map(sumH)) + 2 * st.rowPad;
        return {
          h,
          table: T,
          value: row.value ?? 0,
          keepNext: first || last || row.keepNext,
          draw: (x, y) => { drawRow(x, y, h, cells, { fill: row.fill ? FILL : undefined }); if (row.region) P.region(row.region, x, y, BW, h); P.region(T.id + "-rows", x, y, BW, h); },
          split(room) {
            const usable = room - 2 * st.rowPad;
            const head = [];
            const tail = [];
            for (const ls of cells) {
              let n = 0;
              let k = 0;
              while (k < ls.length && n + ls[k].h <= usable) n += ls[k++].h;
              head.push(ls.slice(0, k));
              tail.push(ls.slice(k));
            }
            if (Math.max(...head.map((l) => l.length)) < 3) return null;
            return [rowBlock({ ...row, value: 0, keepNext: false }, head, false, false), rowBlock(row, tail, last, false)];
          },
        };
      };
      const n = t.rows.length;
      const keepTail = t.keepTail ?? 2;
      const blocks = t.rows.map((row, i) => rowBlock(row, cellsOf(row), doc.loose ? i === n - 1 : n > 4 ? i >= n - keepTail : i < n - 1 || !!t.keepWithNext, i === 0 && n > 2 && !doc.loose));
      const totals = (t.totals ?? []).map((row, i, all) => {
        const b = rowBlock({ ...row, bold: true, fill: true }, cellsOf({ ...row, bold: true }), i < all.length - 1 || t.keepWithNext, false);
        return b;
      });
      const out = [...blocks, ...totals];
      if (!t.keepWithNext) out.at(-1).keepNext = false;
      out.push(space(t.gap ?? st.gap));
      out.info = { pt, widths };
      return out;
    }

    // ---------- signatures ----------
    function signatures({ people, perRow, note, title }) {
      const n = perRow ?? people.length;
      const rows = [];
      for (let i = 0; i < people.length; i += n) rows.push(people.slice(i, i + n));
      const area = doc.tight ? 9 : doc.style === "compact" ? 12 : 15;
      // The code that opens the check page of the paper stands beside the boxes.
      const code = doc.check ? 24 : 0;
      const w = (BW - code) / n;
      const inner = w - 2 * st.pad;
      const personLines = (s, width) =>
        lines([{ t: s.name, bold: true }, { t: s.designation }, s.forName && { t: "for " + s.forName, soft: true }, { t: s.at, soft: true, pt: st.small }].filter(Boolean), { pt: st.body }, width);
      const made = rows.map((row) => {
        const cells = row.map((s) => {
          const signed = !!s.name && s.state === "signed";
          const head = lines(tr(s.role), { pt: st.small, bold: true }, inner);
          // Two approvers of one box stand side by side, a third below them.
          const group = signed && s.signers?.length ? s.signers : [];
          if (group.length > 1) {
            const half = (inner - 2) / 2;
            const pairs = [];
            for (let i = 0; i < group.length; i += 2) {
              const pair = group.slice(i, i + 2).map((p) => ({ p, foot: personLines(p, half) }));
              pairs.push({ pair, footH: Math.max(...pair.map((p) => sumH(p.foot))) + 1.2 });
            }
            return { s, signed, head, pairs, half, foot: [], ownH: pairs.reduce((k, p) => k + area + p.footH, 0) };
          }
          const one = group[0] ? { ...s, ...group[0] } : s;
          const foot = signed ? personLines(one, inner) : lines(
            s.state === "outside"
                ? [{ t: "Name:" }, { t: "Designation:" }, { t: "Date:" }, s.org && { t: "for " + s.org, soft: true, pt: st.small }].filter(Boolean)
                : [{ t: s.designation, bold: true }, { t: s.state === "none" ? "" : "Waiting for approval", soft: true, pt: st.small }],
            { pt: st.body },
            inner,
          );
          return { s: one, signed, head, foot, ownH: area + sumH(foot) + 1.2 };
        });
        const headH = Math.max(...cells.map((c2) => sumH(c2.head))) + 1.2;
        return { cells, headH, h: headH + Math.max(...cells.map((c2) => c2.ownH)) };
      });
      const noteLines = note ? lines({ t: note, soft: true, pt: st.small }, {}, BW - 1) : [];
      const titleLs = title ? lines(title, { pt: st.body + 1, bold: true }, BW - 1) : [];
      const checkLines = code ? lines(doc.check, { pt: st.small, soft: true }, code - 2) : [];
      const boxesH = Math.max(made.reduce((k, r) => k + r.h, 0), code ? 21 + sumH(checkLines) : 0);
      const h = sumH(titleLs) + boxesH + sumH(noteLines) + 1;
      return {
        h: h + 0.5,
        keepPrev: true,
        sign: true,
        draw(x, y) {
          y += P.text(titleLs, x, y, BW - 1);
          const y0 = y;
          for (const r of made) {
            r.cells.forEach((c2, i) => {
              const xx = x + i * w;
              P.rect(xx, y, w, r.h);
              P.rect(xx, y, w, r.headH, { fill: FILL });
              P.text(c2.head, xx + st.pad, y + 0.6, inner);
              const person = (s, foot, px, py, width) => {
                if (c2.signed && s.image) P.image(s.image, px, py + 0.7, Math.min(width, area * 2.6), area - 1.4);
                P.line(px, py + area - 0.3, px + width, py + area - 0.3, { color: SOFT, lw: 0.15 });
                P.text(foot, px, py + area + 0.3, width);
              };
              if (c2.pairs) {
                let py = y + r.headH;
                for (const row of c2.pairs) {
                  row.pair.forEach((p, k) => person(p.p, p.foot, xx + st.pad + k * (c2.half + 2), py, c2.half));
                  py += area + row.footH;
                }
              } else person(c2.s, c2.foot, xx + st.pad, y + r.headH, inner);
              P.region(c2.s.state === "outside" ? "acceptance" : "signatures", xx, y, w, r.h);
            });
            y += r.h;
          }
          if (code) {
            P.qr("check", x + BW - code + 3, y0 + 0.5, 20);
            P.text(checkLines, x + BW - code + 2, y0 + 21, code - 2);
          }
          y = y0 + boxesH;
          P.text(noteLines, x, y + 0.7, BW - 1);
          P.region("signrow", x, y0, BW, y - y0);
        },
      };
    }
    // Totals at the right, words and other lines at the left; always one piece.
    function totalsBlock({ rows, left = [], words, rightW = 78 }) {
      const inner = rightW - 2 * st.pad;
      const amtW = Math.max(...rows.map((r) => width(r[1], st.body + (r[2] ? 1 : 0), true))) + 1;
      const made = rows.map(([k, v, strong]) => {
        const a = lines(tr(k), { pt: st.body + (strong ? 1 : 0), bold: !!strong }, inner - amtW - 1);
        const b = lines(v, { pt: st.body + (strong ? 1 : 0), bold: !!strong }, amtW);
        return { a, b, strong, h: Math.max(sumH(a), sumH(b)) + 2 * st.rowPad * 0.8 };
      });
      const rh = made.reduce((n, r) => n + r.h, 0);
      const lw = BW - rightW - (st.grid ? 0 : 5);
      const leftBox = box({ rows: left, title: words ? "Amount in words" : undefined, text: words }, lw);
      const h = Math.max(rh, leftBox.h);
      return {
        h: h + st.gap,
        keepPrev: true,
        draw(x, y) {
          leftBox.draw(x, y, h);
          P.region("words", x, y, lw, h);
          const rx = x + BW - rightW;
          if (st.grid) P.rect(rx, y, rightW, h);
          let yy = y;
          for (const r of made) {
            if (r.strong) P.rect(rx, yy, rightW, r.h, { fill: FILL });
            else P.line(rx, yy + r.h, rx + rightW, yy + r.h);
            P.text(r.a, rx + st.pad, yy + st.rowPad * 0.8, inner - amtW - 1);
            P.text(r.b, rx + rightW - st.pad - amtW, yy + st.rowPad * 0.8, amtW, { align: "right" });
            yy += r.h;
          }
          P.region("totals", rx, y, rightW, h);
        },
      };
    }
    Object.assign(B, { box, boxRow, heading, space, para, table, signatures, totalsBlock });

    // ---------- flow ----------
    let y = 0;
    const bodyH = () => page.bottom - page.top;
    function chain(list, i, cap) {
      let h = list[i].h;
      const i0 = i;
      while (list[i + 1] && (list[i].keepNext || list[i + 1].keepPrev || (list[i + 1].space && list[i + 2]?.keepPrev))) {
        i++;
        const add = list[i].h + (list[i].table && list[i].table !== list[i - 1].table ? list[i].table.headH + list[i].table.carryH : 0);
        if (h + add > cap) return list[i0].h + (list[i0 + 1]?.table === list[i0].table ? (list[i0 + 1]?.h ?? 0) : 0); // too long to keep in one piece
        h += add;
      }
      return h;
    }
    let sums = new Map();
    function place(list) {
      let open = null;
      for (let i = 0; i < list.length; i++) {
        let b = list[i];
        if (b.space && !b.table) {
          open = null;
          if (y + b.h <= page.bottom) y += b.h;
          continue;
        }
        const T = b.table;
        if (T !== open) open = null;
        const extra = T ? (open ? 0 : T.headH) + T.carryH : 0;
        const cap = bodyH() - extra - (T ? T.carryH : 0);
        let need = chain(list, i, cap) + extra;
        if (y + need > page.bottom + 0.01) {
          const room = page.bottom - y - extra;
          const tall = b.split && b.h > bodyH() * 0.45;
          const parts = tall ? b.split(room) : null;
          if (parts) {
            list.splice(i, 1, ...parts);
            b = parts[0];
          } else if (y > page.top + 0.01) {
            if (open && T.carry && sums.get(T)) {
              T.drawCarry(M, y, "Carried to page " + (page.n + 1), sums.get(T));
            }
            openPage();
            y = page.top;
            open = null;
            i--;
            continue;
          } else problems.push({ code: "TOO_TALL", page: page.n });
        }
        if (T && !open) {
          T.drawHead(M, y);
          y += T.headH;
          open = T;
          if (T.carry && sums.get(T)) {
            T.drawCarry(M, y, "Brought from page " + (page.n - 1), sums.get(T));
            y += T.carryH;
          }
        }
        b.draw(M, y);
        if (T) sums.set(T, (sums.get(T) ?? 0) + (b.value ?? 0));
        y += b.h;
      }
    }
    function placeCols(make, n, title, follow = 0) {
      if (title) {
        // The heading never stays alone at the foot of a page.
        if (y + title.h + 22 > page.bottom) y = openPage();
        title.draw(M, y);
        y += title.h;
      }
      const gap = 6;
      const cw = (BW - gap * (n - 1)) / n;
      const list = make(cw);
      let i = 0;
      const run = (from, top, bottom, draw) => {
        let k = from;
        let max = top;
        for (let col = 0; col < n && k < list.length; col++) {
          let yy = top;
          while (k < list.length) {
            if (yy > top && yy + chain(list, k, bottom - top) > bottom + 0.01) break;
            if (yy === top && list[k].h > bottom - top) break;
            if (draw) list[k].draw(M + col * (cw + gap), yy);
            yy += list[k].h;
            k++;
          }
          max = Math.max(max, yy);
        }
        return [k, max];
      };
      while (i < list.length) {
        let bottom = page.bottom;
        if (run(i, y, bottom)[0] >= list.length) {
          let lo = y;
          let hi = bottom;
          for (let s = 0; s < 24; s++) {
            const mid = (lo + hi) / 2;
            if (run(i, y, mid)[0] >= list.length) hi = mid;
            else lo = mid;
          }
          bottom = hi + 0.02;
          // Signatures come next: when they do not fit here, some lines go with them to the next page.
          if (follow && run(i, y, bottom)[1] + follow > page.bottom && follow + 20 < bodyH()) {
            const rest = Math.min(3 * n, list.length - 1);
            while (bottom > y && list.length - run(i, y, bottom)[0] < rest) bottom -= 3;
            if (bottom <= y) bottom = y;
          }
        }
        const [k, max] = run(i, y, bottom, true);
        if (k === i) {
          if (y <= page.top + 0.01 && !follow) { problems.push({ code: "TOO_TALL", page: page.n }); break; }
        }
        i = k;
        y = max;
        if (i < list.length) {
          openPage();
          y = page.top;
        }
      }
    }
    const sections = doc.sections(B);
    if (sections.some((s) => s.blocks?.wide || s.blocks?.some?.((b) => b?.wide))) return { wide: true };
    // The page on which the terms start as an annexure of their own.
    let annexure = 0;
    y = openPage();
    for (const [k, s] of sections.entries()) {
      if (s.newPage) {
        page.last = true;
        y = openPage();
        if (s.annexure) annexure = page.n;
      }
      const next = sections[k + 1];
      const follow = next && !next.newPage && next.blocks?.some((b) => b.sign) ? next.blocks.reduce((n, b) => n + b.h, 0) : 0;
      if (s.cols > 1) placeCols(s.make, s.cols, s.title, follow);
      else {
        const list = [...(s.title ? [s.title] : []), ...(s.make ? s.make(BW) : s.blocks)];
        // One column: the signatures join the same list, so the keep-together rule covers them.
        if (follow) list.push(...next.blocks), (next.blocks = []);
        place(list);
      }
    }
    // ---------- footer, page numbers, marks ----------
    pages.forEach((p, i) => {
      page = p;
      const fy = H - M - FOOT + 3;
      P.line(M, fy, M + BW, fy, { lw: 0.4 });
      const annexed = annexure > 0 && p.n >= annexure,
        source = doc.termsSource && (annexed || !annexure) ? doc.termsSource : "",
        side = annexed ? 36 : 24;
      const ft = lines([{ t: [doc.footer, source].filter(Boolean).join(" · "), pt: MIN_PT, soft: true }], {}, BW - side);
      if (sumH(ft) > 9) problems.push({ code: "FOOTER", text: doc.footer });
      P.text(ft, M, fy + 0.8, BW - side);
      if (annexed)
        P.text(lines("Annexure page " + (p.n - annexure + 1) + " of " + (pages.length - annexure + 1), { pt: 7.5 }, 34), M + BW - 34, fy + 4.4, 34, { align: "right" });
      P.text(lines("Page " + (i + 1) + " of " + pages.length, { pt: 7.5, bold: true }, 22), M + BW - 22, fy + 0.8, 22, { align: "right" });
      P.region("footer", M, fy, BW, 9);
      const [px, py, pw] = p.pageCell;
      P.text(lines(i + 1 + " of " + pages.length, { pt: 7.5, bold: true }, pw), px, py, pw);
      p.marks = doc.marks ?? [];
      const body = p.ops.filter((o) => o.t === "text" && o.top < p.bottom && o.top >= p.top);
      p.filled = (Math.max(p.top, ...body.map((o) => o.top + o.h)) - p.top) / (p.bottom - p.top);
      if (i === pages.length - 1) p.last = true;
    });
    // The company may print its lines in another colour.
    if (doc.line && !(doc.mono ?? settings.mono))
      for (const p of pages)
        for (const o of p.ops) for (const k of ["color", "line"]) if (o[k] === LINE) o[k] = doc.line;
    if (doc.mono ?? settings.mono)
      for (const p of pages)
        for (const o of p.ops) for (const k of ["color", "fill", "line"]) if (MONO[o[k]]) o[k] = MONO[o[k]];
    return { pages, problems, landscape, sources: new Map(sources) };
  };
}
// Try portrait first; a table whose numbers do not fit goes to landscape by itself.
export function layoutDocument(engine, doc) {
  const made = turned(engine, doc);
  // A short paper that is a little too long would leave its first page nearly empty.
  // Smaller spaces bring it back to one page, or the first rows stay on the first page.
  // The same cure serves totals that stand on a page without any row.
  const bare = (p) => p.regions.some((r) => r.name === "totals") && !p.regions.some((r) => r.name.endsWith("-rows"));
  // A tall approval block can also push every signature onto a page of its own.
  const signaturesAlone = (p) => {
    const row = p.regions.find((r) => r.name === "signrow");
    return row && !p.ops.some((o) =>
      o.t === "text" && o.top > p.top - 0.5 && o.top < row.y - 0.5
    );
  };
  const empty = (m) => m.pages.some((p) =>
    (!p.last && p.filled < 0.3) || bare(p) || signaturesAlone(p)
  );
  if (empty(made))
    for (const way of [{ tight: true }, { loose: true }, { tight: true, loose: true }]) {
      const next = turned(engine, { ...doc, ...way });
      if (next.pages.length && !empty(next)) return next;
    }
  return made;
}
function turned(engine, doc) {
  const first = engine(doc);
  if (!first.wide) return first;
  if (doc.orientation !== "landscape") {
    const second = engine({ ...doc, orientation: "landscape" });
    if (!second.wide) return second;
  }
  // A register with very many columns: the smallest allowed text, then the larger sheet.
  if (doc.mayGrow)
    for (const paper of [doc.paper ?? "A4", "A3"]) {
      const next = engine({ ...doc, paper, orientation: "landscape", floor: MIN_PT });
      if (!next.wide) return next;
    }
  return { pages: [], problems: [{ code: "TOO_WIDE", text: doc.title }], sources: new Map() };
}
