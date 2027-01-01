import { evidence } from "./ratingEvidence.js";
import { subcontractorView } from "../../../shared/subcontracts.js";
import { check } from "../eng/validators.js";
import { today, atomic } from "../updates/store.js";
import { ctrScope, chooseProject } from "./service.js";
import { settingOf, ctrOption } from "./values.js";
import { isEnabled } from "../core/flags.js";
import { qualityScore } from "../core/qualityAudit.js";
export const dashboardFlag = "ff.ctr.p1704",
  runRight = "ctr.rating.run";
export const band = (score) =>
  score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";
function monthOffset(period, months) {
  const start = new Date(period + "-01T00:00:00Z");
  start.setUTCMonth(start.getUTCMonth() + months);
  return start.toISOString().slice(0, 7);
}

export function recentRatings(records, day) {
  const current = day.slice(0, 7);
  const first = monthOffset(current, -6);
  return records.filter(
    (r, i) =>
      r.period >= first &&
      r.period < current &&
      records[i - 1]?.period !== r.period,
  );
}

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
export function pendingInputs(s, projectId, id) {
  return s
    .all(
      `SELECT i.period,i.components FROM ctr_rating_inputs i
 WHERE i.company_id=? AND i.project_id=? AND i.subcontractor_id=? AND i.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM ctr_sub_ratings r WHERE r.company_id=i.company_id AND r.project_id=i.project_id AND r.subcontractor_id=i.subcontractor_id AND r.period=i.period AND r.deleted_at IS NULL)
 ORDER BY i.period DESC`,
      s.c,
      projectId,
      id,
    )
    .map((r) => ({ period: r.period, ...JSON.parse(r.components) }));
}
function ratingScope(deps, actor, projectId, period) {
  const { s } = ctrScope(deps, actor, projectId, runRight, dashboardFlag);
  check(
    ctrOption(s, projectId, "ctr.opt.sub_rating"),
    409,
    "Monthly rating disabled",
  );
  check(
    typeof period === "string" &&
      /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(period) &&
      period < today(deps).slice(0, 7),
    422,
    "Choose a finished month",
  );
  return s;
}
export function saveAssessment(deps, actor, b = {}) {
  const { projectId, period, subcontractorId: id } = b;
  const s = ratingScope(deps, actor, projectId, period);
  firm(s, projectId, id);
  check(
    !history(s, projectId, id).some((r) => r.period === period),
    409,
    "Use a correction with a reason for a rated month",
  );
  const components = {};
  for (const key of ["progress", "quality", "safety", "compliance"]) {
    if (key === "progress" && b[key] == null) continue;
    check(
      Number.isFinite(b[key]) && b[key] >= 0 && b[key] <= 100,
      422,
      "Check " + key,
    );
    components[key] = b[key];
  }
  const old = s.one(
    "SELECT * FROM ctr_rating_inputs WHERE company_id=? AND project_id=? AND period=? AND subcontractor_id=? AND deleted_at IS NULL",
    s.c,
    projectId,
    period,
    id,
  );
  const key = s.save(
    "ctr_rating_inputs",
    {
      project_id: projectId,
      period,
      subcontractor_id: id,
      components: JSON.stringify(components),
    },
    old,
  );
  return { id: key, period, subcontractorId: id, components };
}
// Process only projects where the acting manager can run ratings. Never
// overwrite an existing month or award points where evidence is absent.
function runMonth(deps, actor, { projectId, period }) {
  const projects = projectId
    ? [projectId]
    : chooseProject(deps, actor, undefined, runRight).projects.map(
        (p) => p.code,
      );
  const rows = [],
    pending = [],
    alreadyRated = [],
    disabled = [];
  for (const project of projects) {
    const { s } = ctrScope(deps, actor, project, runRight, dashboardFlag);
    if (!projectId && !ctrOption(s, project, "ctr.opt.sub_rating")) {
      disabled.push(project);
      continue;
    }
    ratingScope(deps, actor, project, period);
    const candidates = s.all(
      `SELECT f.id,f.reference,i.components,
 EXISTS(SELECT 1 FROM ctr_sub_ratings r WHERE r.company_id=f.company_id AND r.project_id=? AND r.subcontractor_id=f.id AND r.period=? AND r.deleted_at IS NULL) AS rated
 FROM ctr_subcontractors f LEFT JOIN ctr_rating_inputs i ON i.company_id=f.company_id AND i.project_id=? AND i.subcontractor_id=f.id AND i.period=? AND i.deleted_at IS NULL
 WHERE f.company_id=? AND f.deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(f.projects) WHERE value=?)
 AND (i.id IS NOT NULL OR EXISTS(SELECT 1 FROM ctr_work_orders o WHERE o.company_id=f.company_id AND o.project_id=? AND o.subcontractor_id=f.id AND o.state IN ('APPROVED','ISSUED','CLOSED') AND o.deleted_at IS NULL AND substr(o.ordered_on,1,7)<=? AND (o.closed_on IS NULL OR substr(o.closed_on,1,7)>=?))) ORDER BY f.reference`,
      project,
      period,
      project,
      period,
      s.c,
      project,
      project,
      period,
      period,
    );
    const entries = [];
    for (const item of candidates) {
      const ref = {
        projectId: project,
        subcontractorId: item.id,
        reference: item.reference,
      };
      if (item.rated) {
        alreadyRated.push(ref);
        continue;
      }
      if (!item.components) {
        pending.push({ ...ref, missing: "assessment" });
        continue;
      }
      const fields = JSON.parse(item.components);
      if (
        fields.progress == null &&
        evidence(s, project, item.id, period).progress == null
      ) {
        pending.push({ ...ref, missing: "progress" });
        continue;
      }
      entries.push({ ...fields, subcontractorId: item.id });
    }
    if (entries.length)
      rows.push(
        ...rateEntries(deps, actor, { projectId: project, period, entries })
          .rows,
      );
  }
  return { rows, pending, alreadyRated, disabled };
}
export function runRatings(deps, actor, b = {}) {
  if (b.entries === undefined)
    return atomic(deps.db, () => runMonth(deps, actor, b));
  return rateEntries(deps, actor, b);
}
function rateEntries(deps, actor, b) {
  const { projectId, period, entries } = b;
  const s = ratingScope(deps, actor, projectId, period);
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
      const old = history(s, projectId, id);
      const run = (old.find((r) => r.period === period)?.run ?? 0) + 1;
      const automatic =
        entry.progress == null ? evidence(s, projectId, id, period) : null;
      const components = automatic ? { evidence: automatic } : {};
      // The audit of the month gives the quality part of its first rating, and the
      // rating keeps its number. A correction with its reason says its own figure.
      const audit = run === 1 ? qualityScore(s, projectId, id, period) : null;
      if (audit) components.qualityAudit = audit;
      let points = 0;
      for (const [key, weight] of Object.entries(weights)) {
        const n =
          key === "progress" && automatic
            ? automatic.progress
            : key === "quality" && audit
              ? audit.score
              : entry[key];
        check(Number.isFinite(n) && n >= 0 && n <= 100, 422, "Check " + key);
        components[key] = n;
        points += n * weight;
      }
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
      const updated = history(s, projectId, id);
      const result = updated.find((r) => r.period === period);
      const isD = (records, month) =>
        records.find((r) => r.period === month)?.band === "D";
      let reviewClass = false;
      // A correction can create or invalidate either adjacent pair.
      for (const end of [period, monthOffset(period, 1)]) {
        const start = monthOffset(end, -1);
        const paired = (records) => isD(records, start) && isD(records, end);
        const key = "ctr:rating:" + projectId + ":" + id + ":" + end;
        if (!paired(updated)) {
          if (paired(old)) s.finish(key);
          continue;
        }
        reviewClass = true;
        if (paired(old)) continue;
        const prior = s.find("ui_work_items", key);
        if (prior?.completed_at)
          s.save("ui_work_items", { completed_at: null }, prior);
        s.assign(
          key,
          actor.userId,
          projectId,
          "ctr",
          "Review subcontractor class",
          end + " · Two consecutive D ratings",
          today(deps),
          "/ctr/subcontractors/" + id + "/dashboard?project=" + projectId,
          runRight,
        );
      }
      return {
        ...result,
        projectId,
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
// A closed order gets its last rating: the month before the closing. The
// points come from the assessment that is already there. Without one, the
// Commercial Manager is asked for it; nobody's points are made up.
export function finalRating(g) {
  const { deps, s, projectId, day } = g,
    id = g.o.subcontractor_id;
  if (
    !isEnabled(deps.db, dashboardFlag, deps.config.mode, s.c) ||
    !ctrOption(s, projectId, "ctr.opt.sub_rating")
  )
    return "";
  const period = monthOffset(day.slice(0, 7), -1),
    done = history(s, projectId, id).find((r) => r.period === period);
  if (done) return "Rated " + done.score.toFixed(2) + " · " + done.band;
  const who = s.person(s.role("COMMGR", projectId)?.id),
    input = pendingInputs(s, projectId, id).find((r) => r.period === period);
  if (!who) return "Waiting for the assessment";
  if (
    input &&
    (input.progress != null || evidence(s, projectId, id, period).progress != null)
  ) {
    const fields = { ...input };
    delete fields.period;
    const [row] = rateEntries(deps, who, {
      projectId,
      period,
      entries: [{ ...fields, subcontractorId: id }],
    }).rows;
    return "Rated " + row.score.toFixed(2) + " · " + row.band;
  }
  s.assign(
    "ctr:final-rating:" + g.o.id,
    who.userId,
    projectId,
    "ctr",
    "Final rating of the subcontractor",
    g.o.reference + " · " + g.firm.name,
    day,
    "/ctr/subcontractors/" + id + "/dashboard?project=" + projectId,
    runRight,
  );
  return "Waiting for the assessment";
}
