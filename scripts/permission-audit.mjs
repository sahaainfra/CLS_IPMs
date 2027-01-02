import { assetRoutes } from "../src/server/modules/fin/assets/routes.js";
import { payrollPlantRoutes } from "../src/server/modules/fin/payrollPlant.js";
import { stockRoutes } from "../src/server/modules/fin/stock/routes.js";
import { centreRoutes } from "../src/server/modules/fin/centres/routes.js";
import { receivableRoutes } from "../src/server/modules/fin/arRoutes.js";
import {planRoutes} from "../src/server/modules/plan/index.js";
import {budgetRoutes} from "../src/server/modules/bud/index.js";
import {projectRoutes} from "../src/server/modules/proj/routes.js";
import {reportPaths} from "../src/server/modules/rmc/reports.js";
import {pageRoutes} from "../src/server/modules/pay/routes.js";
import {payHomePath} from "../src/server/modules/pay/home.js";
import {opsRoutes} from "../src/server/modules/ops/index.js";
import {projectRoutes as packRoutes} from "../src/server/modules/ops/projectBackups.js";
import {updateRoutes} from "../src/server/modules/updates/index.js";
import {agenticRoutes} from "../src/server/modules/ui/agentic.js";
import {eventRoutes} from "../src/server/platform/events/routes.js";
import { payPath, payView } from "../src/server/modules/pay/index.js";
import { hrRoutes } from "../src/server/modules/hr/routes.js";
import { hrHomePath } from "../src/server/modules/hr/home.js";
import { hrPath, hrPermissions } from "../src/server/modules/hr/index.js";
import {
  reportRoutes,
  reportPermissions,
} from "../src/server/modules/core/reports.js";
import { adminRoutes } from "../src/server/modules/core/routes.js";
import { calendarRoutes } from "../src/server/modules/core/calendarRoutes.js";
import { signatureRoutes } from "../src/server/modules/core/signatures.js";
import { formatRoutes } from "../src/server/modules/core/documentFormats.js";
import { themeRoutes } from "../src/server/modules/core/theme.js";
import { wordRoutes } from "../src/server/modules/core/words.js";
import { homePath, homePermission } from "../src/server/modules/core/home.js";
import { setupPath } from "../src/server/modules/core/setup.js";
import { projectPath } from "../src/server/modules/proj/index.js";
import { msgRoutes } from "../src/server/modules/msg/index.js";
import { phoneRoutes } from "../src/server/modules/ui/index.js";
import {
  homeRoutes,
  preferenceRoutes,
  navigationRoutes,
} from "../src/server/modules/ui/index.js";
import { previewPath } from "../src/server/modules/core/numbering/index.js";
import { numberSeries } from "../seeds/demo/numbering.js";
import { fileRoutes } from "../src/server/modules/core/files/index.js";
import {
  revisionRoutes,
  demoRoute,
  demoAction,
} from "../src/server/modules/core/revisions.js";
import { routes as workflowRoutes } from "../src/server/modules/eng/index.js";
import assert from "node:assert/strict";
import express from "express";
import { routes, authAliases } from "../src/server/modules/iam/index.js";
import { registry } from "../src/server/modules/registry.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
const db = openDatabase(":memory:");
migrateUp(db);
assert.equal(reportRoutes.length, 8);
assert.deepEqual(baseline["core.company.manage"], ["SYSADM"]);
for (const key of Object.values(reportPermissions))
  assert.ok(Object.hasOwn(baseline, key), key);
assert.deepEqual(baseline["core.report.downloads"], ["SYSADM"]);
assert.equal(
  db.prepare("SELECT count(*) n FROM core_signoff_chains").get().n,
  26,
);
const roles = new Set(
  db
    .prepare("select id from iam_roles")
    .all()
    .map((r) => r.id),
);
for (const [name, list] of Object.entries(baseline)) {
  assert.ok(list.length, name);
  for (const role of list)
    assert.ok(roles.has(role), name + " unknown role " + role);
}
for (const row of db
  .prepare("SELECT id,permission,flag FROM ui_navigation_entries")
  .all()) {
  assert.ok(Object.hasOwn(baseline, row.permission), row.id);
  assert.ok(
    db.prepare("SELECT 1 FROM core_feature_flags WHERE flag=?").get(row.flag),
    row.id,
  );
}
const router = express.Router();
for (const mod of registry)
  mod.mount(router, { db, config: { mode: "test", demo: true } });
