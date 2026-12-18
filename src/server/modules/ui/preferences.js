import { randomUUID } from "node:crypto";
import { defaults, preferenceErrors } from "../../../shared/preferences.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { transaction } from "../../platform/db/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";

const permission = "ui.home.view";
export const preferenceRoutes = [
  ["get", "/preferences", permission],
  ["patch", "/preferences", permission],
];
export function preferences(
  { db, config, clock = Date.now },
  actor,
  projectId,
  patch,
) {
  check(actor?.userId, 401, "Sign in required");
  const { companyId, userId } = actor;
  check(
    isEnabled(db, "ff.ui.p0307", config.mode, companyId),
    404,
    "Preferences disabled",
  );
  check(
    can(actor, permission, {
      projectId: projectId === "all" ? undefined : projectId,
    }),
    403,
    "No permission",
  );
  return transaction(db, () => {
    const row = db
      .prepare("SELECT * FROM ui_preferences WHERE company_id=? AND user_id=?")
      .get(companyId, userId);
    const before =
      row && !row.deleted_at
        ? {
            textSize: row.text_size,
            density: row.density,
            openGroups: JSON.parse(row.open_groups),
          }
        : defaults;
    if (patch === undefined) return before;
    const fieldErrors = preferenceErrors(patch);
    if (Object.keys(fieldErrors).length)
      throw Object.assign(Error("Check your settings"), {
        status: 422,
        fieldErrors,
      });
    const after = { ...before, ...patch };
    if (
      row &&
      !row.deleted_at &&
      JSON.stringify(before) === JSON.stringify(after)
    )
      return before;
    const id = row?.id ?? randomUUID(),
      time = new Date(clock()).toISOString();
    db.prepare(
      `INSERT INTO ui_preferences(id,company_id,user_id,text_size,density,open_groups,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(company_id,user_id) DO UPDATE SET text_size=excluded.text_size,density=excluded.density,open_groups=excluded.open_groups,updated_at=excluded.updated_at,updated_by=excluded.updated_by,version=ui_preferences.version+1,deleted_at=NULL`,
    ).run(
      id,
      companyId,
      userId,
      after.textSize,
      after.density,
      JSON.stringify(after.openGroups),
      time,
      userId,
      time,
      userId,
    );
    writeAudit(
      db,
      companyId,
      "ui_preferences",
      id,
      row ? before : null,
      after,
      userId,
    );
    return after;
  });
}
