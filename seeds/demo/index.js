import {seedWoRevision} from "./woRevision.js";
import {seedWorkOrders} from "./workOrders.js";
import {seedExtraWork} from "./billDeviations.js";
import { seedWorkRfqs } from "./workRfqs.js";
import {seedWords} from "./words.js";
import {seedRegistrations} from "./registrations.js";
import { seedPartners } from "./partners.js";
import { seedHsePenaltyRows } from "./hsePenalties.js";
import { seedCalendar } from "./calendar.js";
import {seedPayPages} from "./pay-pages.js";
import {provision} from "../../src/server/modules/iam/provision.js";
import { ensureSchedules } from "../../src/server/modules/ops/projectBackups.js";
import { seedCaptures } from "./captures.js";
import { seedHome } from "./home.js";

import { seedRevisions } from "./revisions.js";
import { seedWorkflow } from "./workflow.js";

import { seedTwoProjects } from "./two-projects.js";
import { transaction } from "../../src/server/platform/db/index.js";
export function seedDemo(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  if (!config.password?.trim())
    throw Error("DEMO_PASSWORD is required for demo users");
  return transaction(db, () => {
    const changes = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = changes();
    seedTwoProjects(db, {
      NODE_ENV: config.mode,
      ERP_DEMO_SEED: String(config.demo),
      DEMO_PASSWORD: config.password,
    },config.fileRoot,config.baselineOnly,config.skipPlanning,config.skipFinance,config.skipProcurement);
    if(!config.baselineOnly&&!config.skipPlanning&&!config.skipFinance&&!config.skipProcurement){seedRegistrations(db,config);seedPartners(db,config);}
    // The subcontractor answers its debit note: after its registration.
    if(!config.baselineOnly&&!config.skipPlanning&&!config.skipFinance&&!config.skipProcurement)seedHsePenaltyRows(db,config);
    seedWorkflow(db, config);
    seedRevisions(db, config);
    seedHome(db, config);
    seedCaptures(db, config);
    seedPayPages(db,config);
    for (const [login,name,role] of [["it.admin","IT Admin","ITADMIN"],["super.admin","Super Admin","SUPERADMIN"]]) provision(db,{company:"CLS",login,name,role,mobile:null,projects:[null],password:config.password});
    seedCalendar(db, config);
    if(!config.baselineOnly)seedWords(db,config);
    if(!config.baselineOnly&&!config.skipPlanning&&!config.skipFinance&&!config.skipProcurement){seedWorkRfqs(db,config);seedWorkOrders(db,config);seedWoRevision(db,config);}
    if(!config.baselineOnly)seedExtraWork(db,config);
    ensureSchedules({db},{companyId:"CLS",userId:"seed"});
    return changes() - before;
  });
}
