import { emit } from "../../platform/events/index.js";
import { entries } from "../bud/ledger.js";
import { check } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { itemsOf } from "./openingOrders.js";
import { party, orders, lines, evaluated } from "./workOrders.js";
import { accounts } from "./financeLedger.js";
import { noDues } from "./materialLedger.js";
import { amendmentStop } from "./registrationLife.js";
import { differences, measurementTotal } from "./changeLines.js";

export function closing(g, kind) {
  const { s, o } = g;
  const has = (table, where) =>
    s.one(
      "SELECT 1 FROM ctr_" +
        table +
        " WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL AND (" +
        where +
        ")",
      s.c,
      o.id,
    );
  const open = "state NOT IN ('REJECTED','CANCELLED','WITHDRAWN','CLOSED')";
  if (kind === "CANCEL")
    check(
      !has("measurements", "1") &&
        !has("work_order_items", "certified_milli>0") &&
        !o.last_bill_no,
      409,
      "Cancel only before any measurement",
    );
  else
    check(
      o.last_bill_no || has("bills", "state='APPROVED'"),
      409,
      "Short close after the last bill",
    );
  check(!has("bills", open + " AND state<>'APPROVED'"), 409, "A bill is open");
  check(
    !has("debit_notes", open + " AND bill_id IS NULL"),
    409,
    "A debit note is open",
  );
  // The balance of the approved bills. The columns of the order only hold what
  // was recovered before the ERP.
  check(
    !accounts(g).left && !has("advances", open + " AND state<>'APPROVED'"),
    409,
    "An advance is open",
  );
  check(
    !has(
      "material_accounts",
      open +
        " AND (state<>'APPROVED' OR (recovery_paise>0 AND bill_id IS NULL))",
    ) && noDues({ ...g, firm: party(g, o.subcontractor_id) }).clear,
    409,
    "The material account is open",
  );
  check(
    !has("measurements", open + " AND state<>'APPROVED'") &&
      !evaluated(g).some((l) => l.measuredMilli > l.billedMilli),
    409,
    "A measurement is open",
  );
}
export const amendStop = (g, change = null) =>
  amendmentStop(
    g.s,
    party(g, g.o.subcontractor_id),
    g.projectId,
    today(g.deps),
    change,
  );
