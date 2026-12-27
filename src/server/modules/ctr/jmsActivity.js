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
  if (
    actor.roles.some(
      (x) => x.code === "PLAN" && (!x.projectId || x.projectId === projectId),
    ) &&
    isEnabled(db, "ff.ctr.p1709", config.mode, actor.companyId)
  ) {
    for (const m of db
      .prepare(
        "SELECT id,reference,location,measured_to FROM ctr_measurements WHERE company_id=? AND project_id=? AND state='APPROVED' AND json_extract(review_json,'$.recordProgress')=1 AND deleted_at IS NULL",
      )
      .all(actor.companyId, projectId))
      rows.push({
        id: m.id,
        title: "Record progress",
        detail: m.reference + " · " + m.location,
        ownerId: actor.userId,
        owner: actor.name,
        due: m.measured_to,
        permission: view,
        stage: "Doing",
        link: "/ctr/measurements?id=" + m.id + "&project=" + projectId,
      });
  }
  return {
    rows,
    suggestions: rows.map((r) => ({
      ...r,
      itemId: r.id,
      reason:
        r.title === "Record progress"
          ? r.title
          : r.state === "TO_SIGN"
            ? "Ask for signature"
            : "Measurement to finish",
    })),
    summary: { permission: view, title: "Measurements", count: rows.length },
  };
});
