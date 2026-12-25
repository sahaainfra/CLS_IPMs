// What Stores has given to a line of the budget so far: issued, less what came
// back, and for an allocation also what is kept aside.
const issued = `SELECT l.item_id,i.name,l.quantity_milli-l.returned_milli AS milli FROM inv_issues l
     JOIN inv_issue_slips d ON d.id=l.slip_id JOIN mdm_items i ON i.id=l.item_id
     WHERE l.company_id=? AND l.project_id=? AND l.wbs_code=? AND d.posted_on IS NOT NULL AND l.deleted_at IS NULL AND d.deleted_at IS NULL`,
  aside = `SELECT r.item_id,i.name,r.quantity_milli AS milli FROM inv_reservations r
     JOIN inv_requisition_lines l ON l.id=r.requisition_line_id JOIN mdm_items i ON i.id=r.item_id
     WHERE r.company_id=? AND r.project_id=? AND l.wbs_code=? AND r.quantity_milli>0 AND r.deleted_at IS NULL`;
export function givenToWork({ s, projectId }, { wbsCode, names }, stage) {
  const wanted = new Set(names.filter(Boolean).map((n) => n.toLowerCase()));
  return s
    .all(
      stage === "ALLOC" ? issued + " UNION ALL " + aside : issued,
      ...Array(stage === "ALLOC" ? 2 : 1)
        .fill([s.c, projectId, wbsCode])
        .flat(),
    )
    .filter(
      (r) =>
        wanted.has(r.item_id.toLowerCase()) || wanted.has(r.name.toLowerCase()),
    )
    .reduce((n, r) => n + r.milli, 0);
}
