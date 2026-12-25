import { ctrFlag as flag, taxManage } from "../../../shared/subcontracts.js";
import { check } from "../eng/validators.js";
import { chooseProject, ctrScope } from "./service.js";
// The money events of Subcontracts that wait for Accounts: a part of the shared
// posting queue.
export function listPostings(deps, actor, q) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      q.projectId,
      taxManage,
    ),
    { s } = ctrScope(deps, actor, project, taxManage, flag),
    state = q.state ?? "";
  check(
    ["", "WAITING", "PICKED", "FAILED"].includes(state),
    422,
    "Choose a state",
  );
  return {
    project,
    projects,
    rows: s
      .all(
        `SELECT q.*,o.payload FROM core_posting_queue q LEFT JOIN wf_outbox o ON o.id=q.event_id AND o.company_id=q.company_id
         WHERE q.company_id=? AND q.module='ctr' AND q.project_id=? AND (?='' OR q.state=?) AND q.deleted_at IS NULL ORDER BY q.created_at DESC,q.id LIMIT 200`,
        s.c,
        project,
        state,
        state,
      )
      .map((r) => ({
        id: r.id,
        event: r.event_name,
        docType: r.doc_type,
        docId: r.doc_id,
        docNo: r.doc_no,
        amountPaise: r.amount_paise,
        postingDate: r.posting_date,
        madeAt: r.created_at,
        state: r.state,
        data: r.payload ? JSON.parse(r.payload) : null,
      })),
  };
}
