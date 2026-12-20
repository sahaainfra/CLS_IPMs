import { recordChange, stamp } from "./repository.js";

const dateInIndia = (at) =>
  new Date(at).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });

export function designationAt(db, company, user, at) {
  return db
    .prepare(
      `SELECT d.name FROM hr_designation_history h
 LEFT JOIN iam_designations d ON d.company_id=h.company_id AND d.code=h.designation_code
 WHERE h.company_id=? AND h.user_id=? AND h.effective_on<=? AND h.deleted_at IS NULL
 ORDER BY h.effective_on DESC,h.updated_at DESC LIMIT 1`,
    )
    .get(company, user, dateInIndia(at))?.name;
}

export function recordDesignation(deps, actor, personId, previous, code) {
  if (previous && previous.designation_code === code) return;
  const { db, clock = Date.now } = deps;
  const company = actor.companyId;
  const user =
    db
      .prepare(
        `SELECT h.user_id FROM hr_punch_profiles h JOIN hr_people p
 ON p.company_id=h.company_id AND p.project_id=h.project_id AND p.code=h.person_code
 WHERE p.company_id=? AND p.id=? AND h.deleted_at IS NULL`,
      )
      .get(company, personId)?.user_id ?? null;
  function store(day, designation) {
    const id = personId + ":" + day;
    const before = db
      .prepare("SELECT * FROM hr_designation_history WHERE id=?")
      .get(id);
    db.prepare(
      `INSERT INTO hr_designation_history(id,company_id,person_id,user_id,effective_on,designation_code,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(person_id,effective_on) DO UPDATE SET designation_code=excluded.designation_code,
 user_id=coalesce(excluded.user_id,hr_designation_history.user_id),updated_at=excluded.updated_at,updated_by=excluded.updated_by,version=hr_designation_history.version+1`,
    ).run(id, company, personId, user, day, designation, ...stamp(actor));
    recordChange(db, actor, "hr_designation_history", id, before);
  }
  // Preserve the original assignment for older runs when an existing staff record first changes.
  if (
    previous &&
    !db
      .prepare("SELECT 1 FROM hr_designation_history WHERE person_id=?")
      .get(personId)
  )
    store("0001-01-01", previous.designation_code);
  store(dateInIndia(clock()), code);
}