export function ready(g, r, record = false) {
  const data = JSON.parse(r.data);
  check(
    ["ISSUED", "APPROVED"].includes(g.o.state) && g.o.revision === data.parent,
    409,
    "Revision no longer current",
  );
  const d = differences(g, data, record);
  if (r.kind !== "AMEND") {
    closing(g, r.kind);
    return d;
  }
  check(d.changed, 422, "Change an item, date or term");
  const stop = amendStop(g, { ...d, after: data.after.amountPaise });
  check(!stop, 409, stop);
  const current = evaluated(g);
  for (const l of d.lines) {
    check(!l.gate.blocked, 409, l.description + " · " + l.gate.result);
    if (l.before) {
      const old = current.find((x) => x.id === l.id);
      check(
        old &&
          l.quantityMilli >=
            Math.max(
              old.billedMilli,
              g.s.find(lines, l.id).certified_milli + measurementTotal(g, l.id),
            ) &&
          l.amountPaise >= old.certifiedPaise,
        409,
        "Cannot reduce below measured or billed work",
      );
    }
  }
  for (const l of d.late)
    check(
      l.lateReason.length >= 10,
      422,
      "Give a reason for approval after the work",
    );
  return d;
}
export function releaseOrder(g, r) {
  const { o, s, actor, deps, projectId } = g,
    cancel = r.kind === "CANCEL",
    ledger = entries(g);
  for (const line of itemsOf(s, o.id)) {
    const cost = ledger.find(
      (l) => l.event_id === line.event_id && l.kind === "COMMITTED",
    );
    if (!cost?.open && !cost?.openQty) continue;
    emit(
      deps,
      actor,
      cancel ? "ctr.workorder.cancelled" : "ctr.workorder.closed",
      {
        projectId,
        docNo: o.reference,
        consumes: cost.event_id,
        eventId: r.id + "-" + line.id,
        amountPaise: cost.open,
        quantityMilli: cost.openQty,
        releasedCommitment: cost.open,
        reason: r.reason,
      },
    );
  }
  s.save(
    orders,
    {
      state: cancel ? "CANCELLED" : "CLOSED",
      closed_on: today(deps),
      revision: r.rev_no,
    },
    o,
  );
}
export function applyChange(g, r, ctx) {
  const { o, s, actor, deps, projectId } = g;
  const d = ready(g, r, true);
  if (r.kind !== "AMEND") return releaseOrder(g, r);
  check(
    !d.late.length || ctx.late,
    409,
    "Dates changed. Send back for PD approval",
  );
  const { after } = JSON.parse(r.data),
    t = after.terms;
  const vendor = party(g, o.subcontractor_id).name;
  for (const [position, l] of d.lines.entries()) {
    const before = l.before,
      old = before ? s.find(lines, l.id) : null;
    const fields = {
      quantity_milli: l.quantityMilli,
      rate_paise: l.ratePaise,
      amount_paise: l.amountPaise,
    };
    const work_detail = {
      ...JSON.parse(old?.work_detail || "{}"),
      variationId: l.variationId,
    };
    if (!old)
      Object.assign(work_detail, {
        extraApprovedOn: today(deps),
        lateReason: l.lateReason,
        approvedAfterWork: !!d.late.find((x) => x.id === l.id),
        workFrom: l.workFrom,
        rateBasis: l.rateBasis,
        analysisId: l.analysisId,
        quoteIds: l.quoteIds,
        drawing: l.drawing,
        notInBoq: l.notInBoq,
        internalReason: l.internalReason,
        resource: l.resource,
      });
    const eventId = r.id + "-" + l.id;
    const added = old
      ? {}
      : {
          project_id: projectId,
          work_order_id: o.id,
          position,
          description: l.description,
          boq_line_id: l.boqLineId,
          wbs_code: l.wbsCode,
          cost_code: l.costCode,
          budget_line_id: l.budgetLineId,
          client_boq_code: l.client?.itemCode || null,
          client_rate_paise: l.clientRatePaise,
          activity_id: l.activityId,
          unit: l.unit,
        };
    s.save(
      lines,
      {
        ...added,
        ...fields,
        work_detail: JSON.stringify(work_detail),
        event_id: old?.event_id || eventId,
      },
      old,
      l.id,
    );
    if (!l.changeMilli && !l.changePaise) continue;
    emit(deps, actor, "ctr.workorder.amended", {
      eventId,
      projectId,
      docNo: o.reference,
      itemId: l.id,
      revision: r.rev_no,
      consumes: old?.event_id || null,
      before: before?.amountPaise ?? 0,
      after: l.amountPaise,
      beforeMilli: before?.quantityMilli ?? 0,
      afterMilli: l.quantityMilli,
      changeMilli: l.changeMilli,
      amountPaise: l.changePaise,
      quantityMilli: l.unit === l.budgetUnit ? l.changeMilli : 0,
      wbsCode: l.budgetWbs,
      costCode: l.costCode,
      budgetLine: l.budgetLineId,
      item: l.resource,
      vendor,
    });
  }
  const detail = {
    ...JSON.parse(o.order_detail || "{}"),
    terms: t,
    pv: after.pv,
    revisionReason: r.reason,
  };
  s.save(
    orders,
    {
      revision: r.rev_no,
      amount_paise: after.amountPaise,
      ends_on: after.endsOn,
      retention_bp: t.retentionBp,
      retention_rule: t.retentionRule,
      advance_bp: t.advanceBp,
      advance_recovery_bp: t.advanceRecoveryBp,
      security_bp: t.securityBp,
      tolerance_bp: t.toleranceBp,
      payment_days: t.paymentDays,
      terms: t.clauses,
      ld_terms: JSON.stringify([t.ldBp, t.ldCapBp]),
      order_detail: JSON.stringify(detail),
    },
    o,
  );
}
