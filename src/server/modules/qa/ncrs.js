import { pageBounds } from "../ctr/jmsPool.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { check, valid } from "../eng/validators.js";
import { ctrScope } from "../ctr/service.js";
const right = "ui.quality.view",
  flag = "ff.ctr.p1709";
for (const name of ["raised", "rectified", "concession_approved", "closed"])
  defineEvent("qa.ncr." + name, {
    module: "qa",
    fields: ["projectId", "docNo"],
  });
export function listNcrs(d, r) {
  const { s, projectId: p } = ctrScope(
    d,
    r.actor,
    r.query.projectId,
    right,
    flag,
  );
  const { limit, offset } = pageBounds(r.query);
  return {
    limit,
    offset,
    rows: s.all(
      "SELECT * FROM qa_ncrs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY created_at DESC,id LIMIT ? OFFSET ?",
      s.c,
      p,
      limit,
      offset,
    ),
    items: s.all(
      `SELECT i.id,i.description,i.wbs_code,i.activity_id,o.reference,s.partner_id FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id JOIN ctr_subcontractors s ON s.id=o.subcontractor_id WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED')`,
      s.c,
      p,
    ),
  };
}
export function writeNcr(d, r) {
  const a = r.actor,
    b = r.body,
    { s, projectId: p } = ctrScope(d, a, b.projectId, right, flag);
  const has = (...roles) =>
    a.roles.some(
      (x) => roles.includes(x.code) && (!x.projectId || x.projectId === p),
    );
  let id = r.params.id,
    event = "raised";
  if (!id) {
    check(has("SE", "QCE", "QCMGR"), 403, "Quality or site engineer required");
    const item = b.itemId ? s.find("ctr_work_order_items", b.itemId) : null;
    const order = item && s.find("ctr_work_orders", item.work_order_id);
    const partner =
      order && s.find("ctr_subcontractors", order.subcontractor_id)?.partner_id;
    const activity = b.activityId
      ? s.find("plan_activities", b.activityId)
      : null;
    check(
      valid(b.reference) &&
        valid(b.location) &&
        valid(b.defect) &&
        valid(b.severity) &&
        (!b.activityId || activity?.project_id === p),
      422,
      "Check the inspection details",
    );
    check(
      b.itemId
        ? item?.project_id === p &&
            partner &&
            (!b.partnerId || partner === b.partnerId)
        : activity &&
            s.one(
              "SELECT 1 FROM ctr_subcontractors s JOIN ctr_work_orders o ON s.id=o.subcontractor_id WHERE s.partner_id=? AND o.company_id=? AND o.project_id=? AND o.deleted_at IS NULL",
              b.partnerId || "",
              s.c,
              p,
            ),
      422,
      "Check the subcontractor mapping",
    );
    check(
      !s.one(
        "SELECT id FROM qa_ncrs WHERE company_id=? AND reference=?",
        s.c,
        b.reference,
      ),
      409,
      "NCR already exists",
    );
    id = s.save("qa_ncrs", {
      project_id: p,
      reference: b.reference,
      status: "OPEN",
      severity: b.severity,
      defect: b.defect,
      location: b.location,
      activity_id: activity?.id || null,
      ctr_wo_item_id: item?.id || null,
      responsible_type: "SUBCONTRACTOR",
      responsible_id: partner || b.partnerId,
    });
  } else {
    const old = s.find("qa_ncrs", id);
    check(old?.project_id === p, 404, "NCR unavailable");
    const status = b.status;
    check(
      {
        OPEN: ["RECTIFIED", "CONCESSION_REVIEW"],
        RECTIFIED: ["CLOSURE_REVIEW", "CLOSED", "CONCESSION_REVIEW"],
        CLOSURE_REVIEW: ["CLOSED"],
        CONCESSION_REVIEW: ["CONCESSION_APPROVED"],
      }[old.status]?.includes(status) && valid(b.reason),
      422,
      "Check the NCR status and reason",
    );
    const final = ["CLOSED", "CONCESSION_APPROVED"].includes(status);
    check(
      final ? has("QCE", "QCMGR") : has("QCE", "QCMGR", "SE"),
      403,
      "Quality approval required",
    );
    if (status === "CLOSED")
      check(
        b.reinspectionPassed === true,
        422,
        "Verify re-inspection before closing",
      );
    if (status === "CONCESSION_APPROVED")
      check(
        has("QCE", "QCMGR") &&
          old.created_by !== a.userId &&
          (b.ratePaise == null ||
            (Number.isSafeInteger(b.ratePaise) && b.ratePaise >= 0)),
        422,
        "Check concession rate",
      );
    event = final || status === "RECTIFIED" ? status.toLowerCase() : null;
    s.save(
      "qa_ncrs",
      {
        status,
        resolution: b.reason,
        verified_by: final ? a.userId : null,
        reduced_rate_paise:
          status === "CONCESSION_APPROVED" ? (b.ratePaise ?? null) : null,
      },
      old,
    );
  }
  const row = s.find("qa_ncrs", id);
  if (event)
    emit(d, a, "qa.ncr." + event, { projectId: p, docNo: row.reference, id });
  return row;
}
