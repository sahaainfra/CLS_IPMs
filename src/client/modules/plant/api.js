import { fleetPage } from "../../../shared/fleet";
import { api } from "../../platform/api/client";
import {
  enqueue,
  pendingFiles,
  ownerKey,
  discard,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { reportDocument } from "../../platform/print/reportDocument";
export const pageApi = (key) => "plant/pages/" + key.replace("/", "-");
export async function saveDraft(actor, kind, body, photos = {}) {
  const item = {
    key: crypto.randomUUID(),
    owner: ownerKey(actor),
    plant: { kind, body, photos },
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
  const fleet = fleetPage(page.key);
  const fields = fleet
    ? [
        ["title", "Equipment"],
        ["meta", "Details"],
        ["state", "Status"],
        ...Array.from(
          new Set(rows.flatMap((r) => Object.keys(r.facts || {}))),
          (k) => [k, k],
        ),
      ]
    : fuel
      ? [
          ["title", "Equipment / store"],
          ["day", "Date"],
          ["meta", "Details"],
          ["state", "Status"],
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
    chain: "plant",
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
      width: key === "meta" ? 36 : key === "title" ? 24 : 16,
    })),
    rows: rows.map((r) => ({ ...r, ...r.facts, project: r.projectId })),
    totals: {
      projectId: t("Total"),
      title: rows.length.toLocaleString("en-IN"),
    },
    notes: t(
      fleet
        ? page.label
        : fuel
          ? "Approved fuel movements"
          : "Weekly totals and approved shifts",
    ),
  });
}

const endpoints = {
  deployment: "allocations",
  logs: "logs",
  diesel: "fuel/consumption",
  issues: "issues",
  maintenance: "maintenance/history",
  cost: "fleet/snapshots",
};
export function equipmentApi(id, tab = "details") {
  const base = "plant/equipment/" + encodeURIComponent(id);
  return endpoints[tab]
    ? "plant/" + endpoints[tab]
    : tab === "details"
      ? base
      : base + "/" + tab;
}
export async function savePaper(actor, id, body, attachment, extraPages = []) {
  const item = {
    key: crypto.randomUUID(),
    owner: ownerKey(actor),
    file: attachment.file,
    facts: attachment.facts,
    paper: { id, body },
    extraPages,
  };
  await enqueue(item);
  try {
    return await syncItem(item, sendFile);
  } catch (e) {
    // A rejected form is still open with the original attachment for correction.
    await discard(item);
    throw e;
  }
}

// Every save and photo of a visit waits in the shared queue. They leave in the
// order they were made, so a photo never arrives before its visit.
export async function sendVisit(actor, visit, attachment = null) {
  const item = {
    key: crypto.randomUUID(),
    owner: ownerKey(actor),
    visit: { ...visit, at: new Date().toISOString() },
    ...(attachment ? { file: attachment.file, facts: attachment.facts } : {}),
  };
  await enqueue(item);
  const earlier = (await visitQueue(actor, visit.id)).filter(
    (i) => i.key !== item.key && !i.blocked && i.visit.at <= item.visit.at,
  );
  for (const before of earlier)
    if ((await syncItem(before, sendFile)).queued) return { queued: true };
  try {
    return await syncItem(item, sendFile);
  } catch (e) {
    // The page is still open with the entry, so it can be corrected there.
    await discard(item);
    throw e;
  }
}
export const visitQueue = async (actor, id) =>
  (await pendingFiles(actor))
    .filter((i) => i.visit?.id === id)
    .sort((a, b) => a.visit.at.localeCompare(b.visit.at));
