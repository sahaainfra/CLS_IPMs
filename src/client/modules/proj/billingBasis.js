import { bp, fromClauses, toClauses, share } from "./contractTerms.js";
export const bases = {
  BOQ: "BOQ item rate",
  STAGE: "Stage-wise % of work",
  MILESTONE: "Milestone payment",
  AREA: "Area rate",
};
// What a line of a tender's stage schedule has beyond the schedule of Step 11 (ERP-148): its
// own number, the level, the annexure, how its % is meant, pro rata, and what proves it. The
// terms of the contract carry them, so an amendment keeps them.
const tenderText = { level: "Level", annexure: "Annexure", sno: "S No", mode: "Mode", note: "Note", proRataUnit: "Pro rata unit" };
function tenderFields(x) {
  const out = {};
  for (const [k, title] of Object.entries(tenderText)) if (x[title]) out[k] = x[title];
  if (x["Pro rata"]) out.proRata = x["Pro rata"] === "Yes";
  if (x.Evidence) out.evidence = x.Evidence.split(",");
  if (x.Own) out.own = true;
  return out;
}
function tenderTerms(r) {
  const out = {};
  for (const [k, title] of Object.entries(tenderText)) if (r[k]) out[title] = r[k];
  if (typeof r.proRata === "boolean") out["Pro rata"] = r.proRata ? "Yes" : "No";
  if (r.evidence?.length) out.Evidence = r.evidence.join(",");
  if (r.own) out.Own = "Yes";
  return out;
}
export function stageTree(clauses) {
  const t = Array.isArray(clauses) ? fromClauses(clauses) : clauses;
  const rows = t["Payment stages"];
  return (Array.isArray(t["Billing basis"]) ? t["Billing basis"] : []).map(
    (r) => ({
      name: r.item,
      valuePaise: bp(r.Value),
      basis: Object.keys(bases).find((k) => bases[k] === r.Basis) || r.Basis,
      template: r.Template || "",
      areaMilli: +(r.Area || 0),
      ratePaise: +(r.Rate || 0),
      stages: (Array.isArray(rows) ? rows : [])
        .filter((x) => x.Part === r.item)
        .map((x) => ({
          code: x.item,
          name: x.Name,
          weight: +x.Weight,
          parent: x.Parent || "",
          wbs: x.WBS ? x.WBS.split(",").map((s) => s.trim()) : [],
          proof: x.Proof || "Photo",
          target: x.Target || "",
          units: +(x.Units || 0),
          ...tenderFields(x),
        })),
    }),
  );
}
export function scheduleTerms(parts) {
  return {
    "Billing basis": parts.map((p) => ({
      item: p.name,
      Value: String(p.valuePaise / 100),
      Basis: bases[p.basis],
      ...(p.template ? { Template: p.template } : {}),
      ...(p.basis === "AREA"
        ? { Area: String(p.areaMilli), Rate: String(p.ratePaise) }
        : {}),
    })),
    "Payment stages": parts.flatMap((p) =>
      p.stages.map((r) => ({
        item: r.code,
        Part: p.name,
        Name: r.name,
        Weight: String(r.weight),
        ...(r.parent ? { Parent: r.parent } : {}),
        ...(r.units ? { Units: String(r.units) } : {}),
        ...(r.wbs?.length ? { WBS: r.wbs.join(",") } : {}),
        Proof: r.proof || "Photo",
        ...(r.target ? { Target: r.target } : {}),
        ...tenderTerms(r),
      })),
    ),
  };
}
export const toStageClauses = (parts) => toClauses(scheduleTerms(parts));
const ratio = (value, n, d) =>
  d
    ? Number(
        (BigInt(value) * BigInt(n) + BigInt(Math.floor(d / 2))) / BigInt(d),
      )
    : 0;
export const effectiveShare = (stage) =>
  stage.effectivePct ??
  stage.weight *
    (typeof stage.parent === "object" && stage.parent
      ? effectiveShare(stage.parent) / 100
      : 1);
export const stageAmount = (stage, value) =>
  stage.amountPaise ?? Math.round((effectiveShare(stage) * value) / 100);
export function allocate(rows, units) {
  const sum = units.reduce((a, b) => a + b, 0);
  let left = 10000;
  return rows.map((r, i) => {
    const weight = i === rows.length - 1 ? left : ratio(10000, units[i], sum);
    left -= weight;
    return { ...r, weight: weight / 100, units: units[i] };
  });
}
export function repeatStages(row, labels) {
  const children = labels.map((label) => ({
    ...row,
    code: row.code + "-" + label,
    name: row.name + " " + label,
    parent: row.code,
  }));
  return allocate(
    children,
    children.map(() => 1),
  );
}
// The % of a line as the tender prints it, in hundredths of a percent: of the line above
// (the weight), or of the part or the item of the annexure (the units).
export const givenOf = (x) => (x.mode && x.mode !== "OF_PARENT" ? x.units : bp(x.weight));
export const withGiven = (x, given) =>
  x.mode && x.mode !== "OF_PARENT" ? { ...x, units: given } : { ...x, weight: given / 100, units: 0 };
