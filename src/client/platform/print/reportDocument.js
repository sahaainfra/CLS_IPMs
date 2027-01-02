import { signOff } from "./signOff.js";
import { standard } from "./printStandard.js";
export function reportDocument(data) {
  return {
    ...data,
    orientation:
      data.orientation ||
      (["letter", "slip", "form"].includes(data.kind)
        ? standard.form
        : standard.register),
    paper:
      ["drawing", "chart"].includes(data.kind) && data.paper === standard.large
        ? standard.large
        : standard.paper,
    columns: data.columns.map((c) => ({ type: "text", ...c })),
    signOff: data.docType && data.docId != null ? [] : signOff(data),
  };
}
export function sample(company, person, projects, project, designations) {
  if (project === "all") project = "";
  const rows = projects
    .filter((p) => !project || p.code === project)
    .map((p) => ({
      project: p.code,
      name: p.name,
      place: p.place ?? "—",
      value:
        p.valuePaise != null
          ? p.valuePaise / 100
          : p.value == null
            ? null
            : p.value * 10000000,
      done: p.done == null ? "—" : p.done + "%",
    }));
  return reportDocument({
    company,
    designations,
    key: "project-register",
    chain: "projects",
    title: "Project register · Demo",
    period: "2026-27",
    project: project || "All",
    filters: "All stages",
    approved: false,
    user: { name: person[0], designation: person[1] },
    columns: [
      { key: "name", label: "Project", width: 32 },
      { key: "place", label: "Location", width: 22 },
      { key: "value", label: "Contract (₹)", type: "money", width: 26 },
      { key: "done", label: "Progress", width: 20 },
    ],
    rows,
    totals: {
      name: "Total",
      value: rows.some((r) => r.value == null)
        ? null
        : rows.reduce((n, r) => n + r.value, 0),
    },
    notes: "Sample figures for layout review only.",
  });
}
export function display(value, type) {
  if (value == null || value === "") return "";
  if (type === "date")
    return new Date(value)
      .toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
      .replaceAll(" ", "-");
  return typeof value === "number"
    ? value.toLocaleString(
        "en-IN",
        type === "money"
          ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
          : type === "quantity"
            ? { minimumFractionDigits: 3, maximumFractionDigits: 3 }
            : undefined,
      )
    : String(value);
}
