import { setupText } from "../../modules/core/home/labels.js";
import { labels, reportEntries } from "../../../shared/reportSignOff.js";
import { api } from "../api/client.js";
import { SIGN_OFF_CHAINS, roleName } from "./printStandard.js";
export { labels };
export function signOff(
  { chain, user, approval, authorisation, approved, designations },
  now = new Date(),
) {
  const entries = [
    { ...user, at: now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) },
    approved && approval,
    approved && authorisation,
  ];
  return labels.map((role, i) => {
    const entry = entries[i];
    return {
      role,
      name: entry?.name || "",
      designation:
        entry?.designation ||
        designations?.[i] ||
        roleName(SIGN_OFF_CHAINS[chain][i]),
      at: entry?.at || "",
      source: i === 0 ? "session" : entry?.name ? "history" : "role",
    };
  });
}

export function protocolSignOff(history, report) {
  return reportEntries(
    report ? { ...report.user, at: new Date() } : history.generatedBy,
    { status: "APPROVED", ...history },
    report?.designations ??
      SIGN_OFF_CHAINS[report?.chain ?? "projects"].map(roleName),
  );
}
export function downloadRequest(report, type) {
  const projectId = report.project === "All" ? "all" : report.project;
  const date = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Kolkata",
  });
  const fileName = [report.key, date, projectId].join("-") + "." + type;
  return {
    type,
    key: crypto.randomUUID(),
    body: {
      reportKey: report.key,
      projectId,
      period: report.period,
      filters: report.query ?? report.filters,
      fileName,
      rowCount: report.rows.length,
      docType: report.docType,
      docId: report.docId,
    },
  };
}
export async function signedReport(report, { key, body }) {
  const result = await api("core/report-signoffs", {
    method: "POST",
    key,
    body,
  });
  return {
    ...report,
    generatedAt: new Date(result.generatedAt).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
    }),
    printSettings: result.printSettings,
    paper: result.printSettings.paper === "A3" ? "A3" : report.paper,
    approved: result.approved,
    company: result.company,
    signOff: result.signOff.map((s) => ({
      ...s,
      role: result.printSettings.teluguLabels
        ? setupText("te")(s.role)
        : s.role,
    })),
    fileName: result.fileName,
  };
}
