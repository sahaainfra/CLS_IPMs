// The scenario of 17 Dec 2026 at the site: the daily labour (siteLabour.js) and the
// daily measurement (siteMeasure.js) of both projects. npm run seed:demo writes both;
// seedDemo() leaves the labour out, and the tests that need it ask for it here.
import { seedSiteLabourRows } from "./siteLabour.js";
import { seedSiteMeasureRows } from "./siteMeasure.js";
// True when something was written.
export function seedSiteDay(db, config) {
  const labour = seedSiteLabourRows(db, config);
  return labour + seedSiteMeasureRows(db, config) > 0;
}
