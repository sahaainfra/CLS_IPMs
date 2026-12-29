import { randomUUID, createHash } from "node:crypto";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { validProject } from "../../../shared/numbering.js";
import { check, valid } from "../eng/validators.js";
import { guard, scope, paginate } from "./staff.js";
import { licenceId, recordChange, stamp } from "./repository.js";
import { date, parseQuery } from "./validators.js";
import { latestDay, now } from "./punches.js";

const view = "hr.worker.view",
  configure = "hr.labour.manage";
export const labourRoutes = [
  ["get", "/contractors", "contractors", view],
  ["get", "/contractors/:id", "contractor", view],
  ["post", "/contractors", "contractor-create", configure],
  ["put", "/contractors/:id", "contractor-renew", configure],
  ["get", "/wages", "wages", view],
  ["get", "/labour/wage-rates", "wages", view],
  ["post", "/wages", "wage-create", configure],
  ["put", "/wages/:id", "wage-edit", configure],
  ["post", "/wages/:id/submit", "wage-submit", configure],
];
const rates = `SELECT r.id,r.version,r.trade AS name,r.skill,r.effective_on AS effective,r.daily_paise AS dailyPaise,r.minimum_paise AS minimumPaise,r.daily_paise-r.minimum_paise AS marginPaise,r.contractor,r.ot_hour_paise AS otHourPaise,coalesce(w.status,'DRAFT') AS state,w.id AS instanceId
FROM hr_wages r LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_id=r.id AND w.doc_type='HR_WAGE' AND w.deleted_at IS NULL
WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL`;
function contractors(db, args) {
  const day = latestDay(db, args) || now().day;
  const limit = new Date(Date.parse(day) + 30 * 86400000)
    .toISOString()
    .slice(0, 10);
  return db
    .prepare(
      `SELECT e.id,e.version,e.contractor AS name,e.document_name AS document,e.expires_on AS expires,
count(p.id) AS workers,count(CASE WHEN p.id_proof='Missing' THEN 1 END) AS missing
FROM hr_expiries e LEFT JOIN hr_people p ON p.company_id=e.company_id AND p.project_id=e.project_id AND p.kind='Subcontract' AND p.gang=e.contractor AND p.deleted_at IS NULL
WHERE e.company_id=? AND e.project_id=? AND e.category='contractor' AND e.deleted_at IS NULL GROUP BY e.id ORDER BY e.expires_on,e.id`,
    )
    .all(...args)
    .map((r) => ({
      ...r,
      id: licenceId(r.id),
      day,
      state:
        r.expires < day ? "Expired" : r.expires <= limit ? "Expiring" : "Valid",
    }));
}
export function readLabour(deps, actor, action, query, id) {
  guard(deps, actor, view);
  const { db } = deps,
    params = parseQuery(query),
    projects = scope(db, actor, params.projectId, view);
  let rows = projects.flatMap(({ code }) => {
    const args = [actor.companyId, code];
    const list =
      action === "wages"
        ? db
            .prepare(rates + " ORDER BY r.effective_on DESC,r.trade,r.id")
            .all(...args)
        : contractors(db, args);
    return list.map((r) => ({ ...r, project: code }));
  });
  if (action === "wages" && params.id) {
    rows = rows.filter((r) => r.id === params.id);
    check(rows.length, 404, "Wage not found");
  }
  if (action === "contractor") {
    check(valid(id), 422, "Invalid contractor");
    const item = id === "first" ? rows[0] : rows.find((r) => r.id === id);
    check(item || id === "first", 404, "Contractor not found");
    rows = item ? [item] : [];
  } else
    rows = rows.filter((r) =>
      [r.name, r.project, r.skill, r.state, r.document]
        .join(" ")
        .toLowerCase()
        .includes(params.q),
    );
  if (params.sort) rows.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(rows, params, { projects, demo: !!deps.config.demo });
}
function licence(db, actor, args, b, key, id) {
  check(date(b.expires), 422, "Invalid expiry date");
  if (id) {
    const encoded = id;
    id = Buffer.from(encoded, "base64url").toString();
    check(licenceId(id) === encoded, 422, "Invalid contractor");
    const before = db
      .prepare(
        "SELECT * FROM hr_expiries WHERE company_id=? AND project_id=? AND category='contractor' AND id=? AND deleted_at IS NULL",
      )
      .get(...args, id);
    check(before, 404, "Contractor not found");
    check(before.version === b.version, 409, "Record changed");
    db.prepare(
      "UPDATE hr_expiries SET expires_on=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
    ).run(
      b.expires,
      new Date().toISOString(),
      actor.userId,
      id,
      actor.companyId,
    );
    recordChange(db, actor, "hr_expiries", id, before);
    return { id: licenceId(id), project: b.projectId, version: b.version + 1 };
  }
  check(valid(b.name) && b.name.length <= 80, 422, "Contractor required");
  const name = b.name.trim();
  id = createHash("sha256")
    .update(JSON.stringify([actor.companyId, actor.userId, key]))
    .digest("hex");
  const old = db
    .prepare("SELECT * FROM hr_expiries WHERE company_id=? AND id=?")
    .get(actor.companyId, id);
  if (old)
    check(
      old.contractor === name &&
        old.project_id === b.projectId &&
        (old.version > 1 || old.expires_on === b.expires),
      409,
      "Key already used",
    );
  else {
    check(
      !db
        .prepare(
          "SELECT 1 FROM hr_expiries WHERE company_id=? AND project_id=? AND category='contractor' AND lower(contractor)=lower(?) AND deleted_at IS NULL",
        )
        .get(...args, name),
      409,
      "Contractor already exists",
    );
    db.prepare(
      "INSERT INTO hr_expiries(id,company_id,project_id,category,contractor,document_name,expires_on,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,'contractor',?,'CLRA licence',?,?,?,?,?)",
    ).run(id, ...args, name, b.expires, ...stamp(actor));
    recordChange(db, actor, "hr_expiries", id);
  }
  return {
    id: licenceId(id),
    project: b.projectId,
    version: old?.version || 1,
  };
}
export function writeLabour(deps, actor, action, b, key, id) {
  for (const right of [view, configure]) guard(deps, actor, right);
  check(
    validProject(b?.projectId) && valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Project and key required",
  );
  const { db } = deps,
    args = [actor.companyId, b.projectId];
  for (const right of [view, configure]) scope(db, actor, b.projectId, right);
  if (id)
    check(
      valid(id) && Number.isSafeInteger(b.version) && b.version > 0,
      422,
      "Version required",
    );
  function save() {
    if (action.startsWith("contractor"))
      return licence(db, actor, args, b, key, id);
    let before;
    if (id) {
      before = db
        .prepare(
          "SELECT * FROM hr_wages WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
        )
        .get(...args, id);
      check(before, 404, "Wage not found");
      check(before.version === b.version, 409, "Record changed");
      if (action === "wage-submit")
        return workflow(deps).submit(
          actor,
          {
            docId: id,
            docType: "HR_WAGE",
            docNo:
              [
                before.contractor,
                before.trade,
                before.skill,
                before.effective_on,
              ]
                .filter(Boolean)
                .join(" · "),
            projectId: b.projectId,
            amount: before.daily_paise,
          },
          key,
        );
      check(
        !db
          .prepare(
            "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='HR_WAGE' AND doc_id=?",
          )
          .get(actor.companyId, id),
        409,
        "Submitted record locked",
      );
    }
    const { name, skill, dailyPaise, minimumPaise, effective } = b,
      otHourPaise = b.otHourPaise ?? null,
      // The rate card of a labour contractor of the project. Empty: our gangs.
      contractor = b.contractor
        ? (db
            .prepare(
              "SELECT contractor FROM hr_expiries WHERE company_id=? AND project_id=? AND category='contractor' AND lower(contractor)=lower(?) AND deleted_at IS NULL",
            )
            .get(...args, String(b.contractor).trim())?.contractor ?? false)
        : null;
    check(
      valid(name) &&
        name.length <= 60 &&
        valid(skill) &&
        skill.length <= 40 &&
        date(effective) &&
        [minimumPaise, dailyPaise].every(
          (n) => Number.isSafeInteger(n) && n > 0,
        ),
      422,
      "Check wage details",
    );
    check(dailyPaise >= minimumPaise, 422, "Daily rate is below minimum");
    check(contractor !== false, 422, "Select a project contractor");
    check(
      otHourPaise === null ||
        (Number.isSafeInteger(otHourPaise) && otHourPaise > 0),
      422,
      "Check the overtime rate",
    );
    const values = [
        name.trim(),
        skill.trim(),
        effective,
        dailyPaise,
        minimumPaise,
      ],
      extra = [contractor, otHourPaise],
      raw = JSON.stringify([
        b.projectId,
        ...values,
        ...(extra.some((v) => v !== null) ? extra : []),
      ]);
    if (!before) {
      const prior = db
        .prepare(
          "SELECT id,creation_input,version FROM hr_wages WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(actor.companyId, actor.userId, key);
      if (prior) {
        check(prior.creation_input === raw, 409, "Key already used");
        return { id: prior.id, version: prior.version };
      }
      id = randomUUID();
    }
    check(
      !db
        .prepare(
          rates +
            " AND lower(r.trade)=lower(?) AND lower(r.skill)=lower(?) AND r.effective_on=? AND lower(coalesce(r.contractor,''))=lower(?) AND r.id<>? AND coalesce(w.status,'DRAFT') NOT IN ('REJECTED','WITHDRAWN')",
        )
        .get(...args, ...values.slice(0, 3), contractor ?? "", id),
      409,
      "Rate already exists",
    );
    if (before)
      db.prepare(
        "UPDATE hr_wages SET trade=?,skill=?,effective_on=?,daily_paise=?,minimum_paise=?,contractor=?,ot_hour_paise=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
      ).run(
        ...values,
        ...extra,
        new Date().toISOString(),
        actor.userId,
        id,
        actor.companyId,
      );
    else
      db.prepare(
        "INSERT INTO hr_wages(id,company_id,project_id,trade,skill,effective_on,daily_paise,minimum_paise,contractor,ot_hour_paise,request_key,creation_input,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(id, ...args, ...values, ...extra, key, raw, ...stamp(actor));
    recordChange(db, actor, "hr_wages", id, before);
    return { id, version: before ? before.version + 1 : 1 };
  }
  return db.isTransaction ? save() : transaction(db, save);
}
