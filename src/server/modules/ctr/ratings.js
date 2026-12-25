import { evidence } from "./ratingEvidence.js";
import { subcontractorView } from "../../../shared/subcontracts.js";
import { check } from "../eng/validators.js";
import { today, atomic } from "../updates/store.js";
import { ctrScope } from "./service.js";
import { settingOf, ctrOption } from "./values.js";
export const dashboardFlag = "ff.ctr.p1704",
  runRight = "ctr.rating.run";
export const band = (score) =>
  score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";
export function history(s, projectId, id) {
  if (!ctrOption(s, projectId, "ctr.opt.sub_rating")) return [];
  const records = s.all(
    "SELECT * FROM ctr_sub_ratings WHERE company_id=? AND project_id=? AND subcontractor_id=? AND deleted_at IS NULL ORDER BY period DESC,run_no DESC",
    s.c,
    projectId,
    id,
  );
  return records.map((r) => ({
    id: r.id,
    remarks: s.all(
      "SELECT remark,created_at FROM ctr_rating_remarks WHERE company_id=? AND project_id=? AND rating_id=? AND deleted_at IS NULL ORDER BY created_at",
      s.c,
      projectId,
      r.id,
    ),
    period: r.period,
    run: r.run_no,
    score: r.score_bp / 100,
    band: band(r.score_bp / 100),
    components: JSON.parse(r.components),
    weights: JSON.parse(r.weights),
    reason: r.reason,
  }));
}
function firm(s, projectId, id) {
  check(
    typeof id === "string" &&
      s.one(
        "SELECT 1 FROM ctr_subcontractors r WHERE company_id=? AND id=? AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(r.projects) WHERE value=?)",
        s.c,
        id,
        projectId,
      ),
    404,
    "Subcontractor unavailable",
  );
}
export function ratings(deps, actor, { projectId, subcontractorId }) {
  const { s } = ctrScope(
    deps,
    actor,
    projectId,
    subcontractorView,
    dashboardFlag,
  );
  firm(s, projectId, subcontractorId);
  return { rows: history(s, projectId, subcontractorId) };
}
export function runRatings(deps, actor, b = {}) {
  const { projectId, period, entries } = b;
  const { s } = ctrScope(deps, actor, projectId, runRight, dashboardFlag);
  check(
    ctrOption(s, projectId, "ctr.opt.sub_rating"),
    409,
    "Monthly rating disabled",
  );
  check(
    typeof period === "string" &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(period) &&
      period < today(deps).slice(0, 7),
    422,
    "Choose a finished month",
  );
  check(
    Array.isArray(entries) &&
      entries.length &&
      new Set(entries.map((e) => e?.subcontractorId)).size === entries.length,
    422,
    "Supply one assessment per subcontractor",
  );
  const weights = settingOf(s, projectId, "ctr.sub.rating_weights");
  const reason = typeof b.reason === "string" ? b.reason.trim() : "";
  return atomic(deps.db, () => ({
    rows: entries.map((entry) => {
      const id = entry?.subcontractorId;
      firm(s, projectId, id);
      const automatic =
        entry.progress == null ? evidence(s, projectId, id, period) : null;
      const components = automatic ? { evidence: automatic } : {};
      let points = 0;
      for (const [key, weight] of Object.entries(weights)) {
        const n =
          key === "progress" && automatic ? automatic.progress : entry[key];
        check(Number.isFinite(n) && n >= 0 && n <= 100, 422, "Check " + key);
        components[key] = n;
        points += n * weight;
      }
      const old = history(s, projectId, id);
      const run = (old.find((r) => r.period === period)?.run ?? 0) + 1;
      check(run === 1 || reason, 422, "Explain the correction");
      s.save("ctr_sub_ratings", {
        project_id: projectId,
        subcontractor_id: id,
        period,
        run_no: run,
        components: JSON.stringify(components),
        weights: JSON.stringify(weights),
        score_bp: Math.round(points),
        reason,
      });
      const previous = new Date(Date.parse(period + "-01") - 86400000)
        .toISOString()
        .slice(0, 7);
      const result = history(s, projectId, id).find((r) => r.period === period);
      const reviewClass =
        result.band === "D" &&
        old.find((r) => r.period === previous)?.band === "D";
      if (reviewClass)
        s.assign(
          "ctr:rating:" + projectId + ":" + id + ":" + period,
          actor.userId,
          projectId,
          "ctr",
          "Review subcontractor class",
          period + " · Two consecutive D ratings",
          today(deps),
          "/ctr/subcontractors/" + id + "/dashboard?project=" + projectId,
          runRight,
        );
      return {
        ...result,
        subcontractorId: id,
        reviewClass,
      };
    }),
  }));
}
export const remarkRight = "ctr.rating.remark";
export function remark(deps, actor, id, { projectId, remark }) {
  const { s } = ctrScope(deps, actor, projectId, remarkRight, dashboardFlag);
  check(
    ctrOption(s, projectId, "ctr.opt.sub_rating") &&
      s.find("ctr_sub_ratings", id)?.project_id === projectId,
    404,
    "Rating unavailable",
  );
  check(
    typeof remark === "string" && remark.trim() && remark.length <= 1000,
    422,
    "Enter a remark of up to 1000 characters",
  );
  return {
    id: s.save("ctr_rating_remarks", {
      project_id: projectId,
      rating_id: id,
      remark: remark.trim(),
    }),
  };
}
