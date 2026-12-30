import { ppeTerms } from "./hsePpe.js";
export const orderFlag = "ff.ctr.p1706",
  orderPath = "/ctr/work-orders",
  createOrderRight = "ctr.workorder.create";
export const supplyType = (type) =>
  type === "LABOUR_RATE" ? "PRW (labour rate only)" : "With material";
export const termLabels = {
  retentionBp: "Retention",
  retentionRule: "Release of retention",
  securityBp: "Security deposit",
  advanceBp: "Mobilisation advance",
  machineryAdvanceBp: "Machinery advance",
  materialAdvanceBp: "Material advance",
  defectsFrom: "Defects start from",
  extensionMonths: "Maximum extension (months)",
  advanceRecoveryBp: "Recovery per bill",
  guarantee: "Advance guarantee",
  paymentDays: "Payment days",
  ldBp: "LD per week",
  ldCapBp: "LD cap",
  toleranceBp: "Measurement tolerance",
  defectsMonths: "Defects period (months)",
  clauses: "Standard clauses",
  penalties: "Safety penalties",
  ppeIssue: "PPE of the workers",
};
export const termText = (k, v) =>
  k === "ppeIssue"
    ? (ppeTerms[v] ?? "—")
    : k.endsWith("Bp")
    ? (v % 100 ? (v / 100).toFixed(2) : v / 100) + " %"
    : String(v || "—");
