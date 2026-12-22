import { check } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
export const view = "est.estimate.view";
export const cost = "est.estimate.cost";
export const analysisView = "mdm.analyse.view";
export const categories = [
  "Materials",
  "Labour",
  "Machinery",
  "Plant concrete",
  "Other",
];
export const pathFor = (r) =>
  r.kind === "ANALYSIS" ? "/admin/rate-analyses" : "/est/estimate";
export const linkFor = (r) =>
  pathFor(r) + "?" + new URLSearchParams({ project: r.project_id, id: r.id });

export function track(s, r) {
  if (r.state === "RELEASED" || r.settings?.supporting) return;
  s.assign(
    r.id,
    r.owner_id,
    r.project_id,
    "est",
    r.source_code,
    r.title || "Machine rate review",
    r.due_on,
    linkFor(r),
    r.kind === "ANALYSIS" ? analysisView : view,
  );
}
export const linesOf = (r) => r.sections.flatMap((s) => s.items);
export const subtotal = (rows) =>
  rows.reduce(
    (n, i) => n + Math.round((i.quantity_milli * (i.rate_paise ?? 0)) / 1000),
    0,
  );
export function allocations(s, r) {
  return s.all(
    "SELECT * FROM est_cost_allocations WHERE company_id=? AND project_id=? AND estimate_id=? AND deleted_at IS NULL",
    s.c,
    r.project_id,
    r.id,
  );
}
// Split the priced BOQ subtotal. The final bucket absorbs rounding paise.
export function allocate(
  { s, actor },
  r,
  weights,
  amount = subtotal(linesOf(r)),
) {
  check(
    can(actor, "est.estimate.edit", { projectId: r.project_id }),
    403,
    "Cannot allocate costs",
  );
  const total = weights.reduce((a, b) => a + b, 0);
  check(
    r.kind === "ESTIMATE" &&
      total > 0 &&
      weights.length === categories.length &&
      weights.every((n) => Number.isSafeInteger(n) && n >= 0),
  );
  const prior = allocations(s, r);
  let used = 0,
    cumulative = 0;
  categories.forEach((category, i) => {
    cumulative += weights[i];
    const next = Math.round(amount * (cumulative / total));
    const old = prior.find((o) => o.category === category);
    if (old?.amount_paise !== next - used)
      s.save(
        "est_cost_allocations",
        {
          project_id: r.project_id,
          estimate_id: r.id,
          category,
          amount_paise: next - used,
        },
        old,
      );
    used = next;
  });
}
