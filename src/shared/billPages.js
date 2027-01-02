// The pages of the Client billing menu that are built. The server leaves out
// every other entry, so that no link opens an empty page. Each prompt sets its
// own line to true together with its page in src/client/modules/bill/index.js.
export const billPages = {
  // ERP-130
  "/bill/settings": true,
  // From Step 11: the ledgers of the project money page
  "/bill/advances": true,
  "/bill/retention": true,
  // ERP-131
  "/bill/home": true,
  "/bill/qs": true,
  // ERP-132
  "/bill/terms": true,
  // ERP-133
  "/bill/mb-entries": true,
  "/bill/client-check": true,
  // ERP-134
  "/bill/client-bills": true,
  "/bill/client-bill-new": true,
  "/bill/bills": true,
  // ERP-135
  "/bill/deductions": true,
  // ERP-136
  "/bill/price-variation": true,
  "/bill/consumption": true,
  // ERP-137
  "/bill/deviations": true,
  "/bill/extra-items": true,
  "/bill/instructions": true,
  // ERP-138
  "/bill/tracker": true,
  "/bill/certifications": true,
  "/bill/certification-new": true,
  "/bill/receipts": true,
  // ERP-139
  "/bill/tax-invoices": true,
  // ERP-140
  "/bill/guarantees": true,
  // ERP-141
  "/bill/back-to-back": false,
  // ERP-142
  "/bill/final": false,
  // ERP-143
  "/bill/portal": false,
  // ERP-144
  "/bill/approvals": false,
  // ERP-145
  "/bill/reports": false,
  // ERP-146
  "/bill/types": true,
  // ERP-147
  "/bill/boq": true,
  // ERP-148
  "/bill/stages/master": true,
};
export const billPageBuilt = (path) =>
  !path.startsWith("/bill/") || billPages[path] === true;
