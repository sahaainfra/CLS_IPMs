import { grid } from "./boq.js";
import { versions } from "./documents.js";
import { reviewData } from "./review.js";
import { details } from "./home.js";
import { sheets } from "./sheets.js";
import { linesOf } from "./provision.js";
import { builder, readLines, breakdown, groups, scale } from "./analysis.js";
import { catalogue, lookup, sources } from "./sources.js";
import { workflow } from "../../platform/workflow/service.js";
import { inWords } from "../../../shared/rupees.js";
import { splitGst } from "../../../shared/gst.js";
import { wbsRefFor } from "../../../client/modules/est/wbsRef.js";
import { todayIST } from "../../../shared/today.js";

const identity = (r) => ({
  estimate: r.source_code,
  project: r.project_id,
  version: r.revision,
});
const money = (n) => (n == null ? null : n / 100);
const selling = (i) => (i ? scale(i.quantity, i.rate || 0, 1000) : 0);
function compare(g, r) {
  const [current, previous] = versions(g, r);
  if (!previous) return [];
  const refs = (v) => new Map(v.items.map((i) => [i.wbs_code || i.code, i]));
  const a = refs(previous),
    b = refs(current);
  return [...new Set([...a.keys(), ...b.keys()])].map((k) => {
    const x = a.get(k),
      y = b.get(k),
      i = y || x;
    return {
      wbs: i.wbs_code,
      code: i.code,
      title: i.title,
      before: previous.revision,
      after: r.revision,
      oldQty: (x?.quantity || 0) / 1000,
      quantity: (y?.quantity || 0) / 1000,
      oldRate: money(x?.rate),
      rate: money(y?.rate),
      delta: money(selling(y) - selling(x)),
    };
  });
}
export function estimateRows(g, key, r) {
  const id = identity(r);
  if (key === "estimate-register") {
    const d = details(g, r);
    const waiting =
      r.state === "SUBMITTED"
        ? workflow(g.deps).protocol(g.actor, {
            docType: "EST_ESTIMATE",
            docId: r.id,
          }).waitingWith
        : null;
    return [
      {
        ...id,
        items: d.itemCount,
        selling: money(r.selling_paise),
        margin: d.margin,
        status: d.label,
        owner: waiting?.names.join(", ") || r.owner,
      },
    ];
  }
  if (key === "version-comparison") return compare(g, r);
  if (key === "bid-summary" || key === "assumptions") {
    const v = reviewData(g, r);
    if (key === "assumptions")
      return ["assumptions", "inclusions", "exclusions"].flatMap((k) =>
        (k === "assumptions" ? v.assumptions : r.settings[k] || []).map(
          (note) => ({ ...id, kind: k, note }),
        ),
      );
    const { cost, net, gst, bid } = v.figures;
    return [
      {
        ...id,
        cost: money(cost),
        net: money(net),
        gst: money(gst),
        bid: money(bid),
        words: inWords(bid),
      },
    ];
  }
  const sections = grid(g, r, key === "cost-abstract").sections;
  if (key === "cost-abstract")
    return sections.map((s) => ({
      wbs: s.wbs,
      title: s.title,
      items: s.items.length,
      cost: money(s.cost),
      selling: money(s.selling),
    }));
  return sections
    .flatMap((s) => s.items.map((i) => ({ ...i, section: s.code })))
    .sort((a, b) => a.position - b.position)
    .flatMap((i) => {
      const base = {
        wbs: wbsRefFor(r.project_id, {
          section: i.section,
          code: i.code,
          wbs_code: i.wbs,
        }).code,
        code: i.code,
        title: i.title,
        unit: i.unit,
        quantity: i.quantity / 1000,
      };
      if (key === "priced-boq")
        return [{ ...base, rate: money(i.rate), amount: money(i.amount) }];
      if (key === "pricing-gaps")
        return i.rate == null || i.stale
          ? [
              {
                ...base,
                status: i.rate == null ? "Not priced" : "Out of date",
                analysis: i.analysis,
              },
            ]
          : [];
      return [
        {
          ...base,
          client: money(i.client),
          rate: money(i.rate),
          percent: i.percent,
          word: i.word || "Not priced",
          check: i.check ? "Check" : "—",
        },
      ];
    });
}
const addonNames = {
  utilities: "Water and electricity",
  overhead: "Overhead",
  profit: "Profit",
  insurance: "Insurance",
  contingency: "Contingency",
  escalation: "Escalation",
};
export function sheetRows(g, r) {
  const lines = readLines(g, r),
    { parts, extras, unit, direct } = breakdown(lines, r.settings);
  const code = r.source_code + " v" + r.revision;
  return [
    ...parts.flatMap((part) => [
      ...lines
        .filter(
          (l) =>
            (Object.hasOwn(groups, l.type) ? l.type : "OTHER") === part.type,
        )
        .map((l) => ({
          code,
          group: part.label,
          name: l.label,
          unit: l.unit,
          quantity: l.quantityMilli / 1000,
          waste: l.waste / 1000,
          rate: money(l.ratePaise),
          amount: money(l.amount),
          source: [l.source, l.region, l.month].filter(Boolean).join(" · "),
        })),
      { code, group: part.label, name: "Subtotal", amount: money(part.amount) },
    ]),
    { code, name: "Direct cost", amount: money(direct) },
    ...extras.map((x) => ({
      code,
      group: "Add-ons",
      name:
        (x.label ?? addonNames[x.key]) +
        " " +
        (x.pctMilli ?? r.settings[x.key] ?? 0) / 1000 +
        "%",
      amount: money(x.amount),
    })),
    {
      code,
      group: "Unit rate",
      name: r.title,
      unit: r.settings.unit || r.settings.basis?.split(" ")[1],
      quantity: 1,
      amount: money(unit),
    },
  ];
}
export function analysisRows(g, key, r) {
  const base = {
    code: r.source_code,
    project: r.project_id,
    title: r.title,
    rate: money(r.unit_paise),
  };
  if (key === "analysis-register")
    return [
      {
        ...base,
        version: r.revision,
        basis: r.settings.basis,
        day: r.basis_day,
        cost: money(r.direct_paise),
        status: r.state,
      },
    ];
  if (key === "rate-analysis") return sheetRows(g, r);
  const a = builder(
    { ...g, projects: g.projects.filter((p) => p.code === r.project_id) },
    r.id,
    {},
    "read",
  );
  const item = a.sor.find((s) => s.id === a.sorId);
  return [
    {
      ...base,
      edition: item ? item.edition + " " + item.year : "—",
      schedule: item?.code || "Not linked",
      indexed: money(a.indexed),
      percent: a.difference,
    },
  ];
}
export function rateImpact(g, analyses, estimates, to) {
  const latest = sources(g, { date: to }).rows;
  return analyses.flatMap((a) => {
    const original = readLines(g, a);
    const rates = catalogue(g, a.project_id, to);
    const ids = new Set(original.map((x) => x.rateId).filter(Boolean));
    return [...ids].flatMap((id) => {
      const old = original.find((l) => l.rateId === id);
      const rate = lookup(rates, {
        itemId: id,
        projectId: a.project_id,
        region: a.region,
        cityCode: a.settings.cityCode,
        date: to,
      });
      if (!rate) return [];
      const checked = latest.find(
        (x) => x.projectId === a.project_id && x.code === rate.code,
      );
      const next = checked?.current ?? rate.ratePaise;
      if (next === old.ratePaise) return [];
      const loaded =
        a.gst_treatment === "LOAD" && rate.gst
          ? splitGst(next, rate.gst, true).total
          : next;
      const recalc = breakdown(
        original.map((l) =>
          l.rateId !== id
            ? l
            : {
                ...l,
                amount: scale(
                  loaded,
                  l.quantityMilli * (100000 + l.waste),
                  100000000,
                ),
              },
        ),
        a.settings,
      );
      const before = breakdown(original, a.settings);
      const row = {
        project: a.project_id,
        name: old.label,
        code: a.source_code,
        oldRate: money(old.ratePaise),
        rate: money(next),
        delta: money(recalc.unit - before.unit),
      };
      const impacts = estimates.flatMap((e) => {
        const lines = linesOf(e).filter((l) => l.analysis_id === a.id);
        const amount = (l, base) =>
          scale(
            l.quantity_milli,
            scale(base, 100000 + (l.markup_milli || 0)),
            1000,
          );
        return lines.length
          ? [
              {
                ...row,
                estimate: e.source_code,
                impact: money(
                  lines.reduce(
                    (n, l) =>
                      n + amount(l, recalc.cost) - amount(l, before.cost),
                    0,
                  ),
                ),
              },
            ]
          : [];
      });
      return impacts.length ? impacts : [row];
    });
  });
}
export function takeoffRows(g, from, to) {
  return ["takeoff", "bbs"].flatMap((kind) =>
    sheets(g, kind, {}).rows.flatMap((s) => {
      const day = todayIST(s.updated_at);
      if (day < from || day > to) return [];
      const map = new Map();
      for (const l of s.lines) {
        const unit = l.unit || "kg",
          k = l.diameter || unit;
        const row = map.get(k) || {
          project: s.project_id,
          wbs: s.wbs,
          code: s.code,
          title: s.title,
          diameter: l.diameter,
          unit,
          quantity: 0,
          bars: 0,
          kg: 0,
        };
        row.quantity += l.quantityMilli || 0;
        row.bars += l.count || 0;
        row.kg += l.grams || 0;
        map.set(k, row);
      }
      return [...map.values()].map((r) => ({
        ...r,
        quantity: (r.diameter ? r.kg : r.quantity) / 1000,
        kg: r.kg / 1000,
      }));
    }),
  );
}
export function resourceRows(g, estimates, key) {
  const map = new Map(),
    cache = new Map();
  for (const r of estimates) {
    const project = r.project_id;
    for (const i of linesOf(r)) {
      if (i.rate_paise == null) continue;
      const pricing = JSON.parse(i.pricing || "{}");
      let lines = pricing.lines,
        basis = 1000;
      if (i.analysis_id) {
        if (!cache.has(i.analysis_id)) {
          const a = g.s.find("est_documents", i.analysis_id);
          if (!a || a.project_id !== project) continue;
          const rates = catalogue(g, project, a.basis_day);
          cache.set(a.id, {
            basis: JSON.parse(a.settings).basisMilli || 1000,
            lines: readLines(g, a).map((l) => ({
              ...l,
              meta: rates.find((x) => x.id === l.rateId),
            })),
          });
        }
        ({ lines, basis } = cache.get(i.analysis_id));
      }
      if (!lines?.length)
        lines = [
          {
            type: "OTHER",
            label: i.title,
            unit: i.unit,
            quantityMilli: 1000,
            ratePaise:
              pricing.cost ??
              scale(i.rate_paise, 100000, 100000 + (i.markup_milli || 0)),
          },
        ];
      for (const l of lines) {
        const type = l.type,
          meta = l.meta || {};
        if (
          key !== "resource-summary" &&
          type !==
            {
              "machine-hours": "EQUIPMENT",
              "labour-days": "LABOUR",
              "wage-rates": "LABOUR",
              "plant-concrete": "PLANT_CONCRETE",
              "material-gst": "MATERIAL",
            }[key]
        )
          continue;
        if (key === "wage-rates" && l.sourceKind !== "WAGE") continue;
        const hsn = l.hsn || "Not set",
          gst = l.gst;
        const supplier = meta.supplierState || meta.supplierStateCode;
        const local = !supplier || supplier === r.region;
        const id = JSON.stringify([
          project,
          type,
          l.label,
          l.unit,
          hsn,
          gst,
          local,
          l.ratePaise,
          l.rateId,
        ]);
        const row = map.get(id) || {
          project,
          name: l.label,
          kind: groups[type] || type,
          unit: l.unit,
          quantity: 0,
          rate: money(l.ratePaise),
          amount: 0,
          hsn,
          gst,
          local,
          taxable: 0,
          source: l.source,
          day: meta.effective,
          grade: meta.grade,
          plant: meta.code?.split("-" + meta.grade)[0],
        };
        const factor = l.quantityMilli * (100000 + (l.waste || 0));
        row.quantity += scale(i.quantity_milli, factor, basis * 100000);
        const amount = (price) =>
          scale(i.quantity_milli, scale(price, factor, 100000000), basis);
        row.taxable += amount(l.ratePaise);
        row.amount += amount(
          r.gst_treatment === "LOAD" ? (l.gross ?? l.ratePaise) : l.ratePaise,
        );
        map.set(id, row);
      }
    }
  }
  return [...map.values()].map((r) => {
    const values = {
      ...r,
      quantity: r.quantity / 1000,
      amount: money(r.amount),
    };
    if (key === "material-gst") {
      const split = r.gst == null ? null : splitGst(r.taxable, r.gst, r.local);
      Object.assign(values, {
        taxable: money(r.taxable),
        cgst: money(split?.cgst),
        sgst: money(split?.sgst),
        igst: money(split?.igst),
        total: money(split?.total),
      });
    }
    return values;
  });
}
