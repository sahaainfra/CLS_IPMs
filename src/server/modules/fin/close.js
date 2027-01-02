import { bcaFlag } from "../../../shared/budgetActual.js";
import { isEnabled } from "../core/flags.js";
import { registerCloseItem } from "../updates/close.js";
// The cost of a month is complete when its accruals are confirmed (ERP-182). The
// month close of Accounts (ERP-185) reads the same run.
export const accrualClose = {
  code: "fin.accruals",
  module: "fin",
  department: "Accounts",
  title: "Accruals of the month",
  ownerDesignation: "ACCMGR",
  perProject: true,
  enabled: ({ db, config }, c) => isEnabled(db, bcaFlag, config.mode, c),
  check(period, project, { db, c }) {
    const run = db
      .prepare(
        "SELECT state FROM fin_accrual_runs WHERE company_id=? AND project_id=? AND month=? AND deleted_at IS NULL",
      )
      .get(c, project, period);
    return {
      lines:
        run?.state === "CONFIRMED"
          ? []
          : [run ? "Accruals not confirmed" : "Accruals not run"],
    };
  },
};
registerCloseItem(accrualClose);
