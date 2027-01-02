import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { seedPtcSandbox } from "../seeds/demo/ptc-sandbox.js";
import { loadConfig } from "../src/server/platform/config/index.js";
import { openDatabase } from "../src/server/platform/db/index.js";
import { seedDemo } from "../seeds/demo/index.js";
import { seedSiteDprRows } from "../seeds/demo/siteDpr.js";
import { seedSiteLabourRows } from "../seeds/demo/siteLabour.js";
import { seedSiteProductivityRows } from "../seeds/demo/siteProductivity.js";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { seedSiteRequestRows } from "../seeds/demo/siteRequests.js";
import { seedCentres } from "../seeds/demo/centres.js";
import { seedPostings } from "../seeds/demo/postings.js";
import { seedPayables } from "../seeds/demo/payables.js";
import { seedParties } from "../seeds/demo/parties.js";
import { seedBooks } from "../seeds/demo/books.js";
import { seedAssets } from "../seeds/demo/assets.js";
import { seedPayrollPlant } from "../seeds/demo/payrollPlant.js";
import { seedApprovalAlerts } from "../seeds/demo/approvalAlerts.js";
import { seedAccruals } from "../seeds/demo/accruals.js";
import { seedFinStock } from "../seeds/demo/finStock.js";
import { seedGst } from "../seeds/demo/gst.js";
import { seedPayments } from "../seeds/demo/payments.js";
import { seedGuarantees } from "../seeds/demo/guarantees.js";
import { seedProtocol } from "../seeds/demo/protocol.js";
const config = loadConfig();
if (!config.demo)
  throw Error(
    "Demo seeding disabled. Set ERP_DEMO_SEED=true in development or test.",
  );
const db = openDatabase(config.path);
try {
  console.log(
    "Rows written including audit:",
    seedDemo(db, config) +
      seedAccountsPeople(db, config) +
      // The books open last: they post the papers of every step before.
      seedPostings(db, config) +
      // Supplier bills, on the receipts and the books of the steps before.
      seedPayables(db, config) +
      // Payment runs and the limits on cash, on the bills before.
      seedPayments(db, config) +
      // Balances from before the ERP, in a number series of their own.
      seedParties(db, config) +
      // The centres read the books, so they come after them.
      seedCentres(db, config) +
      // The books come last of all.
      seedBooks(db, config) +
      // The employer share of the payroll and the concrete of the plant.
      seedPayrollPlant(db, config) +
      // The fixed assets, their depreciation of November and a sale.
      seedAssets(db, config) +
      // The limits of the approval protocol, after the papers of every step.
      seedProtocol(db, config) +
      // The accruals read the bills and the books.
      seedAccruals(db, config) +
      // The limit of the bank, and the earnest money of an earlier bid.
      seedGuarantees(db, config),
      // GST of November: its rules, five bills and what stands in GSTR-2B.
      seedGst(db, config),
  );
  if (process.argv.includes("--subcontractor-dashboard"))
    console.log(
      "Dashboard scenario rows including audit:",
      seedMaterial({ db, config }),
    );
  // The contract of a tender that is no live project: only when it is asked for.
  if (process.argv.includes("--tender-sandbox"))
    console.log("Tender sandbox rows including audit:", seedPtcSandbox({ db, config }));
  // The labour of December with its cost. It brings the labour that the
  // subcontractors promised, so it comes after the scenario above.
  console.log(
    "Daily labour rows including audit:",
    seedSiteLabourRows(db, config),
  );
  // What the work desk asked Stores for, with materials of its own.
  console.log(
    "Requisitions of the desk, rows including audit:",
    seedSiteRequestRows(db, config),
  );
  // The work of Block C with its norms, before the reports of its days.
  console.log(
    "Productivity rows including audit:",
    seedSiteProductivityRows(db, config),
  );
  // They gather the labour and the measurement, so they come last.
  console.log(
    "Daily progress report rows including audit:",
    seedSiteDprRows(db, config),
  );
  // The opening stock of every store in the books, also of the desk above. It takes
  // the number series of the balances from before the ERP.
  console.log(
    "Opening stock in the books, rows including audit:",
    seedFinStock(db, config),
  );
  // The groups of the chat tell the approvals of every step before, so they come last.
  console.log(
    "Approval alerts, rows including audit:",
    seedApprovalAlerts(db, config),
  );
} finally {
  db.close();
}
