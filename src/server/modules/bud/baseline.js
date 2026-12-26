import { list, activePack } from "../proj/commercial.js";
import { projectData } from "../proj/setup.js";
import { check } from "../eng/validators.js";
import {
  bySplit,
  total,
  fromEstimate,
  groups,
} from "../../../client/modules/bud/budgetSplit.js";
import { distribute } from "../../../client/modules/bud/saleByWbs.js";
import { withTax } from "../../../client/modules/proj/contractTerms.js";
export const codes = {
  MATERIAL: "MAT-OTH",
  PLANT_CONCRETE: "MAT-OTH",
  LABOUR: "LAB-SKL",
  EQUIPMENT: "PLT-HIRE",
  TRANSPORT: "PLT-HIRE",
  SUBCONTRACT: "SUB-CIV",
  OTHER: "MAT-OTH",
  OVERHEAD: "SOH-EST",
  CONTINGENCY: "SOH-EST",
  RESERVE: "HOH-ADMIN",
};
export function target(g) {
  const project = g.projects.find((p) => p.code === g.projectId);
  return project?.margin_target_bp != null
    ? project.margin_target_bp / 100
    : Number(
        g.s.one(
          "SELECT payload FROM est_settings WHERE code='est.margin.target' AND company_id=? AND deleted_at IS NULL",
          g.s.c,
        )?.payload ?? 5000,
      ) / 1000;
}
export function sources(g, pack, frozen = undefined) {
  const records = list(g, "proj_records");
  const versions = list(g, "proj_contract_versions").filter((v) =>
    records.some((r) => r.id === v.record_id && r.state === "APPROVED"),
  );
  const version =
    versions.find(
      (v) => v.record_id === pack?.source_id && v.vtype === "CONTRACT",
    ) ||
    versions.findLast((v) => v.vtype === "CONTRACT") ||
    versions.find((v) => v.record_id === pack?.source_id);
  const wbs = list(g, "proj_wbs");
  const imported = list(g, "proj_boq_items").filter(
    (r) => r.record_id === version?.record_id,
  );
  // A later work breakdown must not replace the native lines of a signed
  // baseline. Only switch source when its recorded IDs identify those lines.
  const native = list(g, "proj_boq_lines").filter(
    (l) => l.record_id === version?.record_id,
  );
  const nativeBaseline =
    frozen?.boq === version?.record_id &&
    native.some((l) => Object.hasOwn(frozen.itemsByLine, l.id));
  const lines = (imported.length && !nativeBaseline ? imported : native)
    .filter((l) => l.quantity_milli > 0)
    .map((l) => ({
      ...l,
      wbs_code: l.wbs_code || wbs.find((w) => w.id === l.wbs_id)?.code,
    }));
  return {
    version,
    lines,
    wbs,
    reference: records.find((r) => r.id === version?.record_id)?.reference,
  };
}
export function snapshot(g, pack) {
  const { version, lines } = sources(g, pack);
  const sections = new Map(
    list(g, "est_sections").map((s) => [s.id, s.estimate_id]),
  );
  const items = list(g, "est_items");
  const ids = new Set(
    items
      .filter((i) => lines.some((l) => l.wbs_code && l.wbs_code === i.wbs_code))
      .map((i) => sections.get(i.section_id)),
  );
  const id = version?.estimate_id || (ids.size === 1 ? [...ids][0] : null);
  const docs = list(g, "est_documents"),
    e = docs.find((r) => r.id === id && r.kind === "ESTIMATE");
  const settings = JSON.parse(e?.settings || "{}"),
    source = list(g, "est_rate_sources"),
    resources = list(g, "est_resources"),
    norms = list(g, "proj_boq_line_norms");
  const itemsByLine = {};
  const direct = [];
  for (const l of lines) {
    const i = items.find(
      (i) =>
        i.id === l.source_item_id ||
        (sections.get(i.section_id) === id && i.wbs_code === l.wbs_code),
    );
    const analysis = docs.find((a) => a.id === i?.analysis_id);
    const rows = (
      l.line_id
        ? norms.filter((n) => n.item_id === l.id)
        : resources.filter((n) => n.analysis_id === analysis?.id)
    ).map((n) => {
      const r = resources.find((r) => r.id === n.resource_id) || n;
      const src = source.find((s) => s.rate_id === r.rate_id);
      const category =
        r.resource_type ||
        {
          PLANT: "PLANT_CONCRETE",
          MACHINE: "EQUIPMENT",
          MACHINERY: "EQUIPMENT",
          WAGE: "LABOUR",
        }[src?.source_kind] ||
        "MATERIAL";
      direct.push({
        category,
        amount_paise: Math.round((n.amount_paise * l.quantity_milli) / 1000),
      });
      return {
        category,
        resource: n.label,
        unit: n.unit,
        quantity_milli: n.quantity_milli,
        waste: n.waste_pct_milli,
        rate_paise: n.rate_paise,
        gst_code: src?.gst_code,
        resourceId: r.id,
      };
    });
    const rate =
      analysis?.direct_paise ||
      JSON.parse(i?.pricing || "{}").cost ||
      i?.rate_paise ||
      l.rate_paise;
    if (!rows.length)
      direct.push({
        category: "OTHER",
        amount_paise: Math.round((rate * l.quantity_milli) / 1000),
      });
    itemsByLine[l.id] = {
      rows,
      rate,
      title: l.title || i?.title || l.item_title,
    };
  }
  const site = (settings.indirects || []).reduce(
      (n, i) => n + i.months * i.monthly,
      0,
    ),
    risk = (settings.risks || []).reduce(
      (n, i) => n + Math.round((i.impact * i.probability) / 100000),
      0,
    ),
    base = settings.baseline?.direct ?? total(direct),
    reserve =
      settings.escalationPaise ??
      Math.round((base * (settings.escalation || 0)) / 100000),
    cost = base + site + risk + reserve,
    ho = Math.round((cost * (settings.overhead || 0)) / 100000);
  return {
    id: e?.id,
    estimate: e?.doc_no,
    revision: e?.revision,
    boq: version?.record_id,
    itemsByLine,
    build: {
      ...bySplit(direct),
      "Site overheads": site,
      Contingency: risk,
      Escalation: reserve,
      "Total cost": cost,
      "Head office overhead": ho,
      Profit: (e?.selling_paise ?? cost + ho) - cost - ho,
      "Selling price": e?.selling_paise ?? 0,
    },
  };
}
export function preview(g, b) {
  const rates = b.rates ?? [];
  check(
    Array.isArray(rates) &&
      rates.every(
        (r) =>
          r &&
          Object.hasOwn(groups, r.type) &&
          typeof r.description === "string" &&
          Number.isSafeInteger(r.rate) &&
          r.rate > 0,
      ),
    422,
    "Check rates in paise",
  );
  const p = projectData(g),
    pack = activePack(g),
    frozen = JSON.parse(pack?.budget_snapshot || "null"),
    src = sources(g, pack, frozen),
    { version, wbs } = src;
  const snap = frozen || snapshot(g, pack);
  const issues = [],
    lines = [],
    unrated = [];
  const budgets = list(g, "bud_documents").filter((d) => d.kind === "BUDGET");
  const existing =
    budgets.find((d) => d.state === "APPROVED") ||
    budgets.find((d) => ["SUBMITTED", "DRAFT", "RETURNED"].includes(d.state));
  if (existing)
    issues.push({
      code: "EXISTS",
      message: "Open " + existing.reference,
      id: existing.id,
      canRevise:
        existing.state === "APPROVED" &&
        !budgets.some((d) =>
          ["SUBMITTED", "DRAFT", "RETURNED"].includes(d.state),
        ),
    });
  if (p?.approval !== "APPROVED" || pack?.state !== "APPROVED")
    issues.push({ code: "PACK", message: "Approve the commercial baseline" });
  if (!version || !src.lines.length || snap.boq !== version.record_id)
    issues.push({ code: "BOQ", message: "Approve the baseline BOQ" });
  const mappings = list(g, "proj_boq_allocations"),
    items = list(g, "mdm_items");
  function add(l) {
    const item = items.find(
      (i) =>
        i.id === l.item_id || i.code === l.item_code || i.name === l.resource,
    );
    const rate =
      l.rate_paise ||
      rates.find((r) => r.type === l.category && r.description === l.resource)
        ?.rate ||
      0;
    if (
      !rate &&
      !unrated.some(
        (r) => r.resource === l.resource && r.category === l.category,
      )
    )
      unrated.push(l);
    const amount = Math.round((l.quantity_milli * (rate || 0)) / 1000);
    check(Number.isSafeInteger(amount), 422, "Amount outside supported range");
    lines.push({
      ...l,
      item_id: item?.id ?? null,
      gst_code: item?.gst_code || l.gst_code || null,
      rate_paise: rate,
      amount_paise: amount,
      generated_paise: amount,
      cost_code: l.cost_code || codes[l.category],
    });
  }
  let mapped = 0,
    normCount = 0;
  for (const l of src.lines) {
    const entry = snap.itemsByLine[l.id];
    if (!entry) {
      issues.push({
        code: "BOQ",
        message: "Refresh the baseline for this BOQ",
      });
      continue;
    }
    let nodes = mappings
      .filter((m) => m.line_id === (l.line_id || l.id))
      .map((m) => ({
        ...m,
        wbs_code: wbs.find((w) => w.id === m.wbs_id)?.code,
      }));
    if (!nodes.length && wbs.some((w) => w.code === l.wbs_code))
      nodes = [{ share_bp: 10000, wbs_code: l.wbs_code }];
    if (
      !nodes.length ||
      nodes.some((m) => !m.wbs_code) ||
      nodes.reduce((s, m) => s + m.share_bp, 0) !== 10000
    ) {
      issues.push({
        code: "UNMAPPED",
        message: "Map " + (entry.title || l.id),
      });
      continue;
    }
    mapped++;
    const weights = nodes.map((m) => m.share_bp),
      sales = distribute(
        Math.round((l.rate_paise * l.quantity_milli) / 1000),
        weights,
      );
    if (entry.rows.length) normCount++;
    const rows = entry.rows.length
      ? entry.rows
      : [
          {
            category: "OTHER",
            resource: entry.title || l.wbs_code,
            unit: l.unit,
            quantity_milli: 1000,
            rate_paise: entry.rate,
          },
        ];
    rows.forEach((r, j) => {
      const qty = distribute(
        Math.round(
          ((l.quantity_milli * r.quantity_milli) / 1000) *
            (1 + (r.waste || 0) / 100000),
        ),
        weights,
      );
      nodes.forEach((n, i) =>
        add({
          ...r,
          wbs_code: n.wbs_code,
          quantity_milli: qty[i],
          sale_paise: j ? 0 : sales[i],
          boqTitle: entry.title,
          boqQuantity: l.quantity_milli,
        }),
      );
    });
  }
  for (const l of snap.additional || []) add(l);
  for (const [category, k] of [
    ["OVERHEAD", "Site overheads"],
    ["CONTINGENCY", "Contingency"],
    ["RESERVE", "Escalation"],
  ])
    if (snap.build[k])
      add({
        category,
        resource: k,
        quantity_milli: 1000,
        rate_paise: snap.build[k],
        unit: "lot",
      });
  const payload = {
    pack: pack?.reference,
    packId: pack?.id,
    approved: pack?.updated_at,
    boq: version?.record_id,
    version: src.reference,
    type: version?.vtype,
    estimate: snap.estimate,
    estimateId: snap.id,
    estimateRevision: snap.revision,
    start: p?.contract.start,
    end: p?.contract.completion,
    salePaise: p?.contract.valuePaise || 0,
    withGst: p ? withTax(p.contract) : null,
    targetPct: target(g),
    overhead: snap.build["Head office overhead"],
    taxDay: snap.taxDay,
    boqItems: src.lines.map((l) => ({
      title: snap.itemsByLine[l.id]?.title || l.wbs_code,
      code: l.wbs_code,
      quantity: l.quantity_milli,
      unit: l.unit,
      rate: l.rate_paise,
    })),
  };
  return {
    ...payload,
    issues,
    unrated,
    lines,
    split: bySplit(lines),
    payload,
    mapped,
    normCount,
    count: src.lines.length,
    nodes: wbs.length,
    total: total(lines),
    baseline: snap.build["Total cost"],
    fromEstimate: fromEstimate(snap.build, { lines, ...payload }),
  };
}
