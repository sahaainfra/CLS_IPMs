import { alerts10 } from "../../../../seeds/base/approval-alert-catalogue-10.js";
import { defineEvent, emit, registerFinalAct } from "../events/index.js";
import { check } from "../../modules/eng/validators.js";
import { store } from "../../modules/updates/store.js";
import { workflow } from "./service.js";
// A paper of the whole company, such as an edition of a schedule, is filed under
// the first project: numbers and approvals always belong to a project.
export function filedUnder(s) {
  const filed = s.one(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code LIMIT 1",
    s.c,
  );
  check(filed, 422, "Add a project first");
  return filed.code;
}
// The approval of such a paper. `table` keeps its state,
const finalAct = new Map(alerts10.map((r) => [r.docType, r.event]));
export const companyPaper = (
  deps,
  { type, table, canView, onApproved, ...more },
) => ({
  chain: type,
  companyWide: true,
  withdrawReturned: true,
  canView(a, id) {
    const row = store(deps, a).find(table, id);
    return !!row && canView(a, row) === true;
  },
  onDecision(a, d) {
    const s = store(deps, a),
      row = s.find(table, d.doc_id),
      done = d.status === "APPROVED";
    if (row.state !== d.status)
      s.save(
        table,
        { state: d.status, ...(done && onApproved?.(s, row, d)) },
        row,
      );
    if (done)
      emit(deps, a, finalAct.get(type), {
        docType: type,
        docId: d.doc_id,
        docNo: d.doc_no,
        projectId: d.project_id,
      });
  },
  ...more,
});
export const sendPaper = (deps, a, { type, id, docNo, projectId }, key) =>
  workflow(deps).submit(
    a,
    { docType: type, docId: id, docNo, projectId, amount: 0 },
    key,
  );
// The final acts of one module, as the alert catalogue lists them.
export function defineFinalActs(module) {
  for (const { docType, event } of alerts10)
    if (event.startsWith(module + ".")) {
      defineEvent(event, {
        module,
        fields: ["docType", "docId", "docNo", "projectId"],
      });
      registerFinalAct(docType, event);
    }
}
