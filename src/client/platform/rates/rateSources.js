import { todayIST } from "../../../shared/today.js";
export function sourceOf(r = {}, day = todayIST()) {
  const label = r.source || r.basisRef || r.sourceKind || "Typed";
  const kind =
    r.plantId || r.sourceKind === "PLANT" || /plant cost/i.test(label)
      ? "plant"
      : r.machineId ||
          /MACHINE/.test(r.sourceKind) ||
          /machine rate/i.test(label)
        ? "machine"
        : /WAGE|LABOUR/.test(r.sourceKind) || /wage rate/i.test(label)
          ? "labour"
          : r.gstCode || r.hsn || /MARKET|QUOTATION|DSR|PO/.test(r.sourceKind)
            ? "material"
            : "other";
  const ageDays = r.effective
    ? Math.floor((Date.parse(day) - Date.parse(r.effective)) / 86400000)
    : null;
  return {
    kind,
    label,
    month: r.month || r.effective?.slice(0, 7) || null,
    ageDays,
  };
}
export const ageWord = (n) => (n > 90 ? "Older than 90 days" : "Current");
