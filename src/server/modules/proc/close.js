import { registerCloseItem } from "../updates/close.js";
import { isEnabled } from "../core/flags.js";
import { store } from "../updates/store.js";
import { openingFlag } from "../../../shared/procurement.js";
import { titleOf } from "./orderRevisions.js";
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
          `SELECT reference FROM ${table} WHERE company_id=? AND project_id=? AND deleted_at IS NULL ${table === "proc_comparisons" ? "AND work_choice IS NULL" : ""} AND state IN ('SUBMITTED','RETURNED') AND substr(created_at,1,7)<=? ORDER BY reference`,
        )
        .all(c, project, period)
        .map((r) => r.reference + " · Waiting for a decision");
    const changes = db
      .prepare(
        "SELECT r.*,o.reference FROM proc_order_revisions r JOIN proc_orders o ON o.id=r.order_id WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL AND o.deleted_at IS NULL AND r.state IN ('SUBMITTED','RETURNED') AND substr(r.created_at,1,7)<=? ORDER BY o.reference",
      )
      .all(c, project, period)
      .map(
        (r) => r.reference + " · " + titleOf(r) + " · Waiting for a decision",
      );
    return {
      lines: [...open("proc_comparisons"), ...open("proc_orders"), ...changes],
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
