import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { parseProjectId } from "../../platform/widgets/home.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";

export function scope(db, config, actor, permission, projectId) {
  check(actor?.userId, 401, "Sign in required");
  check(can(actor, permission), 403, "Access denied");
  check(
    isEnabled(db, "ff.iam.p0203", config.mode, actor.companyId),
    404,
    "Access disabled",
  );
  const id = parseProjectId(projectId);
  const projects = db
    .prepare(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(actor.companyId)
    .filter(
      (p) =>
        (id === "all" || id === p.code) &&
        can(actor, permission, { projectId: p.code }),
    );
  check(id === "all" || projects.length, 403, "Project access denied");
  return projects;
}

function profile(db, actor) {
  return db
    .prepare(
      `SELECT coalesce(p.display_name,u.name) AS name,
    coalesce(p.contact_phone,u.mobile,'') AS phone,coalesce(p.contact_email,u.email,'') AS email,
    coalesce(p.version,0) AS version FROM iam_users u
    LEFT JOIN iam_profiles p ON p.company_id=u.company_id AND p.user_id=u.id AND p.deleted_at IS NULL
    WHERE u.company_id=? AND u.id=? AND u.deleted_at IS NULL`,
    )
    .get(actor.companyId, actor.userId);
}

export function saveProfile(db, req, now) {
  const { actor, body } = req;
  const { companyId, userId } = actor;
  check(req.get("Idempotency-Key"), 422, "Missing request key");
  check(
    body &&
      Object.keys(body).every((k) =>
        ["name", "phone", "email", "version"].includes(k),
      ) &&
      ["name", "phone", "email"].every(
        (k) =>
          typeof body[k] === "string" &&
          body[k].length <= 100 &&
          (!body[k] || body[k].trim()),
      ) &&
      Number.isSafeInteger(body.version) &&
      body.version >= 0,
    422,
    "Invalid profile",
  );
  const name = body.name.trim(),
    phone = body.phone.trim(),
    email = body.email.trim();
  check(
    name &&
      (!phone ||
        (/^\+?[0-9 ()-]{7,25}$/.test(phone) &&
          phone.replace(/\D/g, "").length >= 7)) &&
      (!email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)),
    422,
    "Invalid contact details",
  );
  const before = profile(db, actor);
  check(before.version === body.version, 409, "Profile changed");
  db.prepare(
    `INSERT INTO iam_profiles(id,company_id,user_id,display_name,contact_phone,contact_email,created_at,created_by,updated_at,updated_by)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,
    contact_phone=excluded.contact_phone,contact_email=excluded.contact_email,updated_at=excluded.updated_at,
    updated_by=excluded.updated_by,version=iam_profiles.version+1,deleted_at=NULL`,
  ).run(
    userId,
    companyId,
    userId,
    name,
    phone,
    email,
    now,
    userId,
    now,
    userId,
  );
  const after = profile(db, actor);
  writeAudit(
    db,
    companyId,
    "iam_profiles",
    userId,
    { version: before.version },
    {
      version: after.version,
      fields: ["name", "phone", "email"].filter((k) => before[k] !== after[k]),
    },
    userId,
  );
  return after;
}

export function accountPage(db, req, projects, time, device) {
  const { actor, sessionId } = req;
  const { companyId, userId } = actor;
  switch (req.query.view ?? "welcome") {
    case "welcome":
      return {
        projects,
        name: profile(db, actor).name,
        designation: actor.designation,
      };
    case "profile":
      return profile(db, actor);
    case "security": {
      const row = db
        .prepare(
          `SELECT CASE WHEN u.totp IS NULL THEN 0 ELSE 1 END AS authenticator,
        p.min_length AS minLength FROM iam_users u JOIN iam_policy p ON p.company_id=u.company_id
        WHERE u.company_id=? AND u.id=? AND p.deleted_at IS NULL`,
        )
        .get(companyId, userId);
      return {
        ...row,
        pin: device?.user_id === userId && device.company_id === companyId,
      };
    }
    case "sessions":
      return {
        sessions: db
          .prepare(
            `SELECT created_at AS started,expires_at AS expires,trusted,
       CASE WHEN id=? THEN 1 ELSE 0 END AS current FROM iam_sessions
       WHERE company_id=? AND user_id=? AND expires_at>? AND deleted_at IS NULL ORDER BY 4 DESC,created_at DESC`,
          )
          .all(sessionId, companyId, userId, time),
      };
    default:
      check(false, 422, "Invalid view");
  }
}

export function roleRows(db, actor, projects) {
  const roles =
    db.prepare(`SELECT r.id AS code,r.designation AS title,r.scope,count(DISTINCT u.id) AS members
    FROM iam_roles r JOIN iam_assignments a ON a.role_code=r.id AND a.company_id=? AND (a.project_id=? OR a.project_id IS NULL)
    JOIN iam_users u ON u.id=a.user_id AND u.company_id=a.company_id
    WHERE (r.company_id IS NULL OR r.company_id=a.company_id) AND r.deleted_at IS NULL AND a.deleted_at IS NULL AND u.deleted_at IS NULL
    GROUP BY r.id,r.designation,r.scope ORDER BY r.designation`);
  return {
    projects,
    rows: projects.flatMap((p) =>
      roles
        .all(actor.companyId, p.code)
        .map((r) => ({ ...r, project: p.code, id: p.code + ":" + r.code })),
    ),
  };
}
