// The month close of Shuttering: every paper is decided and nothing is left on
// the road. What stays open from an earlier month is there again.
import { moveStates, shutFlag } from "../../../shared/shuttering.js";
import { isEnabled } from "../core/flags.js";
import { registerCloseItem } from "../updates/close.js";
import { offset, store } from "../updates/store.js";
export const openPapers = (s, projectId, period) =>
  s
    .all(
      `SELECT reference,state FROM shut_moves WHERE company_id=? AND (project_id=? AND kind IN ('LOSS','TRANSFER') AND state IN ('SUBMITTED','RETURNED')
       OR to_project_id=? AND state='DISPATCHED') AND day<=? AND deleted_at IS NULL ORDER BY reference`,
      s.c,
      projectId,
      projectId,
      // The last day of the month.
      offset(offset(period + "-28", 4).slice(0, 7) + "-01", -1),
    )
    .map((r) => r.reference + " · " + moveStates[r.state]);
registerCloseItem({
  department: "Stores",
  module: "shut",
  ownerDesignation: "SK",
  perProject: true,
  enabled: ({ db, config }, c) => isEnabled(db, shutFlag, config.mode, c),
  code: "shut.papers",
  title: "Shuttering papers decided and transfers received",
  check: (period, projectId, ctx) => ({
    lines: openPapers(store(ctx, { companyId: ctx.c }), projectId, period),
  }),
});
