import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today, instant } from "../updates/store.js";
import { confirmReceipt, sendCode } from "../inv/acknowledge.js";
import { issueScope } from "../inv/issueRead.js";
import { ctrScope } from "./service.js";
import { find, role, days } from "./financeLedger.js";
import { representative } from "./jmsSignature.js";
import { party } from "./workOrders.js";
export const view = "ctr.matrecon.view",
  make = "ctr.matrecon.create",
  flag = "ff.ctr.p1712",
  accounts = "ctr_material_accounts",
  lines = "ctr_material_account_lines";
const links = "ctr_material_links";
export function materialScope(d, a, id, right = view, paper = false) {
  check(a?.userId, 401, "Sign in required");
  const s = store(d, a),
    doc = paper ? find(s, accounts, String(id || "")) : null;
  check(!paper || doc, 404, "Reconciliation unavailable");
  const o = find(s, "ctr_work_orders", doc?.work_order_id || String(id || ""));
  check(o, 422, "Choose a work order");
  const g = ctrScope(d, a, o.project_id, right, flag);
  check(!doc || doc.project_id === g.projectId, 403, "Wrong project");
  return { ...g, o, doc, firm: party(g, o.subcontractor_id), day: today(d) };
}
export function period(q) {
  const { from = "0001-01-01", to = "9999-12-31", itemId = "" } = q;
  check(
    date(from) && date(to) && from <= to && typeof itemId === "string",
    422,
    "Check the dates and item",
  );
  return { from, to, itemId };
}
export function assign(d, r) {
  const { g, slip } = issueScope(d, r.actor, r.params.id),
    { s } = g,
    b = r.body || {};
  const old = s.one(
    "SELECT * FROM ctr_material_links WHERE company_id=? AND slip_id=? AND deleted_at IS NULL",
    s.c,
    slip.id,
  );
  check(
    slip.kind === "WBS" && slip.state === "POSTED" && !old?.acknowledged_at,
    409,
    "Choose an unlinked WBS issue",
  );
  const ctx = materialScope(d, r.actor, old?.work_order_id || b.workOrderId);
  check(
    ctx.projectId === g.projectId &&
      ["APPROVED", "ISSUED"].includes(ctx.o.state),
    403,
    "Check the work order",
  );
  const rep = representative(ctx);
  if (b.approve) {
    check(
      role(ctx, "PM") && old && old.created_by !== s.me,
      403,
      "Project Manager approval needed",
    );
    check(valid(b.reason), 422, "Give a reason");
    s.save(
      links,
      {
        acknowledged_by: s.me,
        acknowledged_at: instant(d),
        acknowledged_name: r.actor.name,
        acknowledged_how: "PM",
        approval_reason: b.reason,
        code_hash: null,
      },
      old,
    );
  } else {
    check(
      role(ctx, "SK") &&
        can(r.actor, "inv.issue.create", { projectId: g.projectId }),
      403,
      "Storekeeper only",
    );
    if (b.code !== undefined) {
      check(
        old &&
          old.receiver_name === rep.name &&
          old.receiver_last4 === rep.mobile.slice(-4),
        409,
        "Request a new code",
      );
      const result = confirmReceipt(g, links, old, { code: b.code });
      if (result.wrongCode) return result;
    } else {
      check(
        [ctx.firm.id, ctx.firm.partner_id].includes(b.subcontractorId) &&
          valid(b.reason) &&
          (!old || old.work_order_id === b.workOrderId),
        422,
        "Choose the firm and give a reason",
      );
      const id = s.save(
        links,
        {
          project_id: g.projectId,
          slip_id: slip.id,
          work_order_id: ctx.o.id,
          reason: b.reason,
          receiver_name: rep.name,
        },
        old,
      );
      sendCode(g, links, id, rep.mobile);
      return { pending: true, receiver: rep.name, last4: rep.mobile.slice(-4) };
    }
  }
  return { confirmed: true, firm: ctx.firm.name };
}
// Live join: a posted SUBCON slip is visible in the same transaction, with no shadow stock.
export function issueRows(g, q = {}) {
  const { s, o, firm } = g,
    { from, to, itemId } = period(q);
  const rows = s.all(
    `SELECT i.id,i.item_id itemId,i.unit,i.quantity_milli quantity,i.rate_paise rate,i.value_paise amount,i.wbs_code wbs,i.returnable,i.due_on due,
 h.id slipId,h.reference,h.day,h.kind,h.posted_at posted,st.name store,h.acknowledged_name receiver,h.receiver_name intended,h.acknowledged_by receivedBy,
 coalesce(k.acknowledged_at,h.acknowledged_at) signedAt,coalesce(k.acknowledged_how,h.acknowledged_how) how,k.acknowledged_name confirmedBy,k.receiver_last4 last4,c.source_ref claimedBy,c.kind claimKind
 FROM inv_issue_slips h JOIN inv_issues i ON i.slip_id=h.id AND i.company_id=h.company_id JOIN inv_stores st ON st.id=h.store_id
 LEFT JOIN ctr_material_links k ON k.slip_id=h.id AND k.acknowledged_at IS NOT NULL AND k.deleted_at IS NULL
 LEFT JOIN ctr_material_claims c ON c.issue_line_id=i.id AND c.deleted_at IS NULL
 WHERE h.company_id=? AND h.project_id=? AND h.state='POSTED' AND h.deleted_at IS NULL AND i.deleted_at IS NULL
 AND ((h.kind='SUBCON' AND h.work_order_id=? AND h.subcontractor_id=?) OR (h.kind='WBS' AND k.work_order_id=?))
 AND h.day<=? AND (?='' OR i.item_id=?) ORDER BY h.day,h.reference,i.position`,
    s.c,
    g.projectId,
    o.id,
    firm.partner_id,
    o.id,
    to,
    itemId,
    itemId,
  );
  return rows
    .map((l) => {
      const returns = s.all(
        `SELECT r.id,r.reference,r.day,r.acknowledged_name acknowledgedBy,r.created_by receivedBy,b.quantity_milli quantity,b.condition,b.reason FROM inv_return_lines b JOIN inv_returns r ON r.id=b.return_id WHERE b.issue_line_id=? AND r.company_id=? AND r.state='POSTED' AND r.day<=? AND r.deleted_at IS NULL AND b.deleted_at IS NULL ORDER BY r.day`,
        l.id,
        s.c,
        to,
      );
      const scraps = s.all(
        "SELECT id,recorded_on day,quantity_milli quantity,note FROM inv_scraps WHERE issue_line_id=? AND company_id=? AND recorded_on BETWEEN ? AND ? AND deleted_at IS NULL",
        l.id,
        s.c,
        from,
        to,
      );
      const request = s.one(
        "SELECT * FROM ctr_return_requests WHERE issue_line_id=? AND moved_at IS NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
        l.id,
      );
      for (const b of returns)
        b.receivedBy = s.person(b.receivedBy)?.name || b.receivedBy;
      const settled = s.one(
        `SELECT 1 FROM ctr_material_accounts a JOIN ctr_material_account_lines m ON m.account_id=a.id JOIN ctr_wo_free_issue f ON f.id=m.free_issue_id JOIN ctr_bills b ON b.id=a.bill_id
        WHERE a.work_order_id=? AND f.item_id=? AND a.period_to>=? AND a.final=1 AND a.state='APPROVED' AND m.due_milli>0 AND b.state='APPROVED' AND a.deleted_at IS NULL AND m.deleted_at IS NULL AND b.deleted_at IS NULL`,
        o.id,
        l.itemId,
        l.day,
      );
      const returned = returns.reduce((n, b) => n + b.quantity, 0),
        pending = settled
          ? 0
          : Math.max(
              0,
              l.returnable
                ? l.quantity - returned
                : request
                  ? request.quantity_milli + request.returned_before - returned
                  : 0,
            );
      const due = request?.due_on || l.due,
        late = days(due, g.day);
      const hours = Math.max(
        0,
        Math.floor(
          (Date.parse(instant(g.deps)) - Date.parse(l.posted)) / 3600000,
        ),
      );
      return {
        ...l,
        inPeriod: l.day >= from,
        receiver: l.receiver || l.intended,
        receipt: !l.signedAt
          ? "Receipt not signed"
          : l.how === "CODE"
            ? "Received by code"
            : l.how === "PAPER"
              ? "Signed slip photo"
              : l.how === "PM"
                ? "Approved by PM"
                : "Received",
        hours: l.signedAt ? 0 : hours,
        returns: returns.filter((b) => b.day >= from),
        scraps,
        returned,
        pending,
        due,
        late: pending && due && late > 0 ? late : 0,
        pendingWord: pending
          ? late > 0 && due
            ? "Overdue"
            : request
              ? "Return asked"
              : "Out"
          : null,
      };
    })
    .filter(
      (l) => l.inPeriod || l.returns.length || l.scraps.length || l.pending,
    );
}
export function askReturn(d, r) {
  const g = materialScope(d, r.actor, r.params.id),
    { s } = g,
    b = r.body || {};
  check(role(g, "SE"), 403, "Site Engineer only");
  const l = issueRows(g).find((x) => x.id === b.lineId);
  check(
    l &&
      !l.returnable &&
      !l.pending &&
      date(b.due) &&
      b.due >= g.day &&
      Number.isSafeInteger(b.quantity) &&
      b.quantity > 0 &&
      b.quantity <= l.quantity - l.returned,
    422,
    "Check quantity and due date",
  );
  return {
    id: s.save("ctr_return_requests", {
      project_id: g.projectId,
      issue_line_id: l.id,
      quantity_milli: b.quantity,
      due_on: b.due,
      returned_before: l.returned,
    }),
  };
}
