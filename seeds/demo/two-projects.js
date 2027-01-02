import {seedFinSetupRows} from "./fin.js";
export {seedFinSetupRows};
import {seedPlanRows} from "./plan.js";
export {seedPlanRows};
import {seedBudRows} from "./bud.js";
export {seedBudRows};
import {seedProjectReports,seedProjBillingRows} from "./proj-billing.js";
export {seedProjBillingRows};
import {seedProjSetupRows} from "./proj-setup.js";
export {seedProjSetupRows};
import {seedCoordination} from "./coordination.js";
import {seedProjRows} from "./proj.js";
export {seedProjRows};
import {seedEstRows} from "./est.js";
import {seedRmcRows} from "./rmc.js";
import { payrollPeriods } from "./pay.js";
import { withPay } from "../../src/server/modules/pay/index.js";
import { provisionPeriod } from "../../src/server/modules/pay/provision.js";
import {provisionFence} from "../../src/server/modules/hr/evidence.js";
import { seedCases } from "./hr-cases.js";
import { seedEntries } from "./hr-entries.js";
import { seedDevelopment } from "./hr-development.js";
import { writeLabour } from "../../src/server/modules/hr/labour.js";
import { writeLeave } from "../../src/server/modules/hr/leave.js";
import { writeRequest } from "../../src/server/modules/hr/requests.js";
import {
  linkPunchProfile,
  writePunch,
} from "../../src/server/modules/hr/punches.js";
import { writeAttendance } from "../../src/server/modules/hr/attendance.js";
import { workflow as hrFlow } from "../../src/server/platform/workflow/service.js";
import { writeRecruitment } from "../../src/server/modules/hr/recruitment.js";
import { hrProjects } from "./hr.js";
import { provisionHr, withHr } from "../../src/server/modules/hr/index.js";
import { designations } from "./designations.js";
import { provisionDirectory } from "../../src/server/modules/iam/directory.js";
import { accessProjects } from "./iam.js";
import { provisionAccess } from "../../src/server/modules/iam/access.js";
import { setups } from "./core.js";
import { provisionSetup } from "../../src/server/modules/core/setup.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { transaction } from "../../src/server/platform/db/index.js";
import { identity } from "../../src/server/platform/authz/index.js";
import { createCompany } from "../../src/server/modules/core/demo.js";
import { createProject } from "../../src/server/modules/proj/index.js";
import { seedUsers } from "./users.js";
import { seedFlags } from "./flags.js";
import { seedNumbering } from "./numbering.js";
import { projects } from "./catalog.js";
export { projects, people } from "./catalog.js";

const actor = (db, login) =>
  identity(
    db,
    db
      .prepare(
        "SELECT * FROM iam_users WHERE company_id='CLS' AND demo=1 AND login=? AND deleted_at IS NULL",
      )
      .get(login),
  );

