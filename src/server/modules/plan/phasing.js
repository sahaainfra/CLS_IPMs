import { loading } from "./material.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
export function scheduleWeights(g, months) {
  check(
    can(g.actor, "plan.schedule.view", { projectId: g.projectId }),
    403,
    "Schedule access required",
  );
  check(
    isEnabled(g.deps.db, "ff.plan.p1301", g.deps.config.mode, g.s.c),
    404,
    "Planning disabled",
  );
  const tasks = g.s.all(
    `SELECT a.wbs_code,a.starts,a.finish FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id
 WHERE d.company_id=? AND d.project_id=? AND d.state='APPROVED' AND d.kind='SCHEDULE'
 AND d.deleted_at IS NULL AND a.deleted_at IS NULL AND a.milestone IS NULL`,
    g.s.c,
    g.projectId,
  );
  const weights = new Map();
  for (const a of tasks)
    for (const code of new Set(["all", a.wbs_code])) {
      if (!weights.has(code))
        weights.set(
          code,
          months.map(() => 0),
        );
      const values = weights.get(code);
      months.forEach((m, i) => {
        const start = Date.parse(m + "-01"),
          end = new Date(start).setUTCMonth(new Date(start).getUTCMonth() + 1);
        values[i] += Math.max(
          0,
          (Math.min(end, Date.parse(a.finish) + 86400000) -
            Math.max(start, Date.parse(a.starts))) /
            86400000,
        );
      });
    }
  check(
    weights.get("all")?.some(Boolean),
    409,
    "No approved schedule in this period",
  );
  const schedule = g.s.one(
    "SELECT id FROM plan_documents WHERE company_id=? AND project_id=? AND state='APPROVED' AND kind='SCHEDULE' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
  const resources = loading(g, schedule.id).rows;
  return (code, item) => {
    const allocation = months.map((m) =>
      resources
        .filter((r) => r.month === m && r.wbsCode === code && r.item === item)
        .reduce((n, r) => n + r.amountPaise, 0),
    );
    if (allocation.some(Boolean)) return allocation;
    return weights.get(code)?.some(Boolean)
      ? weights.get(code)
      : weights.get("all");
  };
}
