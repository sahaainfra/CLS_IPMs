// The schedule as it would be after the changes on the screen. The server makes the same
// again from what is sent and decides.
import { balance, withGiven } from "../../../proj/billingBasis.js";
export const emptyDraft = { edits: {}, adds: [] };
const below = (lines, code) => {
  const inside = new Set([code]);
  let last = lines.findIndex((x) => x.code === code);
  lines.forEach((x, i) => {
    if (inside.has(x.parent)) {
      inside.add(x.code);
      last = i;
    }
  });
  return last;
};
export function drafted(lines, { edits, adds }) {
  const out = lines.map(({ ownOff, off, ...x }) => {
    const e = edits[x.code] ?? {},
      now = e.givenBp === undefined ? x : withGiven(x, e.givenBp),
      on = e.active ?? !ownOff;
    return { ...now, ...(e.wbs && { wbs: e.wbs }), ...(e.evidence && { evidence: e.evidence }), ...(!on && { off: true }) };
  });
  for (const { code, add } of adds) {
    const like = out.find((x) => (x.parent || "") === add.parent),
      above = out.find((x) => x.code === add.parent),
      line = {
        ...add,
        code,
        units: 0,
        weight: 0,
        own: true,
        level: like?.level ?? "SUBACTIVITY",
        annexure: above?.annexure,
        mode: like ? (like.mode ?? "OF_PARENT") : "OF_ITEM",
        sno: add.sno || code.split("-").at(-1),
      };
    out.splice((add.parent ? below(out, add.parent) : out.length - 1) + 1, 0, withGiven(line, add.givenBp));
  }
  return balance(out);
}
// Only what differs from the schedule in force is sent.
export const changesOf = (lines, { edits, adds }) => [
  ...Object.entries(edits).flatMap(([code, e]) => {
    const x = lines.find((l) => l.code === code),
      out = { code };
    if (e.givenBp !== undefined && e.givenBp !== x.givenBp) out.givenBp = e.givenBp;
    if (e.active !== undefined && e.active === x.ownOff) out.active = e.active;
    for (const k of ["wbs", "evidence"]) if (e[k] && e[k].join() !== (x[k] ?? []).join()) out[k] = e[k];
    return Object.keys(out).length > 1 ? [out] : [];
  }),
  ...adds.map(({ add }) => ({ add })),
];
// "12.5" is 1250 hundredths of a percent; anything else is no percentage.
export const bpOf = (text) => (/^\d{1,3}(\.\d{1,2})?$/.test(String(text).trim()) ? Math.round(+text * 100) : null);