import {payRoutes} from "../src/server/modules/pay/reportRoutes.js";
const expected = new Set(["get /health", "get " + previewPath]);
assert.ok(Object.hasOwn(baseline, "proj.project.view"));
expected.add("get " + projectPath);
for(const [method,path] of projectRoutes)expected.add(method+" "+path);
for(const [method,path,right] of [...budgetRoutes,...planRoutes]){assert.ok(Object.hasOwn(baseline,right));expected.add(method+" "+path)}
expected.add("get /ui/my-day");
for(const [method,path,key] of [...updateRoutes,...opsRoutes,...packRoutes,...pageRoutes]){assert.ok(baseline[key]);expected.add(method+" "+path);}
for(const [method,path] of agenticRoutes)expected.add(method+" "+path);
for(const [path,key] of eventRoutes){ assert.ok(baseline[key]); expected.add("get "+path); }
assert.ok(Object.hasOwn(baseline, payView));
for (const [path] of payRoutes) expected.add("get "+path);
expected.add("get /pay/my-statement");
for(const action of ["register","home","list","record"]) expected.add("get /rmc/"+action);
expected.add("post /rmc/remind");
expected.add("get /inv/issues");
expected.add("get /plant/register");
import {energyRoutes} from "../src/server/modules/rmc/powerRoutes.js";
for(const [method,path] of energyRoutes)expected.add(method+" "+path);
for(const path of reportPaths)expected.add("get "+path);
import {catalog as estimateReports} from "../src/server/modules/est/reportCatalog.js";
for(const entry of estimateReports) for(const key of entry.permissions) assert.ok(Object.hasOwn(baseline,key),key);
import {pricingRoutes} from "../src/server/modules/est/pricingRoutes.js";
for(const [method,path,...keys] of pricingRoutes()){
 for(const key of keys)assert.ok(Object.hasOwn(baseline,key),key);
 expected.add(method+" "+path);
}
import {homeRoutes as estimateRoutes} from "../src/server/modules/est/routes.js";
import {pageRoutes as estPageRoutes} from "../src/server/modules/est/pages.js";
for(const [method,path] of [...estimateRoutes,...estPageRoutes])expected.add(method+" "+path);
for(const path of ["/est/register","/est/rates"])expected.add("get "+path);
import {rmcRoutes} from "../src/server/modules/rmc/routes.js";
for(const [method,path] of rmcRoutes)expected.add(method+" "+path);
import {plantRoutes} from "../src/server/modules/plant/routes.js";
for(const [method,path] of plantRoutes)expected.add(method+" "+path);
import {visitRoutes} from "../src/server/modules/plant/visitRoutes.js";
import {billRoutes} from "../src/server/modules/plant/billRoutes.js";
import { payableRoutes } from "../src/server/modules/fin/apRoutes.js";
import { bookRoutes } from "../src/server/modules/fin/books/routes.js";
import { protocolRoutes } from "../src/server/modules/fin/protocolRoutes.js";
import { alertFiles, alertRoutes } from "../src/server/platform/notify/approval-alerts/routes.js";
import { budgetActualRoutes } from "../src/server/modules/fin/budgetRoutes.js";
import { guaranteeRoutes } from "../src/server/modules/fin/guarantees/routes.js";
import { gstRoutes } from "../src/server/modules/fin/gst/routes.js";
import { paymentFiles, paymentRoutes } from "../src/server/modules/fin/paymentRoutes.js";
import {procRoutes} from "../src/server/modules/proc/routes.js";
import {vendorRoutes} from "../src/server/modules/proc/index.js";
// The page of a vendor has no login: its secret address is the only key.
for(const [method,path] of vendorRoutes)expected.add(method+" "+path);
expected.add("post /proc/orders/:id/vendor-link");
import {financeRoutes,otherFinanceRoutes} from "../src/server/modules/fin/routes.js";
for(const [method,path] of [...visitRoutes,...billRoutes,...financeRoutes,...otherFinanceRoutes])expected.add(method+" "+path);
import {ctrRoutes} from "../src/server/modules/ctr/routes.js";
import {commentRoutes} from "../src/server/modules/ui/comments.js";
import {enggRoutes} from "../src/server/modules/engg/routes.js";
import {siteRoutes} from "../src/server/modules/site/routes.js";
import {bimRoutes} from "../src/server/modules/bim/routes.js";
import {qaRoutes} from "../src/server/modules/qa/routes.js";
import {hseRoutes} from "../src/server/modules/hse/routes.js";
import {bdRoutes} from "../src/server/modules/bd/routes.js";
import {billRoutes as clientBillRoutes} from "../src/server/modules/bill/routes.js";
import {shutRoutes} from "../src/server/modules/shut/routes.js";
import {invRoutes} from "../src/server/modules/inv/routes.js";
import {retentionRoutes} from "../src/server/modules/fin/retention/routes.js";
// One line for each module, so that prompts built side by side join easily.
const moduleRoutes=[
  stockRoutes,
  payableRoutes,
  centreRoutes,
  payrollPlantRoutes,
  retentionRoutes,
  assetRoutes,
  bookRoutes,
  budgetActualRoutes,
  guaranteeRoutes,
  gstRoutes,
  paymentRoutes,
  receivableRoutes,
  paymentFiles,
  protocolRoutes,
  alertRoutes,
  alertFiles,
  procRoutes,
  invRoutes,
  ctrRoutes,
  enggRoutes,
  bimRoutes,
  qaRoutes,
  hseRoutes,
  siteRoutes,
  bdRoutes,
  clientBillRoutes,
  shutRoutes,
  commentRoutes,
];
for(const [method,path,permission] of moduleRoutes.flat()){assert.ok(Object.hasOwn(baseline,permission),path);expected.add(method+" "+path);}
// The link in a balance letter is the key of its page: the subcontractor has no login.
for(const step of ["open","code","answer"])expected.add("post /ctr/balance-answers/"+step);
expected.add("get /plant/home");
expected.add("get /plant/list");
expected.add("get /plant/record");
expected.add("get /mdm/register");
import { mdmRoutes } from "../src/server/modules/mdm/routes.js";
import { partnerRoutes } from "../src/server/modules/mdm/partnerRoutes.js";
import { libraryRoutes } from "../src/server/modules/mdm/sorRoutes.js";
import { importRoutes } from "../src/server/modules/mdm/sorImportRoutes.js";
for(const [method,path,right] of importRoutes){assert.ok(Object.hasOwn(baseline,right));expected.add(method+" "+path);}
for(const [method,path,right] of libraryRoutes){assert.ok(Object.hasOwn(baseline,right));expected.add(method+" "+path);}
import { basicRoutes } from "../src/server/modules/mdm/basicRoutes.js";
for(const [method,path,right] of [...libraryRoutes,...basicRoutes]){assert.ok(Object.hasOwn(baseline,right));expected.add(method+" "+path);}
for(const [method,path,right] of partnerRoutes){assert.ok(Object.hasOwn(baseline,right));expected.add(method+" "+path);}
for(const [method,path] of mdmRoutes)expected.add(method+" "+path);
expected.add("get " + payPath);
expected.add("get "+payHomePath);
expected.add("get " + hrPath);
expected.add("get " + hrHomePath);
for(const [method,path,,key] of hrRoutes){ assert.ok(Object.hasOwn(baseline,key));expected.add(method+" "+path); }
for (const key of hrPermissions) assert.ok(Object.hasOwn(baseline, key));
assert.ok(Object.hasOwn(baseline, "core.setup.view"));
expected.add("get " + setupPath);
for (const [method, path, permission] of adminRoutes) {
  assert.ok(Object.hasOwn(baseline, permission));
  expected.add(method + " " + path);
}
for (const [method, path, permission] of [...wordRoutes, ...themeRoutes, ...calendarRoutes, ...formatRoutes, ...signatureRoutes]) {
  // The check page of a paper is open to whoever holds the paper.
  assert.ok(Object.hasOwn(baseline, permission) || (permission === null && path === "/core/signature/check/:code"));
  expected.add(method + " " + path);
}
console.log(adminRoutes.length, "company administration routes checked");
assert.ok(Object.hasOwn(baseline, homePermission));
expected.add("get " + homePath);
for (const [method, path, permission] of msgRoutes) {
  assert.ok(Object.hasOwn(baseline, permission));
  expected.add(method + " " + path);
}
for (const { createPermission } of numberSeries)
  assert.ok(Object.hasOwn(baseline, createPermission), createPermission);
