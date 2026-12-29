import { can } from "../../platform/authz/index.js";
import { grnFlag as flag, grnView } from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { orderView } from "../../../shared/procurement.js";
import { store, today } from "../updates/store.js";
// The limits of the words, in percent. A project may set its own.
const limits = {
  "inv.vendor.on_time_good": 90,
  "inv.vendor.on_time_poor": 75,
  "inv.vendor.rejected_good": 1,
  "inv.vendor.rejected_poor": 3,
};
const share = (part, all) => (all ? Math.round((part * 10000) / all) / 100 : 0);
function settings(s) {
  return Object.fromEntries(
    Object.entries(limits).map(([code, usual]) => {
      const v = Number(
        s.one(
          "SELECT setting_value v FROM core_parameters WHERE company_id=? AND code=? AND state='Live' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
          s.c,
          code,
        )?.v ?? NaN,
      );
      return [code, v >= 0 && v <= 100 ? v : usual];
    }),
  );
}
// How a vendor delivered: the receipts of the last months against the dates of
// the order, or the date he promised in a call that was written down.
export function recordOf(s, partnerId, months, day) {
  const vendor = s.find("mdm_catalog", partnerId),
    from = new Date(day + "T00:00Z");
  from.setUTCMonth(from.getUTCMonth() - months);
  const rows = s.all(
    `SELECT d.id,d.received_on,l.delivered_milli,l.short_milli,x.due_on,
     CASE WHEN l.quality_state='FAILED' THEN l.delivered_milli-l.short_milli ELSE l.rejected_milli END AS rejected_milli,
     (SELECT max(f.promised_on) FROM proc_followups f WHERE f.order_id=d.order_id AND f.promised_on IS NOT NULL AND f.deleted_at IS NULL
      AND (f.schedule_id IS NULL OR f.schedule_id=l.schedule_id) AND f.followed_on<=d.received_on) AS promised_on
     FROM inv_grns d JOIN inv_grn_lines l ON l.grn_id=d.id JOIN mdm_catalog p ON p.id=d.vendor_id
     LEFT JOIN proc_order_schedules x ON x.id=l.schedule_id
     WHERE d.company_id=? AND p.code=? AND d.state='POSTED' AND d.received_on>=? AND d.received_on<=? AND d.deleted_at IS NULL AND l.deleted_at IS NULL`,
    s.c,
    vendor.code,
    from.toISOString().slice(0, 10),
    day,
  );
  const receipts = Map.groupBy(rows, (r) => r.id),
    // Material without a delivery date can be neither on time nor late.
    dated = [...receipts.values()].filter((list) => list.some((r) => r.due_on)),
    onTime = dated.filter((list) =>
      list.every(
        (r) =>
          !r.due_on ||
          r.received_on <= r.due_on ||
          (r.promised_on && r.received_on <= r.promised_on),
      ),
    ).length,
    total = (key) => rows.reduce((n, r) => n + r[key], 0),
    delivered = total("delivered_milli"),
    onTimePercent = share(onTime, dated.length),
    shortPercent = share(total("short_milli"), delivered),
    rejectedPercent = share(total("rejected_milli"), delivered),
    set = settings(s);
  const word =
    receipts.size < 3
      ? "Too few receipts"
      : (dated.length && onTimePercent < set["inv.vendor.on_time_poor"]) ||
          rejectedPercent > set["inv.vendor.rejected_poor"]
        ? "Poor"
        : (!dated.length || onTimePercent >= set["inv.vendor.on_time_good"]) &&
            rejectedPercent <= set["inv.vendor.rejected_good"]
          ? "Good"
          : "Watch";
  return {
    partnerId,
    vendor: vendor.name,
    receipts: receipts.size,
    onTime,
    late: dated.length - onTime,
    onTimePercent,
    shortPercent,
    rejectedPercent,
    word,
  };
}
export function vendorRecord(deps, actor, { partnerId, months = 6 } = {}) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  check(
    can(actor, grnView) || can(actor, orderView),
    403,
    "Stores access denied",
  );
  const s = store(deps, actor),
    n = Number(months);
  check(Number.isInteger(n) && n > 0 && n <= 36, 422, "Check the months");
  check(
    valid(partnerId) && s.find("mdm_catalog", partnerId)?.page === "partners",
    422,
    "Choose a vendor",
  );
  return { months: n, ...recordOf(s, partnerId, n, today(deps)) };
}
