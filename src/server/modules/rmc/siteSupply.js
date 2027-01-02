// Concrete by place: what an approved request asks for, what its loads brought, what
// went back and what is still to come. Every cubic metre stands in one state only.
//   Received   what the site accepted. The part of a load that was sent back or
//              wasted is out of it already, so it is never taken off a second time.
//   On the way loads that left the plant and are not decided yet.
//   To come    the rest of an approved request that is still open. A closed request
//              gives no more than its loads; its rest is told apart.
const closed = ["CLOSED", "FULFILLED"];
export function concreteSupply(s, projectId, { from, to }) {
  return s
    .all(
      `SELECT p.id,p.number,p.title,p.grade,p.quantity_milli,p.day,p.production_state,w.reference work_no,w.location,
        (SELECT i.status FROM wf_instances i WHERE i.company_id=p.company_id AND i.doc_type='RMC_REQUISITION' AND i.doc_id=p.id AND i.deleted_at IS NULL) status,
        (SELECT json_group_array(e.element_code) FROM (SELECT element_code FROM rmc_request_elements WHERE pour_id=p.id AND deleted_at IS NULL ORDER BY position) e) elements,
        coalesce(sum(CASE WHEN t.state='RECEIVED' THEN t.accepted_milli END),0) received,
        coalesce(sum(CASE WHEN t.state='RECEIVED' THEN t.rejected_milli WHEN t.state='REJECTED' THEN t.quantity_milli END),0) back,
        coalesce(sum(CASE WHEN t.state NOT IN ('RECEIVED','REJECTED') AND t.departed_at IS NOT NULL THEN t.quantity_milli END),0) onway,
        count(t.id) loads
       FROM rmc_pours p LEFT JOIN rmc_tickets t ON t.pour_id=p.id AND t.deleted_at IS NULL LEFT JOIN site_work_items w ON w.id=p.source_work_item_id
       WHERE p.company_id=? AND p.project_id=? AND p.day BETWEEN ? AND ? AND p.deleted_at IS NULL GROUP BY p.id ORDER BY p.day,p.number`,
      s.c,
      projectId,
      from,
      to,
    )
    .filter((p) => !["REJECTED", "WITHDRAWN"].includes(p.status))
    .map((p) => {
      const approved = p.status === "APPROVED",
        demand = approved ? p.quantity_milli : 0,
        rest = Math.max(0, demand - p.received - p.onway),
        done = closed.includes(p.production_state);
      return {
        id: p.id,
        projectId,
        number: p.number,
        // The work front: the place of the work item that asked, or the request's own.
        place: p.location ?? p.title,
        title: p.title,
        workNo: p.work_no,
        elements: JSON.parse(p.elements),
        grade: p.grade,
        day: p.day,
        unit: "m³",
        approved,
        closed: done,
        loads: p.loads,
        askedMilli: p.quantity_milli,
        demandMilli: demand,
        receivedMilli: p.received,
        backMilli: p.back,
        onWayMilli: p.onway,
        toComeMilli: done ? 0 : rest,
        notTakenMilli: done ? rest : 0,
        overMilli: approved ? Math.max(0, p.received + p.onway - demand) : 0,
      };
    });
}
