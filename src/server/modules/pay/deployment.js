// Where a person worked in a month (ERP-177). The approved payroll register holds
// the days by project and site. Without it the days present count, when the
// person was present on more than one project. Otherwise the cost stays with the
// project that pays.
/** @returns {{projectId:string,weight:number}[]} */
export function deployedOn(s, { code, projectId, period }) {
  const home = [{ projectId, weight: 1 }];
  if (!code) return home;
  const line = s.one(
    `SELECT l.allocation FROM pay_lines l JOIN pay_runs r ON r.id=l.run_id JOIN hr_people p ON p.id=l.person_id
     JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type=r.kind AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL
     WHERE l.company_id=? AND r.project_id=? AND r.period=? AND p.code=? AND l.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY r.kind LIMIT 1`,
    s.c,
    projectId,
    period,
    code,
  );
  if (line) return byProject(JSON.parse(line.allocation), projectId);
  // A person who works on two projects is in the register of people of both, with
  // one code and one name. One code with two names is two persons.
  const people = s.one(
    "SELECT count(*) n,count(DISTINCT lower(trim(name))) names FROM hr_people WHERE company_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    code,
  );
  if (people.n < 2 || people.names !== 1) return home;
  const days = s.all(
    "SELECT project_id projectId,count(DISTINCT work_day) weight FROM hr_attendance WHERE company_id=? AND person_code=? AND present=1 AND substr(work_day,1,7)=? AND deleted_at IS NULL GROUP BY project_id ORDER BY project_id<>?,project_id",
    s.c,
    code,
    period,
    projectId,
  );
  return days.length ? days : home;
}
/** The shares of a register line, one for each project, the paying one first. */
export function byProject(allocation, projectId) {
  if (!allocation?.length) return [{ projectId, weight: 1 }];
  const sums = new Map();
  for (const a of allocation)
    sums.set(a.projectId, (sums.get(a.projectId) ?? 0) + a.shareMilli);
  return [...sums]
    .map(([id, weight]) => ({ projectId: id, weight }))
    .sort((x, y) => (x.projectId !== projectId) - (y.projectId !== projectId) || x.projectId.localeCompare(y.projectId));
}
/** What one project pays for another: both sides of the clearing account, so the
 * books of each project stay equal. */
export const lent = (rows, projectId) =>
  rows
    .filter((r) => r.project !== projectId && r.amountPaise)
    .flatMap((r) => [
      { figure: "sent", amountPaise: r.amountPaise, project: projectId },
      { figure: "received", amountPaise: r.amountPaise, project: r.project },
    ]);
