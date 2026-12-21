import { api } from "../../platform/api/client";
import { enqueue, ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { reportDocument } from "../../platform/print/reportDocument";
export const pageApi = (key) => "plant/pages/" + key.replace("/", "-");
export async function saveDraft(actor, kind, body) {
  const item = {
    key: crypto.randomUUID(),
    owner: ownerKey(actor),
    plant: { kind, body },
  };
  if (navigator.onLine) {
    try {
      return { queued: false, result: await sendFile(item) };
    } catch (error) {
      if (error.status && error.status < 500) throw error;
    }
  }
  await enqueue(item);
  return { queued: true };
}
export const submitDraft = (kind, body) =>
  api("plant/entries/" + kind + "/submit", { method: "POST", body });
export async function download(actor, scope, page, filters, t) {
  const rows = [];
  for (let number = 1; ; number++) {
    const data = await api(pageApi(page.key), {
      project: scope,
      query: { ...filters, page: String(number), size: "100" },
    });
    rows.push(...data.rows);
    if (rows.length >= data.total || !data.rows.length) break;
  }
  const fuel = page.key === "fuel-reports";
  const fields = fuel
    ? [
        ["title", "Store"],
        ["day", "Latest dip"],
        ["issued", "Issued"],
        ["actual", "Balance"],
        ["expected", "Before dip"],
        ["variance", "Variance"],
      ]
    : [
        ["title", "Equipment"],
        ["day", "Date"],
        ["meta", "Running / available"],
        ["state", "Utilisation"],
        ["note", "Details"],
      ];
  return reportDocument({
    key: "plant-" + page.key,
    chain: "projects",
    title: t(page.label),
    project: scope === "all" ? "All" : scope,
    period: new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    }),
    filters:
      [filters.search, filters.status].filter(Boolean).join(" · ") || t("All"),
    query: filters,
    user: actor,
    approved: false,
    columns: [["projectId", "Project"], ...fields].map(([key, label]) => ({
      key,
      label: t(label),
      width: key === "title" ? 24 : 16,
    })),
    rows: rows.map((r) => ({ ...r, project: r.projectId })),
    totals: {
      projectId: t("Total"),
      title: rows.length.toLocaleString("en-IN"),
    },
    notes: t(
      fuel ? "Approved fuel movements" : "Weekly totals and approved shifts",
    ),
  });
}
