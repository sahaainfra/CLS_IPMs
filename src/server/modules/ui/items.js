import { transaction } from "../../platform/db/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";

// Internal module producer. Stable source IDs make repeated delivery a no-op.
export function putItem(db, actor, item) {
  if (!db.isTransaction) return transaction(db, () => putItem(db, actor, item));
  const { id, project, module, kind, title, detail, due, link, permission } =
    item;
  check(
    can(actor, "ui.home.view", { projectId: project }) &&
      can(actor, permission, { projectId: project }),
    403,
    "Access denied",
  );
  check(
    [id, project, module, title, detail].every(
      (v) => typeof v === "string" && v.trim(),
    ) &&
      ["task", "cost", "expiry"].includes(kind) &&
      /^\/[a-z][\w/-]*(\?[^#]*)?$/.test(link) &&
      /^\d{4}-\d{2}-\d{2}$/.test(due) &&
      Number.isFinite(Date.parse(due)) &&
      new Date(due).toISOString().slice(0, 10) === due,
    422,
    "Invalid personal work item",
  );
  const now = new Date().toISOString();
  if (
    db
      .prepare(
        `INSERT INTO ui_work_items (id,company_id,user_id,project_id,module,kind,title,detail,due,link,permission,created_at,created_by,updated_at,updated_by)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
      )
      .run(
        id,
        actor.companyId,
        actor.userId,
        project,
        module,
        kind,
        title,
        detail,
        due,
        link,
        permission,
        now,
        actor.userId,
        now,
        actor.userId,
      ).changes
  )
    writeAudit(
      db,
      actor.companyId,
      "ui_work_items",
      id,
      null,
      item,
      actor.userId,
    );
}
