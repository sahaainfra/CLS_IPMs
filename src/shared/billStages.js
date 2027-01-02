// The stage schedule of a part as the tender prints it (ERP-148): what the server and the
// page share. Money and the sums of Step 11 stay in client/modules/proj/billingBasis.js.
import { givenOf, pricedStages } from "../client/modules/proj/billingBasis.js";
export const stageFlag = "ff.bill.p2228",
  stageMasterPath = "/bill/stages/master",
  stageChangeType = "BILL_STAGE_CHANGE";
export const levels = {
  GROUP: "Main group",
  BLOCK: "Block",
  SUBTYPE: "Sub-type",
  ACTIVITY: "Activity",
  SUBACTIVITY: "Sub-activity",
};
// What proves a stage. ERP-149 makes the gates from them.
export const evidenceKinds = {
  DRAWING: "Drawing approval",
  VETTING: "Third party check",
  INSPECTION: "Material inspection",
  RFI: "RFI",
  TEST: "Test",
  AUTHORITY: "Approval or NOC",
  COMPLETION: "Completion papers",
  PHOTOS: "Photos",
};
export const proRataUnits = ["%", "m", "m²", "m³", "m, m² or m³"];
export const stageStates = { SUBMITTED: "In approval", RETURNED: "Returned", WITHDRAWN: "Withdrawn", APPROVED: "In force" };
export const stageTones = { APPROVED: "good", SUBMITTED: "wait", RETURNED: "bad" };
export const pct = (bp) => (bp / 100).toFixed(2) + " %";
const isShare = (x) => x.mode && x.mode !== "OF_PARENT";
// A line is off when it or a line above it is switched off.
export function activeLines(lines) {
  const off = new Set();
  for (const x of lines) if (x.off || off.has(x.parent)) off.add(x.code);
  return lines.filter((x) => !off.has(x.code));
}
export const childrenOf = (lines) => {
  const out = new Map();
  for (const x of lines) out.set(x.parent || "", [...(out.get(x.parent || "") ?? []), x]);
  return out;
};
// How the tender writes a place of the schedule: "Annexure 1(C) Hostel Block".
export const placeOf = (x, part) => (x ? [x.annexure && "Annexure " + x.annexure, x.sno, x.name].filter(Boolean).join(" ") : part);
const gapOf = (sum, need) => (sum === need ? "" : `${pct(sum)}, ${pct(Math.abs(need - sum))} ${sum < need ? "missing" : "over"}`);
// The sums of every level. A level whose lines are shares of the line above adds to 100 %. The
// lines that are printed as shares of the part or of the item add to the figure of the line
// above, and the level over them counts them one by one.
export function levelSums(lines) {
  const all = new Map(lines.map((x) => [x.code, x])),
    below = childrenOf(activeLines(lines)),
    had = childrenOf(lines),
    out = new Map();
  const counted = (x) => {
    const kids = (below.get(x.code) ?? []).filter(isShare);
    return kids.length ? kids.reduce((n, k) => n + counted(k), 0) : givenOf(x);
  };
  for (const [parent, kids] of below) {
    const line = all.get(parent),
      within = !!line && isShare(kids[0]),
      need = within ? givenOf(line) : 10000,
      sum = kids.reduce((n, x) => n + counted(x), 0);
    out.set(parent, { sum, need, within, mixed: kids.some((x) => isShare(x) !== isShare(kids[0])), gap: gapOf(sum, need) });
  }
  // Every line below one that stays is off: then nothing says what it is paid for.
  for (const x of activeLines(lines))
    if (had.has(x.code) && !below.has(x.code)) out.set(x.code, { sum: 0, need: isShare(had.get(x.code)[0]) ? givenOf(x) : 10000, within: isShare(had.get(x.code)[0]), gap: "All lines are off" });
  return out;
}
// The words of every level that does not add up, the levels of 100 % first.
export function levelErrors(lines, part) {
  const all = new Map(lines.map((x) => [x.code, x])),
    wrong = [...levelSums(lines)].filter(([, r]) => r.gap || r.mixed);
  return [...wrong.filter(([, r]) => !r.within), ...wrong.filter(([, r]) => r.within)].map(
    ([code, r]) => `${placeOf(all.get(code), part)}: ${r.gap || "Check how the percentages are meant"}`,
  );
}
// Every line with the share of its item, the share of the part and the amount. The item is
// the annexure, or the part where there is none.
export function pricedLines(lines, { name, valuePaise }) {
  const on = activeLines(lines),
    rows = new Map(pricedStages({ name, valuePaise, stages: on }).map((x) => [x.code, x])),
    all = new Map(lines.map((x) => [x.code, x])),
    sums = levelSums(lines),
    itemOf = (x) => {
      for (let p = all.get(x.parent); p; p = all.get(p.parent)) if (["BLOCK", "SUBTYPE", "GROUP"].includes(p.level) && p.annexure) return p;
      return null;
    },
    depthOf = (x) => (x.parent && all.has(x.parent) ? depthOf(all.get(x.parent)) + 1 : 0);
  // A level that does not add up yet, on the page of a change: every line keeps the share that
  // it has, and the gap stays open instead of being spread over the others.
  const open = new Set();
  for (const x of on) {
    const { within, gap } = sums.get(x.parent || "") ?? {},
      row = rows.get(x.code),
      above = rows.get(x.parent);
    if (!row || !above || !((within && gap) || open.has(x.parent))) continue;
    open.add(x.code);
    row.effectivePct = (above.effectivePct * givenOf(x)) / (isShare(x) ? givenOf(all.get(x.parent)) : 10000);
    row.amountPaise = Math.round((valuePaise * row.effectivePct) / 100);
  }
  return lines.map((x) => {
    const row = rows.get(x.code),
      item = itemOf(x),
      base = item ? rows.get(item.code)?.effectivePct : 100;
    return {
      ...x,
      givenBp: givenOf(x),
      depth: depthOf(x),
      leaf: !!row?.leaf,
      off: !row,
      ownOff: !!x.off,
      effectivePct: row ? +row.effectivePct.toFixed(6) : null,
      itemPct: row && base && !["GROUP", "BLOCK", "SUBTYPE"].includes(x.level) ? +((row.effectivePct * 100) / base).toFixed(6) : null,
      amountPaise: row?.amountPaise ?? null,
      total: sums.get(x.code) ?? null,
    };
  });
}
// What one schedule changes of another, line by line.
export function differences(before, after) {
  const old = new Map(before.map((x) => [x.code, x])),
    now = new Map(after.map((x) => [x.code, x])),
    out = [],
    say = (x, what, from, to) => out.push({ code: x.code, sno: x.sno ?? x.code, name: x.name, what, from, to });
  for (const x of after) {
    const o = old.get(x.code);
    if (!o) say(x, "ADDED", null, pct(givenOf(x)));
    else {
      if (!!o.off !== !!x.off) say(x, x.off ? "OFF" : "ON", pct(givenOf(o)), x.off ? null : pct(givenOf(x)));
      else if (givenOf(o) !== givenOf(x)) say(x, "WEIGHT", pct(givenOf(o)), pct(givenOf(x)));
      if (o.name !== x.name) say(x, "NAME", o.name, x.name);
      for (const [what, k] of [["WBS", "wbs"], ["EVIDENCE", "evidence"]])
        if ((o[k] ?? []).join() !== (x[k] ?? []).join()) say(x, what, (o[k] ?? []).join(", ") || null, (x[k] ?? []).join(", ") || null);
    }
  }
  for (const x of before) if (!now.has(x.code)) say(x, "GONE", pct(givenOf(x)), null);
  return out;
}
export const changeWords = {
  ADDED: "Own line",
  OFF: "Line switched off",
  ON: "Line switched on",
  WEIGHT: "New %",
  NAME: "New words",
  WBS: "WBS code of the stage",
  EVIDENCE: "Evidence needed",
  GONE: "Line taken out",
};
// Only these touch what the client pays for. The others need no letter of the client.
export const paysOtherwise = (list) => list.some((d) => !["WBS", "EVIDENCE"].includes(d.what));
