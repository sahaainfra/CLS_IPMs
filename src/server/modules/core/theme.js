import { randomUUID } from "node:crypto";
import { defaultTheme, themes } from "../../../shared/themes.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "./flags.js";
import { letterhead } from "./reports.js";

const path = "/core/theme",
  edit = "core.theme.edit",
  // The account request that every signed-in page needs uses this grant.
  view = "iam.session.view";
export const themeRoutes = [
  ["get", path, view],
  ["patch", path, edit],
];
const enabled = ({ db, config }, companyId) =>
  isEnabled(db, "ff.core.theme", config.mode, companyId);
const profile = (db, companyId) =>
  db
    .prepare("SELECT * FROM core_company_profile WHERE company_id=?")
    .get(companyId);

export function readTheme(deps, companyId) {
  const row = profile(deps.db, companyId);
  return {
    theme: (enabled(deps, companyId) && row?.theme) || defaultTheme,
    version: row?.version ?? 0,
  };
}
function saveTheme({ db, clock = Date.now }, { companyId, userId }, body) {
  check(themes.includes(body?.theme), 422, "Choose a theme");
  check(Number.isInteger(body.version), 422, "Version required");
  const old = profile(db, companyId);
  check((old?.version ?? 0) === body.version, 409, "Theme changed");
  const at = new Date(clock()).toISOString();
  let row;
  if (old)
    row = db
      .prepare(
        "UPDATE core_company_profile SET theme=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=? AND version=? RETURNING *",
      )
      .get(body.theme, at, userId, old.id, companyId, old.version);
  else {
    // Keep the details that papers already print for a company without a row.
    const { logo, pan, cin } = letterhead(db, companyId);
    row = db
      .prepare(
        "INSERT INTO core_company_profile(id,company_id,logo,pan,cin,theme,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING *",
      )
      .get(
        randomUUID(),
        companyId,
        logo,
        pan,
        cin,
        body.theme,
        at,
        userId,
        at,
        userId,
      );
  }
  check(row, 409, "Theme changed");
  writeAudit(
    db,
    companyId,
    "core_company_profile",
    row.id,
    old ? { theme: old.theme } : { theme: defaultTheme },
    { theme: row.theme },
    userId,
  );
  return { theme: row.theme, version: row.version };
}
export function mountTheme(api, deps) {
  api.get(path, (req, res) => {
    check(req.actor, 401, "Sign in required");
    check(can(req.actor, view), 403, "Access denied");
    res.set("Cache-Control", "private, no-store");
    res.json({ data: readTheme(deps, req.actor.companyId) });
  });
  api.patch(path, (req, res) => {
    const { actor } = req;
    check(actor, 401, "Sign in required");
    check(enabled(deps, actor.companyId), 404, "Page disabled");
    // The theme is company-wide, so a role held on one project is not enough.
    check(
      actor.roles.some(
        (r) => r.projectId === null && can({ ...actor, roles: [r] }, edit),
      ),
      403,
      "Access denied",
    );
    res.set("Cache-Control", "private, no-store");
    const result = replay(deps, req, () => ({
      status: 200,
      body: { data: saveTheme(deps, actor, req.body) },
    }));
    res.status(result.status).json(result.body);
  });
}