// The weight of the lines whose % is printed of the part or of the item: their share of the
// line above. Their units keep the exact ratio. A line that is off has none.
export function balance(lines) {
  const weights = new Map(),
    groups = new Map();
  for (const x of lines)
    if (!x.off && x.mode && x.mode !== "OF_PARENT") groups.set(x.parent, [...(groups.get(x.parent) ?? []), x]);
  for (const group of groups.values())
    for (const r of allocate(group, group.map((x) => x.units))) weights.set(r.code, r.weight);
  return lines.map((x) => (weights.has(x.code) ? { ...x, weight: weights.get(x.code) } : x));
}
export const retell = (lines) =>
  balance(lines.map(({ given, ...x }) => withGiven({ weight: 0, units: 0, wbs: [], proof: "Photo", target: "", ...x }, given)));
// Use exact ratios for repeated floors. The final child absorbs the paise remainder.
export function pricedStages(part) {
  const result = [],
    byParent = new Map();
  for (const s of part.stages) {
    const parent = s.parent || "";
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(s);
  }
  function visit(parent, value, pct, depth) {
    const group = byParent.get(parent) || [];
    if (!group.length || depth > 12) return;
    const precise = group.every(
      (r) => Number.isSafeInteger(r.units) && r.units > 0 && r.units < 1e8,
    );
    const units = group.map((r) => r.units);
    const exact =
      precise &&
      allocate(group, units).every((r, i) => r.weight === +group[i].weight);
    const n = exact ? units : group.map((r) => bp(r.weight) || 0);
    const total = exact ? n.reduce((a, b) => a + b, 0) : 10000;
    let left = value;
    const weightSum = group.reduce((sum, s) => sum + bp(s.weight), 0);
    group.forEach((r, i) => {
      const amountPaise =
        i === group.length - 1 && weightSum === 10000
          ? left
          : ratio(value, n[i], total);
      left -= amountPaise;
      const effectivePct = (pct * n[i]) / total;
      const children = byParent.get(r.code) || [];
      result.push({
        ...r,
        effectivePct,
        amountPaise,
        depth,
        leaf: !children.length,
        childrenPct: children.reduce((a, c) => a + bp(c.weight), 0) / 100,
      });
      visit(r.code, amountPaise, effectivePct, depth + 1);
    });
  }
  visit("", part.valuePaise, 100, 0);
  return result;
}
export function checkSchedule(parts, contractValue) {
  const errors = [],
    warnings = [],
    missing = [],
    codes = new Set();
  const differencePaise =
    parts.reduce((n, r) => n + r.valuePaise, 0) - contractValue;
  if (!parts.length || differencePaise)
    errors.push("Parts must add up to the contract value");
  if (new Set(parts.map((p) => p.name)).size !== parts.length)
    errors.push("Duplicate part");
  for (const p of parts) {
    const links = new Set(),
      parents = new Set(p.stages.map((r) => r.parent || ""));
    if (
      !Number.isSafeInteger(p.valuePaise) ||
      p.valuePaise <= 0 ||
      !Object.hasOwn(bases, p.basis)
    )
      errors.push("Check part value and basis");
    if (
      p.basis === "AREA" &&
      (!p.areaMilli ||
        !p.ratePaise ||
        Math.round((p.areaMilli * p.ratePaise) / 1000) !== p.valuePaise)
    )
      errors.push("Check area and rate");
    // A part that is paid by its items may keep its stages: the plan of its progress.
    if (["STAGE", "MILESTONE"].includes(p.basis) || (p.basis === "BOQ" && p.stages.length)) parents.add("");
    else if (p.stages.length)
      errors.push("Only scheduled parts can have stages");
    for (const r of p.stages) {
      if (
        !r.code ||
        codes.has(r.code) ||
        !r.name ||
        !Number.isInteger(bp(r.weight)) ||
        +r.weight <= 0 ||
        +r.weight > 100 ||
        bp(r.weight) / 100 !== +r.weight
      )
        errors.push("Check stage code, name and weight · " + r.code);
      codes.add(r.code);
      if (!parents.has(r.code) && !r.wbs?.length)
        missing.push(r.code + " · No WBS code");
      for (const code of r.wbs || []) {
        if (links.has(code)) warnings.push(code + " · More than one stage");
        links.add(code);
      }
    }
    if (errors.length) continue;
    if (pricedStages(p).length !== p.stages.length)
      errors.push("Check stage parents");
    for (const parent of parents) {
      const sum = p.stages
        .filter((r) => (r.parent || "") === parent)
        .reduce((a, r) => a + bp(r.weight), 0);
      if (sum !== 10000)
        errors.push(
          (parent || p.name) +
            " · " +
            sum / 100 +
            " %: " +
            Math.abs(10000 - sum) / 100 +
            (sum < 10000 ? " % missing" : " % over"),
        );
    }
  }
  return { errors, warnings, missing, differencePaise };
}
export function claimable(stages, claimed = {}) {
  const rows = stages.map((s) => {
    const achievedPaise = share(s.amountPaise, s.achievedPct || 0);
    const claimedPaise = claimed[s.code] ?? s.claimedPaise ?? 0;
    return {
      ...s,
      achievedPaise,
      claimedPaise,
      // The stages of a part that is paid by its items only plan the progress.
      claimablePaise: s.planOnly ? 0 : Math.max(0, achievedPaise - claimedPaise),
    };
  });
  const totals = { achievedPaise: 0, claimedPaise: 0, claimablePaise: 0 };
  for (const s of rows.filter((s) => s.leaf !== false))
    for (const k of Object.keys(totals)) totals[k] += s[k];
  return { rows, ...totals };
}
const stage = (code, name, weight, parent = "") => ({
  code,
  name,
  weight,
  parent,
  wbs: [],
  proof: "Photo",
  target: "",
  units: 0,
});
export function building(prefix = "A", floors = 12) {
  const rows = [];
  for (const [abbr, name, w] of [
    ["FD", "Foundation", 10],
    ["PL", "Plinth", 5],
    ["FR", "Frame", 30],
    ["MA", "Masonry", 12],
    ["PS", "Plaster", 12],
    ["FL", "Flooring", 12],
    ["DW", "Doors and windows", 6],
    ["PT", "Painting", 6],
    ["HO", "Handover", 7],
  ]) {
    const code = prefix + "-" + abbr;
    rows.push(stage(code, name, w, prefix));
    if (!["FR", "MA", "PS", "FL"].includes(String(abbr))) continue;
    const children = [];
    for (let i = 1; i <= floors; i++) {
      if (abbr === "FR")
        children.push(
          stage(code + "-C" + i, "Columns floor " + i, 0, code),
          stage(code + "-S" + i, "Slab floor " + i, 0, code),
        );
      else children.push(stage(code + "-" + i, name + " floor " + i, 0, code));
    }
    rows.push(
      ...allocate(
        children,
        children.map((r) =>
          abbr === "FR" ? (r.name.startsWith("Slab") ? 3 : 2) : 1,
        ),
      ),
    );
  }
  return [stage(prefix, "Tower " + prefix, 100), ...rows];
}
export function bridge(
  supports = ["A1", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "A2"],
) {
  const rows = [];
  function group(code, name, weight, children) {
    rows.push(
      stage(code, name, weight),
      ...allocate(
        children.map(([key, label]) => stage(code + "-" + key, label, 0, code)),
        children.map((r) => r[2]),
      ),
    );
  }
  group(
    "01",
    "Foundations",
    28,
    supports.flatMap((s) => [
      ["P-" + s, "Piles " + s, 18],
      ["C-" + s, "Pile cap " + s, 10],
    ]),
  );
  group(
    "02",
    "Substructure",
    22,
    supports.flatMap((s) => [
      ["P-" + s, (s.startsWith("A") ? "Abutment " : "Pier ") + s, 15],
      ["C-" + s, "Cap and bearings " + s, 7],
    ]),
  );
  group("03", "Superstructure", 35, [
    ...supports
      .slice(1)
      .map((_, i) => ["G" + (i + 1), "Girders span " + (i + 1), 3]),
    ["D1", "Deck slab 1", 4],
    ["D2", "Deck slab 2", 4],
  ]);
  group("04", "Approaches", 10, [
    ["L", "Left approach", 5],
    ["R", "Right approach", 5],
  ]);
  group("05", "Finishing and handover", 5, [
    ["B", "Crash barrier and wearing coat", 3],
    ["H", "Load test and handover", 2],
  ]);
  return rows;
}
export const electrical = () =>
  [
    "Internal electrical",
    "Water supply",
    "Street lighting",
    "Approvals",
    "Fire fighting",
    "Fire alarm",
    "HVAC",
    "Sub-station",
    "DG set",
    "UPS",
    "CCTV",
    "Networking",
    "Lifts",
    "Solar",
    "Audio visual",
    "Final commissioning",
  ].map((name, i) => stage("EM-" + (i + 1), name, 0));
