import { changeType, subPapers } from "../../../shared/subApprovals.js";
import { moneyView } from "../../../shared/subcontracts.js";
import { writeAudit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { masked } from "./registrationFields.js";
// The audit trail of a subcontract paper: its own record, its lines, its
// approval, its prints and what the subcontractor did, in one list.
const lines = {
  ctr_work_orders: [
    ["ctr_work_order_items", "work_order_id"],
    ["ctr_wo_revisions", "work_order_id"],
  ],
  ctr_measurements: [["ctr_measurement_lines", "measurement_id"]],
  ctr_bills: [
    ["ctr_bill_lines", "bill_id"],
    ["ctr_bill_adjustments", "bill_id"],
  ],
  ctr_material_accounts: [["ctr_material_account_lines", "account_id"]],
  ctr_subcontractors: [["ctr_subcontractor_requests", "subcontractor_id"]],
  ctr_subcontractor_requests: [],
  ctr_wo_revisions: [],
  ctr_debit_notes: [],
  ctr_advances: [],
  ctr_retention_releases: [],
  ctr_closures: [],
  ctr_pay_waivers: [],
  ctr_balance_confirmations: [],
  proc_comparisons: [],
};
const typesOf = (entity) =>
  Object.keys(subPapers).filter((type) => subPapers[type].entity === entity);
// Working columns say nothing to a reader, and a code is nobody's to read.
const silent =
  /(_json|_check|_key|_id)$|^(attempts|code_at|link_until|working|history|acceptance|order_detail|work_detail|work_choice|data|previous|detail|categories|codes?)$/;
// The fields of a registration as the page shows them, with the numbers masked.
function fieldsOf(json) {
  const { bank, ...f } = masked(JSON.parse(json));
  return Object.fromEntries(
    Object.entries({ ...f, bank }).filter(
      ([, v]) => ["string", "number"].includes(typeof v) && v !== "",
    ),
  );
}
const tells = (row) =>
  row &&
  Object.fromEntries(
    Object.entries({
      ...row,
      ...(row.proposal && fieldsOf(row.proposal)),
    }).filter(
      ([k, v]) =>
        k !== "proposal" &&
        !silent.test(k) &&
        // What the program keeps together in one column.
        !(typeof v === "string" && /^[[{]/.test(v)),
    ),
  );
// The Project Manager measures again without seeing what was checked.
function blind(s, actor, m) {
  const r = JSON.parse(m.review_json || "{}");
  return (
    m.state === "CHECKED" &&
    !!r.selected?.length &&
    !r.tests &&
    actor.roles.some(
      (x) => x.code === "PM" && (!x.projectId || x.projectId === m.project_id),
    )
  );
}
function recordFiles(deps, entity) {
  const own = deps.fileResolvers[entity];
  return (actor, id) => {
    const s = store(deps, actor),
      row = valid(id) && s.find(entity, id);
    if (!row || (entity === "proc_comparisons" && !row.work_choice))
      return own?.(actor, id) ?? null;
    // The approval of the paper decides who reads its history.
    const types = typesOf(entity),
      // A letter is approved by nobody. Who sees the money may read it.
      letter =
        entity === "ctr_balance_confirmations" &&
        can(actor, moneyView, { projectId: row.project_id }),
      open =
        letter ||
        types.some(
          (type) =>
            deps.workflowResolvers[type]?.canView(actor, id, row.project_id) ===
            true,
        ),
      rule = own?.(actor, id) ?? {
        projectId: row.project_id,
        canView: open,
        canAttach: false,
      };
    return {
      ...rule,
      ...((types.length || letter) && { canAudit: open }),
      tells,
      hides: !can(actor, moneyView, { projectId: row.project_id }),
      get related() {
        check(
          entity !== "ctr_measurements" || !blind(s, actor, row),
          403,
          "Complete the test-check",
        );
        const parts = lines[entity].flatMap(([table, key]) =>
            s
              .all(
                `SELECT id FROM ${table} WHERE company_id=? AND ${key}=? ORDER BY created_at LIMIT 100`,
                s.c,
                id,
              )
              .map((l) => [table, l.id]),
          ),
          papers = [id, ...parts.map(([, part]) => part)];
        return [
          ...parts,
          ...s
            .all(
              "SELECT id FROM wf_instances WHERE company_id=? AND doc_type LIKE 'CTR_%' AND doc_id IN (SELECT value FROM json_each(?))",
              s.c,
              JSON.stringify(papers),
            )
            .map((w) => ["wf_instances", w.id]),
        ];
      },
    };
  };
}
export const withHistory = (deps) => {
  for (const entity of Object.keys(lines))
    deps.fileResolvers[entity] = recordFiles(deps, entity);
};
// What a person did with a paper that its own fields do not tell: a signature,
// an answer, a print.
export const noteAct = (g, entity, id, action, more = {}) =>
  writeAudit(
    g.deps.db,
    g.s.c,
    entity,
    id,
    null,
    { event: { action, ...more } },
    g.actor.userId,
  );
const printed = {
  "work-orders": "ctr_work_orders",
  measurements: "ctr_measurements",
  "sub-bills": "ctr_bills",
  "debit-notes": "ctr_debit_notes",
  "material-recons": "ctr_material_accounts",
  advances: "ctr_advances",
  "retention-releases": "ctr_retention_releases",
  "no-dues": "ctr_closures",
  "completion-certificates": "ctr_closures",
  "balance-confirmations": "ctr_balance_confirmations",
};
export function noteOpened(deps, actor, path, { id, rev }, paper) {
  const entity = printed[path.split("/")[2]],
    s = store(deps, actor),
    row = s.one(
      `SELECT id FROM ${entity} WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL`,
      s.c,
      id,
      id,
    );
  if (!row) return;
  const change =
    rev !== undefined &&
    s.one(
      `SELECT id FROM ${subPapers[changeType].entity} WHERE company_id=? AND work_order_id=? AND rev_no=? AND deleted_at IS NULL`,
      s.c,
      row.id,
      Number(rev),
    );
  noteAct(
    { deps, s, actor },
    change ? subPapers[changeType].entity : entity,
    change ? change.id : row.id,
    paper.pages ? "print" : "download",
    paper.pages ? {} : { name: paper.fileName },
  );
}
