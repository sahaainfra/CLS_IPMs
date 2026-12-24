import { registerCloseItem } from "../updates/close.js";
import { isEnabled } from "../core/flags.js";
import { store } from "../updates/store.js";
import { openingFlag } from "../../../shared/procurement.js";
import { deliveries, monthOf } from "./home.js";
const common = {
  department: "Procurement",
  module: "proc",
  ownerDesignation: "PROCMGR",
  perProject: true,
  enabled: ({ db, config }, c) => isEnabled(db, openingFlag, config.mode, c),
};
registerCloseItem({
  ...common,
  code: "proc.orders",
  title: "Orders and comparative statements decided",
  check(period, project, { db, c }) {
    const open = (table) =>
      db
        .prepare(
          `SELECT reference FROM ${table} WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state IN ('SUBMITTED','RETURNED') AND substr(created_at,1,7)<=? ORDER BY reference`,
        )
        .all(c, project, period)
        .map((r) => r.reference + " · Waiting for a decision");
    return {
      lines: [...open("proc_comparisons"), ...open("proc_orders")],
    };
  },
});
registerCloseItem({
  ...common,
  code: "proc.deliveries",
  title: "Late deliveries followed up",
  check(period, projectId, ctx) {
    const g = { s: store(ctx, { companyId: ctx.c }), projectId },
      end = monthOf(period, 1) + "-01";
    return {
      lines: [
        ...new Set(
          deliveries(g)
            .filter(
              (d) => d.due_on < end && !(d.followed && d.followed >= d.due_on),
            )
            .map((d) => d.reference + " · Late delivery without a follow-up"),
        ),
      ],
    };
  },
});
