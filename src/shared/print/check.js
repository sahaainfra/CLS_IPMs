// @ts-nocheck
// The check that fails when text is cut, runs off, overlaps, is too small or is lost.
import { MIN_PT, clean } from "./layout.js";
const squash = (s) => clean(s).replace(/\s+/g, "");
export function checkLayout(result, { expect = [], missing = new Set(), doc = {} } = {}) {
  const faults = result.problems.map((p) => ({ ...p }));
  const add = (code, page, text) => faults.push({ code, page, text });
  if (!result.pages.length) add("NO_PAGES");
  for (const ch of missing) add("NO_GLYPH", null, ch + " U+" + ch.codePointAt(0).toString(16));
  const tol = 0.15;
  for (const p of result.pages) {
    const texts = p.ops.filter((o) => o.t === "text");
    for (const o of texts) {
      const [cx, cy, cw, ch] = o.cell;
      if (o.pt < MIN_PT) add("TOO_SMALL", p.n, o.s);
      if (o.x < p.m - tol || o.x + o.w > p.w - p.m + tol || o.top < p.m - tol || o.top + o.h > p.h - p.m + tol) add("OUT_OF_MARGIN", p.n, o.s);
      if (o.x < cx - tol || o.x + o.w > cx + cw + tol) add("WIDER_THAN_BOX", p.n, o.s);
      if (o.top < cy - tol || o.top + o.h > cy + ch + tol) add("TALLER_THAN_BOX", p.n, o.s);
    }
    for (let i = 0; i < texts.length; i++)
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i];
        const b = texts[j];
        const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const dy = Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top);
        if (dx > 0.2 && dy > 0.35) add("OVERLAP", p.n, a.s + " | " + b.s);
      }
    if (p.regions.some((r) => r.name.endsWith("-rows")) && !p.tables.length) add("NO_TABLE_HEAD", p.n);
    for (const r of p.regions.filter((x) => x.name === "signrow")) {
      const above = texts.filter((o) => o.top > p.top - 0.5 && o.top < r.y - 0.5);
      if (!above.length) add("SIGNATURE_ALONE", p.n);
      if (r.y + r.h > p.bottom + 0.5) add("SIGNATURE_CUT", p.n);
    }
    for (const r of p.regions.filter((x) => x.name === "totals"))
      if (!p.regions.some((x) => x.name.endsWith("-rows"))) add("TOTALS_ALONE", p.n);
    if (!p.last && p.filled < 0.3) add("PAGE_NEARLY_EMPTY", p.n, Math.round(p.filled * 100) + " %");
    for (const h of texts.filter((o) => o.kind === "heading"))
      if (!texts.some((o) => o.kind !== "heading" && o.top > h.top + 0.5 && o.top < p.bottom && o.x + o.w > h.x && o.x < h.x + 90)) add("HEADING_ALONE", p.n, h.s);
    if (!p.regions.some((r) => r.name === "format")) add("NO_FORMAT_BOX", p.n);
  }
  const signPages = result.pages.filter((p) => p.regions.some((r) => r.name === "signatures")).map((p) => p.n);
  if (doc.signed !== false && !signPages.length) add("NO_SIGNATURES");
  // Put the printed lines of every text together again: nothing may be missing from the middle or the end.
  const groups = new Map();
  for (const p of result.pages)
    for (const o of p.ops) if (o.t === "text") groups.set(o.g, (groups.get(o.g) ?? "") + squash(o.s));
  for (const [g, s] of groups) if (g && result.sources.get(g) !== s && !repeats(result.sources.get(g), s)) add("TEXT_CUT", null, result.sources.get(g)?.slice(0, 80));
  const all = [...groups.values()].join("\n");
  for (const s of expect) if (!all.includes(squash(s))) add("TEXT_LOST", null, clean(s).slice(0, 80));
  return faults;
}
// A heading printed on every page appears whole several times.
const repeats = (src, s) => !!src && s.length % src.length === 0 && s === src.repeat(s.length / src.length);
