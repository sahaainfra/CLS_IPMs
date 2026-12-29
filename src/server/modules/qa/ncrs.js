import { pageBounds } from "../ctr/jmsPool.js";
import { emit } from "../../platform/events/index.js";
import { check, valid } from "../eng/validators.js";
import { ctrScope } from "../ctr/service.js";
import { files } from "../core/files/service.js";
import { liveNote, openCost } from "../ctr/debitSources.js";
import { debitFlag } from "../../../shared/debitNotes.js";
import { instant } from "../updates/store.js";
import "./events.js";
import { nextNumber, onlineOnly } from "./service.js";
const right = "ui.quality.view",
  flag = "ff.ctr.p1709";
// The older door of the NCRs, used by Subcontracts. ERP-107 builds the register
// on ncrWork.js.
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
// The NCRs whose cost comes back from a subcontractor, with their debit note.
export function listBackcharges(d, r) {
  const { s, projectId: p } = ctrScope(
      d,
      r.actor,
      r.query.projectId,
      right,
      debitFlag,
    ),
    { limit, offset } = pageBounds(r.query),
    { status = "" } = r.query;
  check(["", "PENDING", "POSTED"].includes(status), 422, "Unknown status");
  return {
    limit,
    offset,
    rows: s
      .all(
        `SELECT n.id,n.reference,n.status,n.defect,n.location,n.rectification_paise,n.backcharge_paise,n.backcharge_status,n.backcharge_reason,c.name responsible
         FROM qa_ncrs n LEFT JOIN mdm_catalog c ON c.id=n.responsible_id
         WHERE n.company_id=? AND n.project_id=? AND n.backcharge_status IS NOT NULL AND (?='' OR n.backcharge_status=?) AND n.deleted_at IS NULL ORDER BY n.created_at DESC,n.id LIMIT ? OFFSET ?`,
        s.c,
        p,
        status,
        status,
        limit,
        offset,
      )
      .map((n) => ({
        ...n,
        debitNote: liveNote(s, "NCR", n.id)?.reference ?? null,
      })),
  };
}
const paise = (n) => n == null || (Number.isSafeInteger(n) && n >= 0);
const costed = (b) => b.rectificationPaise != null || b.backchargePaise != null;
// What the repair cost, and what of it is charged back.
function costFields(s, old, b) {
  check(
    paise(b.rectificationPaise) && paise(b.backchargePaise),
    422,
    "Check the repair cost",
  );
  check(
    old?.backcharge_status !== "POSTED",
    409,
    "This NCR is already recovered",
  );
  if (old) openCost(s, "NCR", old.id);
  const rectification_paise =
      b.rectificationPaise ?? old?.rectification_paise ?? null,
    backcharge_paise = b.backchargePaise ?? old?.backcharge_paise ?? null,
    owed = backcharge_paise || rectification_paise;
  check(
    owed || !old || !liveNote(s, "NCR", old.id),
    409,
    "Cancel the draft debit note first",
  );
  return {
    rectification_paise,
    backcharge_paise,
    backcharge_status: owed ? "PENDING" : null,
  };
}
export function writeNcr(d, r, key) {
  const a = r.actor,
    b = r.body,
    { s, projectId: p } = ctrScope(d, a, b.projectId, right, flag);
  const has = (...roles) =>
    a.roles.some(
      (x) => roles.includes(x.code) && (!x.projectId || x.projectId === p),
    );
  let id = r.params.id,
    event = "raised",
    charge = costed(b);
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
      (b.reference === undefined || valid(b.reference)) &&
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
        b.reference ?? "",
      ),
      409,
      "NCR already exists",
    );
    id = s.save("qa_ncrs", {
      project_id: p,
      // Without a number of the paper register the server gives the next one.
      reference:
        b.reference ?? nextNumber({ deps: d, actor: a, s, projectId: p }, "NCR", key),
      status: "OPEN",
      severity: b.severity,
      defect: b.defect,
      location: b.location,
      activity_id: activity?.id || null,
      ctr_wo_item_id: item?.id || null,
      responsible_type: "SUBCONTRACTOR",
      responsible_id: partner || b.partnerId,
      ...(charge && costFields(s, null, b)),
    });
    for (const [i, fileId] of (b.fileIds ?? []).entries())
      files(d).attach(
        a,
        { entityType: "qa_ncrs", entityId: id, fileId, kind: "PHOTO" },
        key + "-photo-" + i,
      );
  } else if (b.status === undefined && charge) {
    const old = s.find("qa_ncrs", id);
    check(old?.project_id === p, 404, "NCR unavailable");
    check(has("SE", "QCE", "QCMGR"), 403, "Quality or site engineer required");
    check(
      old.status !== "CLOSURE_REVIEW",
      409,
      "The closure of this NCR is being approved",
    );
    check(old.responsible_type === "SUBCONTRACTOR", 422, "Only the cost of a subcontractor is charged back");
    s.save("qa_ncrs", costFields(s, old, b), old);
    event = null;
  } else {
    charge = false;
    const old = s.find("qa_ncrs", id);
    check(old?.project_id === p, 404, "NCR unavailable");
    const status = b.status;
    check(
      old.status !== "CLOSURE_REVIEW",
      409,
      "The closure of this NCR is being approved",
    );
    check(
      {
        OPEN: ["RECTIFIED", "CONCESSION_REVIEW"],
        RECTIFIED: ["CLOSED", "CONCESSION_REVIEW"],
        CONCESSION_REVIEW: ["CONCESSION_APPROVED"],
      }[old.status]?.includes(status) && valid(b.reason),
      422,
      "Check the NCR status and reason",
    );
    const final = ["CLOSED", "CONCESSION_APPROVED"].includes(status);
    if (final) onlineOnly(b);
    // An NCR of the chain has its cost, its re-inspection and its steps.
    check(
      status !== "CLOSED" || !old.cost_owner,
      409,
      "Send this NCR for its closure",
    );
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
        ...(status === "RECTIFIED" && { rectified_at: instant(d) }),
        ...(final && { closed_at: instant(d) }),
        reduced_rate_paise:
          status === "CONCESSION_APPROVED" ? (b.ratePaise ?? null) : null,
      },
      old,
    );
  }
  const row = s.find("qa_ncrs", id);
  if (event)
    emit(d, a, "qa.ncr." + event, { projectId: p, docNo: row.reference, id });
  if (charge && row.backcharge_status === "PENDING")
    emit(d, a, "qa.ncr.backcharge", {
      projectId: p,
      docNo: row.reference,
      id,
    });
  return s.find("qa_ncrs", id);
}
