import { centreScope, chosenProjects } from "./access.js";
import { shareOption } from "../../../../shared/finCentres.js";
import { optionValue } from "../options.js";
// The runs that share the head office cost, newest month first. A person of a
// project sees the share of that project and never the whole.
export function overheadRuns(deps, a, q = {}) {
  const g = centreScope(deps, a),
    { s } = g,
    projects = chosenProjects(g, q.projectId),
    names = new Map(projects.map((p) => [p.code, p.name])),
    docs = s.all(
      "SELECT d.*,w.id instance,w.status FROM bud_documents d LEFT JOIN wf_instances w ON w.company_id=d.company_id AND w.doc_type='BUD_POLICY' AND w.doc_id=d.id AND w.deleted_at IS NULL WHERE d.company_id=? AND d.kind IN ('RUN','ALLOCATION') AND d.deleted_at IS NULL ORDER BY d.updated_at DESC,d.rowid DESC",
      s.c,
    ),
    // The last word of the CFO, or of the last step of an older paper.
    approval = (d) =>
      d.state === "APPROVED"
        ? (s.one(
            "SELECT actor_name name,role,created_at at FROM wf_history WHERE instance_id=? AND action='approve' ORDER BY ordinal DESC LIMIT 1",
            d.instance,
          ) ?? null)
        : null,
    rule = docs.find((d) => d.kind === "ALLOCATION" && d.state === "APPROVED"),
    method = (d) => (d ? JSON.parse(d.payload).method : null),
    journals = s.all(
      "SELECT doc_id,project_id,state,failure_reason,(SELECT number FROM fin_journals j WHERE j.id=journal_id) number FROM core_posting_queue WHERE company_id=? AND event_name='bud.overhead.allocated' AND deleted_at IS NULL",
      s.c,
    );
  return {
    posts: projects.some(
      (p) => optionValue(s, shareOption, { projectId: p.code }).on,
    ),
    rule: rule
      ? {
          method: method(rule),
          reason: rule.reason,
          approval: approval(rule),
        }
      : null,
    rows: docs
      .filter((d) => d.kind === "RUN")
      .map((d) => {
        const { month = null, shares } = JSON.parse(d.payload);
        return {
          id: d.id,
          number: d.reference,
          month,
          state: d.state,
          method: method(docs.find((r) => r.id === d.parent_id)),
          approval: approval(d),
          totalPaise: g.office ? d.amount_paise : null,
          shares: shares
            .filter((x) => names.has(x.projectId))
            .map((x) => {
              const row = journals.find(
                (r) => r.doc_id === d.id && r.project_id === x.projectId,
              );
              return {
                project: x.projectId,
                name: names.get(x.projectId),
                paise: x.amount,
                // The part of the whole says how large the whole is.
                shareBp: g.office ? Math.round(x.pct * 100) : null,
                journal: row?.number ?? null,
                failed: row?.state === "FAILED",
              };
            }),
        };
      })
      .sort((x, y) => (y.month ?? "").localeCompare(x.month ?? "")),
  };
}
