// The daily measurement against the measurement book: every line of a joint
// measurement with the daily rows of its days, and the work that no line has yet.
// The words are those of the daily match.
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { ctrScope } from "./service.js";
import { daily, flag, view } from "./measurements.js";
const live = "m.state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') AND m.deleted_at IS NULL";
export const bookLimit = 100;
/** Null: this person does not read the measurements of Subcontracts. */
export function dailyBook(deps, actor, projectId, { from, to, subcontractorId = null }) {
  if (
    !can(actor, view, { projectId }) ||
    !isEnabled(deps.db, flag, deps.config.mode, actor.companyId)
  )
    return null;
  const g = ctrScope(deps, actor, projectId, view, flag),
    { s } = g,
    lines = s.all(
      `SELECT l.*,m.id AS m_id,m.reference,m.state AS m_state,m.measured_from,m.measured_to,o.reference AS order_no,o.subcontractor_id,i.position AS item_no,p.name AS subcontractor
       FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id AND ${live}
       JOIN ctr_work_order_items i ON i.id=l.work_order_item_id JOIN ctr_work_orders o ON o.id=i.work_order_id
       JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=f.partner_id
       WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND l.correction_of IS NULL AND l.activity_id IS NOT NULL
        AND m.measured_to>=? AND m.measured_from<=? AND (? IS NULL OR o.subcontractor_id=?)
       ORDER BY m.reference DESC,l.position LIMIT ${bookLimit}`,
      s.c,
      projectId,
      from,
      to,
      subcontractorId,
      subcontractorId,
    ),
    open = s.all(
      `SELECT r.work_order_item_id,r.location,r.unit,min(r.day) AS first,max(r.day) AS last,sum(r.quantity_milli) AS total,i.description,i.position AS item_no,o.reference AS order_no,p.name AS subcontractor
       FROM site_daily_measures r JOIN ctr_work_order_items i ON i.id=r.work_order_item_id JOIN ctr_work_orders o ON o.id=i.work_order_id
       JOIN ctr_subcontractors f ON f.id=r.subcontractor_id JOIN mdm_catalog p ON p.id=f.partner_id
       WHERE r.company_id=? AND r.project_id=? AND r.day BETWEEN ? AND ? AND r.state IN ('SUBMITTED','APPROVED') AND r.deleted_at IS NULL AND (? IS NULL OR r.subcontractor_id=?)
        AND NOT EXISTS (SELECT 1 FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id AND ${live}
          WHERE l.work_order_item_id=r.work_order_item_id AND l.activity_id=r.activity_id AND l.location=r.location AND l.deleted_at IS NULL AND r.day BETWEEN m.measured_from AND m.measured_to)
       GROUP BY r.work_order_item_id,r.activity_id,r.location,r.unit ORDER BY o.reference,i.position,first LIMIT ${bookLimit}`,
      s.c,
      projectId,
      from,
      to,
      subcontractorId,
      subcontractorId,
    );
  return [
    ...lines.map((l) => {
      const match = daily(
        { ...g, m: l, o: { subcontractor_id: l.subcontractor_id } },
        l,
      );
      return {
        lineId: l.id,
        measurementId: l.m_id,
        reference: l.reference,
        projectId,
        orderNo: l.order_no,
        itemNo: l.item_no + 1,
        description: l.description,
        subcontractor: l.subcontractor,
        location: l.location,
        from: l.measured_from,
        to: l.measured_to,
        unit: l.unit,
        dailyMilli: match.rows.length ? match.total : null,
        bookMilli: l.quantity_milli,
        word: match.status,
      };
    }),
    ...open.map((r) => ({
      lineId: null,
      measurementId: null,
      reference: null,
      projectId,
      orderNo: r.order_no,
      itemNo: r.item_no + 1,
      description: r.description,
      subcontractor: r.subcontractor,
      location: r.location,
      from: r.first,
      to: r.last,
      unit: r.unit,
      dailyMilli: r.total,
      bookMilli: null,
      word: "Not measured yet",
    })),
  ];
}
