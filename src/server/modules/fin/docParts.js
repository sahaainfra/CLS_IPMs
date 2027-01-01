// The party of a paper, as the modules name it in their files doc-links.js.
import { subcontractor } from "./posting/parts.js";
export const nameOf = (s, table, id) => (id && s.find(table, id)?.name) || null;
/** The subcontractor of a paper of Subcontracts, by its work order. */
export const firmOf = (s, r) =>
  subcontractor(
    s,
    r.subcontractor_id ??
      s.find("ctr_work_orders", r.work_order_id)?.subcontractor_id,
  )?.name ?? null;
/** The client of the project. */
export const clientOf = (s, r) =>
  s.one(
    `SELECT p.name FROM proj_contracts c JOIN mdm_catalog p ON p.company_id=c.company_id AND p.code=c.client_code AND p.page='partners' AND p.deleted_at IS NULL
     WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL ORDER BY c.rowid LIMIT 1`,
    s.c,
    r.project_id,
  )?.name ?? null;
