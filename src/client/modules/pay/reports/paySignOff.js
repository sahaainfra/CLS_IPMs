import { signOff, protocolSignOff } from "../../../platform/print/signOff.js";
export function paySignOff(report, history) {
  if (!report.runId)
    return signOff(report).map((s) => ({
      ...s,
      name: "",
      at: "",
      source: "role",
    }));
  if (!history) return signOff(report);
  return protocolSignOff(
    report.key === "pay-bank-transfer"
      ? { ...history, authorisedBy: null }
      : history,
    report,
  );
}
