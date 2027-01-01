import { cash } from "../../../shared/rupees.js";
// What a module tells of the approval of its papers, in the same words
// everywhere: how long a step took, who stands in, and what waits.
export const below = (paise) => "below " + cash(paise);
export const saysYes = (kind) => (kind === "CHECK" ? "checks" : "approves");
// "Not dispatched until Lakshmi V approves", while the paper is on its way.
export function stopped(stops, { status, steps, generatedBy }) {
  if (status === "RETURNED")
    return `${stops} until ${generatedBy.name} sends it again`;
  if (status !== "SUBMITTED") return null;
  const last = steps
    .filter((x) => ["WAITING", "PENDING"].includes(x.state))
    .at(-1);
  if (!last) return null;
  return `${stops} until ${last.names?.join(" or ") || last.label} ${saysYes(last.kind)}`;
}
// Gives each step the time since the one before it.
export function timed(result, d) {
  let since = result.generatedBy.at;
  const [first] = result.history.filter((h) => h.cycle === d.cycle);
  if (first) since = first.at;
  return (x) => {
    if (!x.at) return x;
    const tookMs = Math.max(0, Date.parse(x.at) - Date.parse(since));
    since = x.at;
    return { ...x, tookMs };
  };
}
// The stand-in of a person who gave the step away, for the day.
export function coverOf(s, now, d, waiting) {
  if (!waiting?.role) return undefined;
  return s
    .all(
      `SELECT u.name AS holder,v.name AS cover FROM wf_delegations g JOIN iam_users u ON u.id=g.user_id JOIN iam_users v ON v.id=g.delegate_id
       WHERE g.company_id=? AND g.role=? AND (g.doc_type IS NULL OR g.doc_type=?) AND (g.instance_id IS NULL OR g.instance_id=?) AND (g.place IS NULL OR g.place=?) AND g.starts_at<=? AND g.ends_at>? AND g.deleted_at IS NULL ORDER BY v.name`,
      s.c,
      waiting.role,
      d.doc_type,
      d.id,
      waiting.place ?? d.project_id,
      now,
      now,
    )
    .find((x) => waiting.names.includes(x.cover));
}
// Who holds a role on a project, by name.
export const peopleOf = (s, role, projectId) =>
  s
    .all(
      "SELECT DISTINCT u.name FROM iam_assignments a JOIN iam_users u ON u.id=a.user_id WHERE a.company_id=? AND a.role_code=? AND (a.project_id IS NULL OR a.project_id=?) AND a.deleted_at IS NULL AND u.deleted_at IS NULL ORDER BY u.name",
      s.c,
      role,
      projectId,
    )
    .map((u) => u.name);
export const stepsOf = (s, id) =>
  JSON.parse(s.one("SELECT steps FROM wf_definitions WHERE id=?", id).steps);
// The steps of an approval as the company has them now.
export const stepsOfChain = (s, chain) =>
  definitionOf(s, chain)?.steps ?? [];
// The same with the number of its version.
export function definitionOf(s, chain) {
  const row = s.one(
      `SELECT d.steps,d.revision FROM wf_definitions d LEFT JOIN wf_activations a ON a.company_id=? AND a.chain=d.chain AND a.deleted_at IS NULL
       WHERE d.chain=? AND (d.company_id=? OR d.company_id IS NULL) AND d.deleted_at IS NULL AND (a.definition_id=d.id OR (a.id IS NULL AND d.active=1))
       ORDER BY d.company_id DESC,d.revision DESC LIMIT 1`,
      s.c,
      chain,
      s.c,
    );
  return row && { revision: row.revision, steps: JSON.parse(row.steps) };
}
// The steps of one module that wait since before a moment, oldest first.
export function lateSteps(s, projectId, prefix, cut) {
  return s.all(
    `SELECT w.id,w.doc_type,w.doc_id,w.doc_no,w.submitted_by,t.role,t.created_at AS since,t.due_by,coalesce(t.place,w.project_id) AS place FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id
     WHERE w.company_id=? AND coalesce(t.place,w.project_id)=? AND substr(w.doc_type,1,length(?))=? AND w.status='SUBMITTED' AND w.deleted_at IS NULL
     AND t.action IS NULL AND t.seq>0 AND t.deleted_at IS NULL AND t.created_at<=? ORDER BY t.created_at`,
    s.c,
    projectId,
    prefix,
    prefix,
    cut,
  );
}
