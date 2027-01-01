import { termLabels, termText } from "../../../shared/workOrders.js";
import { releaseType, workOrderType } from "../../../shared/subcontracts.js";
import { ppeTerms } from "../../../shared/hsePpe.js";
import { check } from "../eng/validators.js";
import { note } from "../proc/workRfqs.js";
import { settingOf } from "./values.js";
import { tdsOf } from "./taxLines.js";
import { whole } from "./workBudget.js";

export function comparison(g, id) {
  if (!id) return null;
  const c = g.s.find("proc_comparisons", id);
  check(
    c?.project_id === g.projectId && c.work_choice && c.state === "APPROVED",
    422,
    "Choose an approved work comparison",
  );
  const rfq = g.s.find("proc_rfqs", c.rfq_id);
  return {
    id,
    reference: c.reference,
    ...JSON.parse(c.work_choice).snapshot,
    scope: JSON.parse(rfq.work_scope),
  };
}
export function standards(g, contract) {
  const setting = (k) => settingOf(g.s, g.projectId, "ctr." + k);
  return {
    retentionBp: setting("retention_pct"),
    retentionRule: contract?.retention_release?.startsWith("Half")
      ? "Half at completion, half after defects"
      : "After the defects period",
    securityBp: 0,
    advanceBp: 0,
    machineryAdvanceBp: 0,
    materialAdvanceBp: 0,
    defectsFrom: "Completion certificate",
    extensionMonths: 0,
    advanceRecoveryBp: setting("advance_recovery_pct"),
    guarantee: "",
    paymentDays: setting("payment_days"),
    ldBp:
      (contract?.ld_bp || 0) * (/a day/i.test(contract?.ld_summary) ? 7 : 1),
    ldCapBp: contract?.ld_cap_bp || 0,
    toleranceBp: setting("measure_tolerance_pct"),
    defectsMonths: contract?.dlp_months || 0,
    clauses:
      "Work to the approved drawings and scope. Follow site safety rules. Rectify defects within the agreed period.",
    penalties: "",
    ppeIssue: "",
  };
}
export function termsFor(defaults, c) {
  const base = { ...defaults };
  for (const k of ["retentionBp", "advanceBp", "paymentDays"])
    if (c?.scope[k]) base[k] = c.scope[k];
  return base;
}
export function tax(g, f, day) {
  const { s, projectId: p } = g,
    tds = tdsOf(s, p, f, day);
  const site = s.one(
    "SELECT st.name FROM proj_projects p JOIN core_states st ON (st.company_id IS NULL OR st.company_id=p.company_id) AND st.code=p.state_code WHERE p.company_id=? AND p.code=?",
    s.c,
    p,
  );
  const gst = f.gst_status === "REGISTERED",
    local = site?.name === f.gst_state;
  return {
    tdsSection: tds.section,
    tdsBp: tds.rateBp,
    gstMode: gst
      ? settingOf(s, p, "ctr.tax.gst_reverse_charge")
        ? "REVERSE"
        : "FORWARD"
      : "NONE",
    gstBp: gst ? settingOf(s, p, "ctr.tax.gst_rate_bp") : 0,
    gstSplit: !gst ? "None" : local ? "CGST and SGST" : "IGST",
  };
}
export function termsOf(defaults, base, input, reason) {
  const t = {};
  for (const [k, v] of Object.entries(base)) {
    const n = input?.[k] ?? v;
    t[k] =
      typeof v === "string"
        ? note(n)
        : whole(n, k.endsWith("Bp") ? 10000 : 100000);
  }
  check(!t.ppeIssue || Object.hasOwn(ppeTerms, t.ppeIssue), 422, "Choose what the order says about PPE");
  const diff = (other) =>
    Object.keys(t)
      // An order from before the PPE term says nothing about it.
      .filter((k) => t[k] !== (other[k] ?? (k === "ppeIssue" ? "" : undefined)))
      .map((k) => termLabels[k] + " · " + termText(k, t[k]));
  check(["Completion certificate","Client taking over"].includes(t.defectsFrom??"Completion certificate") && (t.extensionMonths??0) <=120 && (t.defectsMonths??0)<=600,422,"Check the defects period");
  const changes = diff(base);
  check(!changes.length || reason, 422, "Give a reason for changing the terms");
  return { terms: t, differences: diff(defaults), changes };
}
export function routeFor(c, party, items, details) {
  if (!c) return { route: workOrderType, why: "Negotiated order" };
  const q = new Map();
  let reason =
    party !== c.chosenId ? "Different subcontractor" : details.changes[0];
  for (const l of items) {
    const row = c.lines.find(
      (r) => r.id === l.comparisonLineId && r.boqLineId === l.boqLineId,
    );
    const qty = (q.get(l.comparisonLineId) || 0) + l.quantityMilli;
    q.set(l.comparisonLineId, qty);
    if (
      !row ||
      l.ratePaise > row.pick.ratePaise ||
      qty > row.quantityMilli ||
      row.budgetLineId !== l.budgetLineId ||
      row.description !== l.description ||
      l.milestones.length
    )
      reason ||= "Different item, rate, quantity or milestones";
  }
  if (
    details.freeIssue.length ||
    details.chargeable.length ||
    details.machines.length
  )
    reason ||= "Materials or machine hire added";
  return reason
    ? { route: workOrderType, why: "Beyond " + c.reference + " · " + reason }
    : { route: releaseType, why: "Within " + c.reference };
}
