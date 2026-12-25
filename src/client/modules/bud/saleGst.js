import { withGst, percent, distribute } from "./saleByWbs.js";
export function saleWithGst(value, terms) {
  const pct = terms?.gstPct;
  if (!Number.isFinite(pct))
    return {
      withGst: null,
      gst: null,
      hint: "Set GST in Project Setup, Payment terms",
    };
  const amount = withGst(value, pct);
  return {
    withGst: amount,
    gst: amount - value,
    gstPct: pct,
    tds: Math.round((value * (terms.tdsPct || 0)) / 100),
  };
}
export function inputCredit(lines, items, rates = {}) {
  const byCode = {};
  let master = 0,
    defaults = 0;
  const rows = lines.map((l) => {
    const item =
      items.find(
        (x) =>
          (l.item_id && x.id === l.item_id) ||
          (x.code === l.item_code && l.item_code),
      ) || items.find((x) => x.name === l.resource);
    const code =
      l.gst_code ||
      item?.gst_code ||
      (["MATERIAL", "EQUIPMENT", "TRANSPORT", "SUBCONTRACT", "OTHER"].includes(
        l.category,
      )
        ? "GST18"
        : l.category === "PLANT_CONCRETE"
          ? "GST12"
          : "GST0");
    const rate =
      /diesel/i.test(l.resource) || item?.credit === false
        ? 0
        : (item?.rate ?? rates[code] ?? 0);
    const credit = Math.round(
      ((l.quantity_milli && l.rate_paise
        ? Math.round((l.quantity_milli * l.rate_paise) / 1000)
        : l.amount_paise) *
        rate) /
        100,
    );
    byCode[code] = (byCode[code] || 0) + credit;
    if (item) master += credit;
    else defaults += credit;
    return {
      code,
      credit,
      rate,
      source: item ? "from Item Master" : "default rate",
    };
  });
  return { master, defaults, byCode, total: master + defaults, rows };
}
export const netGst = (output, input) =>
  output == null ? null : output - input;
export function marginWaterfall(budget, margin, terms, hoShare) {
  const sale = margin.salePaise,
    amount = sale - margin.direct - margin.overheads - margin.contingency,
    after = amount - margin.reserve;
  const ho = hoShare ?? budget.overhead ?? 0;
  return {
    ...saleWithGst(sale, terms),
    marginPaise: amount,
    afterReservePaise: after,
    ho,
    planned: hoShare == null,
    afterOffice: after - ho,
    afterOfficePct: percent(after - ho, sale),
  };
}
export function whatIf(lines, changes) {
  return lines.reduce((n, l) => {
    const key =
      l.category === "LABOUR"
        ? "Labour"
        : l.category === "PLANT_CONCRETE"
          ? "Concrete"
          : l.category === "MATERIAL" && /tmt|reinforcement/i.test(l.resource)
            ? "Steel"
            : /cement/i.test(l.resource)
              ? "Cement"
              : /diesel/i.test(l.resource)
                ? "Diesel"
                : "";
    return (
      n +
      Math.round(
        (l.amount_paise * Math.min(10, Math.max(-10, changes[key] || 0))) / 100,
      )
    );
  }, 0);
}
export function billingMargins(parts, stages, m) {
  if (!parts.length) return [];
  const costs = parts.map(() => 0);
  for (const l of m.lines) {
    const part =
      l.billing_part ||
      stages.find((s) => s.wbs && l.wbs_code?.startsWith(s.wbs))?.part;
    const i = parts.findIndex((p) => p.name === part);
    if (i >= 0 && !["CONTINGENCY", "OVERHEAD", "RESERVE"].includes(l.category))
      costs[i] += l.amount_paise;
  }
  const assigned = costs.reduce((a, b) => a + b, 0);
  const rest = distribute(
    m.direct - assigned,
    parts.map((p) => p.amount_paise),
  );
  const direct = costs.map((c, i) => c + rest[i]);
  const extras = distribute(
    m.contingency + m.overheads,
    m.direct ? direct : parts.map((p) => p.amount_paise),
  );
  return parts.map(({ name, basis, amount_paise: sale }, i) => {
    const cost = direct[i] + extras[i],
      margin = sale - cost;
    return { name, basis, sale, cost, margin, pct: percent(margin, sale) };
  });
}