console.log(
  "1 numbering preview checked across",
  numberSeries.length,
  "series",
);
for (const [method, path, action, access] of fileRoutes) {
  assert.ok(Object.hasOwn(baseline, access), action);
  expected.add(method + " " + path);
}
console.log(fileRoutes.length, "files and audit routes checked");
for (const [method, path, action, access] of [
  ...revisionRoutes,
  demoRoute,
  demoAction,
]) {
  assert.ok(Object.hasOwn(baseline, access), action);
  expected.add(method + " /core" + path);
}
console.log("4 revision reads and 2 demo writes checked");
for (const [method, path, action, access] of workflowRoutes) {
  assert.ok(Object.hasOwn(baseline, access), action);
  expected.add(method + " /workflow" + path);
}
console.log(workflowRoutes.length, "workflow routes checked");
for (const [method, path, action, access] of routes) {
  assert.ok(
    access === "public" || Object.hasOwn(baseline, access),
    action + " missing permission",
  );
  expected.add(method + " /iam" + path);
}
for (const [method, path, action, access] of authAliases) {
  assert.ok(access === "public" || Object.hasOwn(baseline, access), action);
  expected.add(method + " " + path);
}
console.log(authAliases.length, "auth aliases checked");
for (const [method, path, permission] of [
  ...preferenceRoutes,
  ...phoneRoutes,
  ...navigationRoutes,
]) {
  assert.ok(Object.hasOwn(baseline, permission));
  expected.add(method + " /ui" + path);
}
for (const [path, permission] of homeRoutes) {
  assert.ok(Object.hasOwn(baseline, permission), path);
  expected.add("get /ui" + path);
}
console.log(homeRoutes.length, "UI home routes checked");
for (const [method, path] of reportRoutes)
  expected.add(method + " /core/" + path);
console.log(expected.size,"registered method and path pairs");
for (const layer of router.stack) {
  const route = layer.route; if(!route)continue;
  for (const method of Object.keys(route.methods))
    assert.ok(expected.delete(method + " " + route.path), route.path);
}
assert.equal(expected.size, 0);
db.close();
console.log(
  routes.length,
  "IAM routes checked,",
  roles.size,
  "roles,",
  Object.keys(baseline).length,
  "permissions",
);
