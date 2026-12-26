import { can } from "../../platform/authz/index.js";
import { registerAgenticSource } from "../ui/agentic.js";
import { isEnabled } from "../core/flags.js";
import { flag, view } from "./measurements.js";
registerAgenticSource("ctr", ({ db, config }, actor, { projectId, scope }) => {
  if (
    !can(actor, view, { projectId }) ||
    !isEnabled(db, flag, config.mode, actor.companyId)
  )
    return {};
  const rows = db
    .prepare(
      `SELECT m.id,m.reference title,m.location detail,m.created_by ownerId,u.name owner,m.measured_to due,m.state FROM ctr_measurements m JOIN iam_users u ON u.id=m.created_by WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL AND m.page_end IS NOT NULL AND m.state IN ('DRAFT','NOT_AGREED','TO_SIGN') AND (? OR m.created_by=?) ORDER BY m.measured_to`,
    )
    .all(
      actor.companyId,
      projectId,
      Number(!!scope && scope !== "me"),
      actor.userId,
    )
    .map((r) => ({
      ...r,
      permission: view,
      stage: r.state === "TO_SIGN" ? "Waiting" : "Doing",
      link: "/ctr/measurements?id=" + r.id + "&project=" + projectId,
    }));
  return {
    rows,
    suggestions: rows.map((r) => ({
      ...r,
      itemId: r.id,
      reason:
        r.state === "TO_SIGN" ? "Ask for signature" : "Measurement to finish",
    })),
    summary: { permission: view, title: "Measurements", count: rows.length },
  };
});
