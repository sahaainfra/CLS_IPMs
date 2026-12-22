export const groups = {
  MATERIAL: "Materials",
  PLANT_CONCRETE: "Plant concrete",
  LABOUR: "Labour",
  EQUIPMENT: "Machinery",
  TRANSPORT: "Machinery",
  SUBCONTRACT: "Subcontract",
  OTHER: "Other",
  OVERHEAD: "Site overheads",
  CONTINGENCY: "Contingency",
  RESERVE: "Reserve",
};
export const resourceGroup = (l) => groups[l.category ?? l.type] || "Other";
export const wbsRef = (l) => l.wbs_code || "Not on a WBS node";
export const total = (lines) => lines.reduce((n, l) => n + l.amount_paise, 0);
export function bySplit(lines) {
  const result = Object.fromEntries(Object.values(groups).map((k) => [k, 0]));
  for (const l of lines) result[resourceGroup(l)] += l.amount_paise;
  return result;
}
export function fromEstimate(estimate, preview) {
  const budget = {
    ...bySplit(preview.lines),
    "Total cost": total(preview.lines),
    "Selling price": preview.salePaise,
  };
  return [
    ...Object.keys(budget).slice(0, -1),
    "Head office overhead",
    "Profit",
    "Selling price",
  ].map((k) => {
    const label = k === "Reserve" ? "Escalation" : k,
      source = estimate[label] ?? 0,
      amount = budget[k] ?? 0;
    return {
      label,
      estimate: source,
      budget: amount,
      difference: amount - source,
      note:
        k in budget
          ? k === "Reserve"
            ? "Management reserve"
            : "Signed BOQ quantities and scope"
          : "Kept in the margin" +
            (k === "Head office overhead"
              ? " · shared by overhead allocation"
              : ""),
    };
  });
}
export function grouped(rows, key) {
  const result = Object.create(null);
  for (const row of rows) (result[key(row)] ??= []).push(row);
  return result;
}