export function seedCoreRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  function populate() {
    const before = db.prepare("SELECT total_changes() AS n").get().n;
    const maker = actor(db, "admin.cls"),
      approver = actor(db, "sridhar.v");
    for (const setup of setups)
      provisionSetup({ db, config }, maker, approver, setup);
    return db.prepare("SELECT total_changes() AS n").get().n - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
export function seedIamRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = count();
    const maker = actor(db, "sridhar.v"),
      admin = actor(db, "admin.cls");
    provisionDirectory(db, maker, accessProjects, designations);
    for (const data of accessProjects)
      provisionAccess({ db, config }, maker, {
        ...data,
        manager: actor(db, data.manager),
        admin,
      });
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
export function seedHrRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = count();
    const hr = actor(db, "suresh.k"),
      maker = actor(db, "swathi.g");
    for (const data of hrProjects) {
      provisionHr({ db, config }, hr, maker, {
        ...data,
        manager: actor(db, data.manager),
      });
      const { projectId, attendance } = data;
      const deps = withHr({ db, config });
      const manager = actor(db, data.manager);
      const { employee, effectiveFrom, induction } = attendance;
      if (
        !db
          .prepare(
            "SELECT 1 FROM hr_onboarding h JOIN hr_people p ON p.id=h.id WHERE p.company_id=? AND p.project_id=? AND p.code=?",
          )
          .get(hr.companyId, projectId, employee)
      )
        writeAttendance(
          deps,
          hr,
          "onboarding:update",
          { projectId, induction, safetyKit: false, version: 0 },
          "demo-check-" + projectId,
          employee,
        );
      let policyId;
      for (const kind of ["shifts", "policies", "assignments"]) {
        const key = "demo-" + projectId + "-" + kind;
        const input =
          kind === "assignments"
            ? { employee, policyId, effectiveFrom }
            : attendance[kind];
        const rule = writeAttendance(
          deps,
          maker,
          kind + ":create",
          { projectId, ...input },
          key,
        );
        if (kind === "policies") policyId = rule.id;
        if (
          db
            .prepare(
              "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='HR_ATTENDANCE' AND doc_id=?",
            )
            .get(hr.companyId, rule.id)
        )
          continue;
        let decision = writeAttendance(
          deps,
          maker,
          kind + ":submit",
          { projectId, version: 1 },
          key + "-submit",
          rule.id,
        );
        for (const reviewer of [manager, hr])
          decision = hrFlow(deps).transition(
            reviewer,
            decision.taskId,
            "act",
            { action: "approve" },
            key + "-" + reviewer.userId,
          );
      }
      const lake = projectId === "LVR-A";
      provisionFence(deps,hr,projectId,lake?17400000:15830000,lake?78480000:78050000,250)
      linkPunchProfile(
        deps,
        hr,
        projectId,
        hr.userId,
        lake ? "E1011" : "E2003",
        lake,
      );
      linkPunchProfile(
        deps,
        hr,
        projectId,
        maker.userId,
        lake ? "E1002" : "E2010",
        lake,
      );
      const punch = {
        projectId,
        direction: "in",
        day: data.asOf,
        time: lake ? "08:00" : "20:00",
      };
      writePunch(
        deps,
        hr,
        "crew-punch",
        { ...punch, crew: "Own workers", headcount: lake ? 18 : 12 },
        "seed-crew-" + projectId,
      );
      writePunch(
        deps,
        hr,
        "kiosk",
        { ...punch, person: lake ? "E1011" : "E2003" },
        "seed-staff-" + projectId,
      );
      writePunch(
        deps,
        hr,
        "kiosk",
        {
          ...punch,
          person: lake ? "E1003" : "E2001",
          day: lake ? "2026-12-17" : data.asOf,
          time: lake ? "08:04" : "20:25",
        },
        "seed-kiosk-" + projectId,
      );
      for (const [kind, fields] of [
        [
          "regularisation",
          {
            person: lake ? "E1003" : "E2003",
            start: lake ? "2026-12-17" : data.asOf,
            arrival: lake ? "08:04" : "20:00",
            departure: lake ? "17:00" : "05:00",
            reason: "Missing exit punch",
          },
        ],
        [
          "overtime",
          {
            person: lake ? "E1007" : "E2001",
            start: data.asOf,
            hoursMilli: lake ? 1500 : 2000,
            reason: lake ? "Concrete pour" : "Bridge inspection",
          },
        ],
        [
          "leave",
          {
            person: lake ? "E1002" : "E2002",
            start: "2027-01-04",
            end: lake ? "2027-01-05" : "2027-01-04",
            leaveType: "Annual leave",
            reason: "Family visit",
          },
        ],
      ]) {
        const key = "demo-" + projectId + "-" + kind;
        const draft = writeRequest(
          deps,
          hr,
          kind + ":create",
          { projectId, ...fields },
          key,
        );
        if (
          kind === "leave" ||
          db
            .prepare(
              "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='HR_REQUEST' AND doc_id=?",
            )
            .get(hr.companyId, draft.id)
        )
          continue;
        const flow = writeRequest(
          deps,
          maker,
          kind + ":submit",
          { projectId, version: 1 },
          key + "-submit",
          draft.id,
        );
        if (kind === "overtime")
          hrFlow(deps).transition(
            manager,
            flow.taskId,
            "act",
            { action: "approve" },
            key + "-review",
          );
      }
      const reviewed = (type, id) =>
        db
          .prepare(
            "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=?",
          )
          .get(hr.companyId, type, id);
      function approveDocument(flow, key) {
        for (const reviewer of [manager, hr])
          flow = hrFlow(deps).transition(
            reviewer,
            flow.taskId,
            "act",
            { action: "approve" },
            key + "-" + reviewer.userId,
          );
      }
      seedDevelopment(deps, hr, maker, projectId, reviewed, approveDocument);
      seedEntries(deps, hr, maker, projectId);
      seedCases(deps, hr, maker, projectId, [
        manager,
        actor(db, "lakshmi.v"),
        actor(db, "mahesh.r"),
      ]);
      const wageKey = "demo-wage-" + projectId;
      const rate = writeLabour(
        deps,
        maker,
        "wage-create",
        {
          projectId,
          name: lake ? "Mason" : "Helper",
          skill: lake ? "Skilled" : "Unskilled",
          effective: "2026-12-01",
          dailyPaise: lake ? 95000 : 65000,
          minimumPaise: lake ? 85000 : 60000,
        },
        wageKey,
      );
      if (!reviewed("HR_WAGE", rate.id))
        approveDocument(
          writeLabour(
            deps,
            maker,
            "wage-submit",
            { projectId, version: 1 },
            wageKey + "-submit",
            rate.id,
          ),
          wageKey,
        );
      for (const [name, entitlementMilli, capMilli] of [
        ["Annual leave", 18000, 6000],
        ["Casual leave", 12000, 0],
      ]) {
        const key = "demo-leave-rule-" + projectId + "-" + name.split(" ")[0];
        const rule = writeLeave(
          deps,
          maker,
          "rule-create",
          { projectId, name, year: 2026, entitlementMilli, capMilli },
          key,
        );
        if (!reviewed("HR_LEAVE_RULE", rule.id))
          approveDocument(
            writeLeave(
              deps,
              maker,
              "rule-submit",
              { projectId, version: 1 },
              key + "-submit",
              rule.id,
            ),
            key,
          );
      }
      for (const personal of [true, false]) {
        const key =
          "demo-leave-" + projectId + (personal ? "-draft" : "-approved");
        const draft = writeRequest(
          { ...deps, historicalSeed:true },
          hr,
          "leave:create",
          {
            projectId,
            person: personal
              ? lake
                ? "E1011"
                : "E2003"
              : lake
                ? "E1002"
                : "E2010",
            start: personal ? "2026-12-28" : "2026-12-07",
            end: personal ? "2026-12-29" : lake ? "2026-12-10" : "2026-12-09",
            leaveType: personal ? "Annual leave" : "Casual leave",
            reason: personal ? "Family visit" : "Personal work",
          },
          key,
        );
        if (!personal && !reviewed("HR_WORK", draft.id))
          approveDocument(
            writeRequest(
              {...deps,historicalSeed:true},
              maker,
              "leave:submit",
              { projectId, version: 1 },
              key + "-submit",
              draft.id,
            ),
            key,
          );
      }
      for (const [
        name,
        designation,
        experienceMilli,
        stage,
        requisition,
        payPaise,
        joining,
        submit,
      ] of data.applicants) {
        const key = "demo-" + projectId + "-" + name.replaceAll(" ", "-");
        const candidate = writeRecruitment(
          { db, config },
          hr,
          "createCandidate",
          { projectId, name, designation, experienceMilli, stage, requisition },
          key,
        );
        if (payPaise) {
          const offer = writeRecruitment(
            { db, config },
            maker,
            "createOffer",
            { projectId, candidateId: candidate.id, payPaise, joining },
            key + "-offer",
          );
          if (submit)
            writeRecruitment(
              withHr({ db, config }),
              maker,
              "submitOffer",
              { projectId, version: offer.version },
              key + "-submit",
              offer.id,
            );
        }
      }
    }
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
export function seedPayRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = count();
    const maker = actor(db, "swathi.g");
    const reviewers = [actor(db, "suresh.k"), actor(db, "ravi.s")];
    const periods = payrollPeriods(maker, actor(db, "ramesh.p"), actor(db, "venkat.s"));
    const deps = withPay({ db, config });
    for (const period of periods)
      provisionPeriod(deps, maker, period, reviewers);
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
import {seedReportRows} from "./pay-reports.js";
import {seedProcRows} from "./proc.js";
import {seedGrnRows,seedInvRows} from "./inv.js";
import {seedIssueRows,seedReqRows,seedTransferRows,seedCountRows,seedReconRows} from "./inv-work.js";
import {seedCtrRows} from "./ctr.js";
import {seedEnggRows} from "./engg.js";
import {seedBdRows} from "./bd.js";
import {seedBillRows} from "./bill.js";
import {seedBillDeductions} from "./billDeductions.js";
import {seedBillLimits} from "./billDeviations.js";
import {seedBillingTypes,seedTypeRows} from "./bill-types.js";
import {seedBillPrice} from "./billPrice.js";
import {seedBillCertification} from "./billCert.js";
import {seedBillGuarantees} from "./billGuarantees.js";
import { seedBillInvoices } from "./billInvoice.js";
import {seedGuaranteeNumbers} from "./guarantees.js";
import {seedShutRows} from "./shut.js";
import {seedBimRows,seedBimReading} from "./bim.js";
import {seedQaRows} from "./qa.js";
import { seedQaTestRows } from "./qaTests.js";
import { seedQaAdditionRows } from "./qaAdditions.js";
import { seedQaContractRows } from "./qaContract.js";
import {seedHseRows} from "./hse.js";
import {seedHseWorkerRows} from "./hseWorkers.js";
import {seedMdmRows} from "./mdm.js";
import {seedPlantRows} from "./plant.js";
export {seedEnggRows};
import {seedSiteRows} from "./site.js";
export {seedSiteRows};
import {seedSiteDeskRows} from "./siteDesk.js";
import {seedSiteMeasureRows} from "./siteMeasure.js";
import {seedClientBook} from "./clientBook.js";
export {seedMdmRows,seedPlantRows,seedRmcRows,seedEstRows};
export const moduleRows = [
  seedCoreRows,
  seedIamRows,
  seedHrRows,
  seedPayRows,
  seedReportRows,
  seedMdmRows,
  seedPlantRows,
  seedRmcRows,
  seedEstRows,
  seedProjRows,
  seedCoordination,
  seedProjSetupRows,
  seedProjBillingRows,
  seedProjectReports,
  seedBudRows,
  seedPlanRows,
  seedFinSetupRows,
  seedProcRows,
  seedInvRows,
  seedGrnRows,
  seedIssueRows,
  seedReqRows,
  seedTransferRows,
  seedCountRows,
  seedReconRows,
  seedCtrRows,
  seedEnggRows,
  seedSiteRows,
  seedSiteDeskRows,
  seedBdRows,
  seedBillingTypes,
  seedBillRows,
  seedTypeRows,
  seedShutRows,
  seedBimRows,
  seedBimReading,
  seedQaRows,
  // After Quality: a row waits for the hold points of its place.
  seedSiteMeasureRows,
  seedQaTestRows,
  seedQaAdditionRows,
  seedQaContractRows,
  seedHseRows,
  seedHseWorkerRows,
  seedClientBook,
  seedBillDeductions,
  seedBillPrice,
  seedBillLimits,
  seedBillCertification,
  seedBillGuarantees,
  seedBillInvoices,
  seedGuaranteeNumbers,
];
export function seedTwoProjects(db, env = process.env,fileRoot=undefined,baselineOnly=false,skipPlanning=false,skipFinance=false,skipProcurement=false) {
  const config = loadConfig(env);
  if (!config.demo) throw Error("Demo seeding disabled");
  if (!config.password?.trim())
    throw Error("DEMO_PASSWORD is required for demo users");
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = count();
    createCompany(db, {
      code: "CLS",
      name: "CLS Infra",
      address: "Hyderabad, Telangana",
      gstin: "36XXXXX0000X1ZX",
    });
    seedFlags(db, config);
    seedUsers(db, config);
    seedNumbering(db, config);
    const manager = identity(
      db,
      db
        .prepare(
          "SELECT * FROM iam_users WHERE id=? AND demo=1 AND deleted_at IS NULL",
        )
        .get("CLS:sravani.t"),
    );
    for (const p of projects) {
      // Approved progress and WBS edits belong to the live project after initial provision.
      if (db.prepare(
        "SELECT p.id FROM proj_projects p JOIN proj_records r ON r.company_id=p.company_id AND r.project_id=p.code WHERE p.company_id=? AND p.code=? AND p.deleted_at IS NULL AND r.reference='LOA-01'",
      ).get(manager.companyId, p.code)) continue;
      const [start, end] = p.dates;
      const [year, month] = end.split("-").map(Number);
      createProject(db, manager, {
        ...p,
        valuePaise: p.value * 1_000_000_000,
        startDate: start + "-01",
        endDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
      });
    }
    for (const seed of moduleRows) {
      if(skipPlanning && seed===seedPlanRows)break;
      if((skipFinance||skipProcurement) && seed===seedProcRows)break;
      seed(db, { ...config, fileRoot: fileRoot ?? config.fileRoot, baselineOnly, skipFinance });
      if (baselineOnly && seed === seedBudRows) break;
    }
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
