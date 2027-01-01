// The scenario of 17 Dec 2026 at the site: the daily labour (siteLabour.js), the
// daily measurement (siteMeasure.js) and the progress reports (siteDpr.js) of both
// projects. npm run seed:demo writes all of it; seedDemo() leaves the labour and the
// reports out, and the tests that need them ask for them here.
import { seedSiteDprRows } from "./siteDpr.js";
import { seedSiteLabourRows } from "./siteLabour.js";
import { seedSiteMeasureRows } from "./siteMeasure.js";
// True when something was written.
export function seedSiteDay(db, config) {
  const labour = seedSiteLabourRows(db, config);
  return labour + seedSiteMeasureRows(db, config) > 0;
}
// The same day with its progress reports.
export const seedSiteReports = (db, config) => {
  const day = seedSiteDay(db, config);
  return seedSiteDprRows(db, config) > 0 || day;
};
