import { check, valid } from "../eng/validators.js";
import { linesOf, allocations } from "./provision.js";
import { scale, groups } from "./analysis.js";
import { taxBook } from "../mdm/tax.js";
import { setting } from "./settings.js";
import { allowed, integer } from "./sheets.js";
import { saveDraft } from "./boq.js";
import { bidPreview } from "../../../shared/estPages.js";
const sum = (rows, k) => rows.reduce((n, x) => n + x[k], 0);
export function costData(g, r, discount = 0) {
  const { s } = g,
    p = r.project_id,
    x = r.settings;
  const buckets = {
    ...Object.fromEntries(Object.values(groups).map((k) => [k, 0])),
    Subcontract: 0,
  };
  const exposure = { Steel: 0, Cement: 0 };
  const resources = s.all(
    "SELECT l.*,e.source_kind FROM est_resources l LEFT JOIN est_rate_sources e ON e.rate_id=l.rate_id AND e.deleted_at IS NULL WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL",
    s.c,
    p,
  );
  for (const i of linesOf(r)) {
    if (!i.rate_paise) continue;
    const pricing = JSON.parse(i.pricing || "{}");
    const cost =
      pricing.cost ??
      scale(i.rate_paise, 100000, 100000 + (i.markup_milli || 0));
    const amount = scale(cost, i.quantity_milli, 1000);
    const rows = i.analysis_id
      ? resources
          .filter((l) => l.analysis_id === i.analysis_id)
          .map((l) => ({
            label: l.label,
            type:
              l.resource_type ||
              {
                PLANT: "PLANT_CONCRETE",
                WAGE: "LABOUR",
                MACHINE: "EQUIPMENT",
                MACHINERY: "EQUIPMENT",
              }[l.source_kind] ||
              "MATERIAL",
            amount: l.amount_paise,
          }))
      : pricing.lines || [{ label: i.title, type: "OTHER", amount }];
    const total = sum(rows, "amount");
    let running = 0,
      used = 0;
    for (const l of rows) {
      running += l.amount;
      const next = total ? scale(amount, running, total) : 0;
      const label =
        groups[l.type] || (l.type === "SUBCONTRACT" ? "Subcontract" : "Other");
      buckets[label] += next - used;
      if (/steel|tmt|reinforcement/i.test(l.label))
        exposure.Steel += next - used;
      if (/cement/i.test(l.label)) exposure.Cement += next - used;
      used = next;
    }
  }
  if (x.baseline) {
    const rows = allocations(s, r),
      total = sum(rows, "amount_paise");
    for (const l of rows)
      buckets[l.category] = scale(x.baseline.direct, l.amount_paise, total);
  }
  const direct = Object.values(buckets).reduce((a, b) => a + b, 0);
  const indirects = (x.indirects || []).map((i) => ({
    ...i,
    amount: scale(i.months, i.monthly, 1),
  }));
  const risks = (x.risks || []).map((i) => ({
    ...i,
    expected: scale(i.impact, i.probability),
  }));
  const site = sum(indirects, "amount"),
    contingency = sum(risks, "expected");
  const escalation = x.escalationPaise ?? scale(direct, x.escalation || 0);
  const cost = direct + site + contingency + escalation,
    overhead = scale(cost, x.overhead || 0);
  const selling = r.selling_paise || 0,
    profit = selling - cost - overhead;
  const tax = taxBook(s, p, r.basis_day).current.get(x.gstCode);
  const gstMilli = tax && !tax.closed ? Math.round(tax.rate * 1000) : 0;
  const figures = bidPreview(cost, selling, discount, gstMilli);
  const { net, gst, bid } = figures;
  check(
    Number.isSafeInteger(cost) && Number.isSafeInteger(bid),
    422,
    "Check estimate totals",
  );
  if (!allowed(g, p, "estimate.cost")) return { selling: net, bid };
  const margin = net ? Math.round(((net - cost) / net) * 100000) : null;
  const target = x.marginTarget ?? setting(s, "est.margin.target")?.value;
  const waterfall = Object.entries({
    ...buckets,
    "Site overheads": site,
    Contingency: contingency,
    Escalation: escalation,
    "Total cost": cost,
    "Head office overhead": overhead,
    Profit: profit - figures.discount,
    "Selling price": net,
    GST: gst,
    "Bid value": bid,
  }).map(([label, amount]) => ({
    label,
    amount,
    percent: net ? Math.round((amount / net) * 1000) / 10 : 0,
  }));
  const sensitivity = Object.entries(exposure).flatMap(([material, amount]) =>
    [-10, -5, 5, 10].map((change) => ({
      material,
      change,
      amount,
      cost: cost + Math.round((amount * change) / 100),
    })),
  );
  return {
    ...figures,
    waterfall,
    direct,
    risks,
    indirects,
    site,
    contingency,
    escalation,
    profit,
    overhead,
    margin,
    target,
    sensitivity,
    profileVersion: x.profileVersion,
    profileCode: x.ohp?.code ?? null,
    reason: x.reason,
    comparison:
      target == null || margin == null
        ? "—"
        : margin >= target
          ? "Above target"
          : "Below target",
  };
}
export function saveCosts(g, r, b, key) {
  if (key === "terms") {
    check(
      valid(b.reason) &&
        integer(b.marginTarget, 0, 100000) &&
        integer(b.overhead, 0, 100000) &&
        integer(b.escalation, 0, 100000) &&
        ["CREDIT", "LOAD"].includes(b.gstTreatment),
    );
    if (b.gstTreatment !== r.gst_treatment)
      check(
        !linesOf(r).some(
          (i) =>
            i.analysis_id || JSON.parse(i.pricing || "{}").mode === "MANUAL",
        ),
        409,
        "Choose GST treatment before pricing components",
      );
    return saveDraft(g, r, {
      marginTarget: b.marginTarget,
      overhead: b.overhead,
      escalation: b.escalation,
      escalationPaise: null,
      reason: b.reason,
      gstTreatment: b.gstTreatment,
    });
  }
  check(Array.isArray(b.rows) && b.rows.length <= 200);
  const rows = b.rows.map((i) => {
    check(valid(i?.title), 422, "Enter a description");
    if (key === "risks") {
      check(
        valid(i.owner) &&
          integer(i.probability, 0, 100000) &&
          integer(i.impact, 0, 1e12),
        422,
        "Check owner, probability and impact",
      );
      return {
        title: i.title,
        owner: i.owner,
        probability: i.probability,
        impact: i.impact,
      };
    }
    check(
      integer(i.months, 1, 1200) && integer(i.monthly, 0, 1e11),
      422,
      "Check months and monthly cost",
    );
    return { title: i.title, months: i.months, monthly: i.monthly };
  });
  return saveDraft(g, r, { [key]: rows });
}
