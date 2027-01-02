// What Site work has to finish before a month can be closed: the daily labour,
// the daily measurement, the hindrances and the progress reports of the month.
import { workHomeFlag } from "../../../shared/site.js";
import { isEnabled } from "../core/flags.js";
import { registerCloseItem } from "../updates/close.js";
const item = (code, title, ownerDesignation, table, day, words) =>
  registerCloseItem({
    department: "Site work",
    module: "site",
    perProject: true,
    enabled: ({ db, config }, c) =>
      isEnabled(db, workHomeFlag, config.mode, c),
    code,
    title,
    ownerDesignation,
    check: (period, project, { db, c }) => ({
      lines: db
        .prepare(
          `SELECT reference FROM ${table} WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND substr(${day},1,7)<=? AND state IN ('DRAFT','SUBMITTED') ORDER BY reference`,
        )
        .all(c, project, period)
        .map((r) => r.reference + " · " + words),
    }),
  });
item("site.labour", "Daily labour of the month checked", "SE", "site_daily_labour", "day", "Not checked");
item("site.measure", "Daily measurement of the month approved", "SE", "site_daily_measure_sheets", "day", "Not approved");
item("site.hindrances", "Hindrances of the month decided", "CM", "site_hindrances", "from_at", "Not decided");
item("site.reports", "Progress reports of the month approved", "SE", "site_dprs", "day", "Not approved");
