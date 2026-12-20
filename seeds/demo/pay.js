import { saveComponent } from "../../src/server/modules/pay/components.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withPay } from "../../src/server/modules/pay/provision.js";
import { addWorking } from "../../src/server/modules/pay/statements.js";
import { identity } from "../../src/server/platform/authz/index.js";
import { provisionRun } from "../../src/server/modules/pay/provision.js";
import { projects } from "./catalog.js";
export function seedPayRows(db, config) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const actor = (login) =>
    identity(
      db,
      db
        .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
        .get(login),
    );
  const maker = actor("swathi.g"),
    reviewers = [actor("suresh.k"), actor("ravi.s")];
  for (const { code: projectId, site } of projects) {
    const key = "demo-allowance-" + projectId;
    if (
      !db
        .prepare(
          "SELECT 1 FROM pay_components WHERE company_id=? AND request_key=?",
        )
        .get(maker.companyId, key)
    ) {
      const deps = withPay({ db, config });
      let step = saveComponent(
        deps,
        maker,
        {
          projectId,
          name: "Site allowance",
          amount: 125000,
          effectiveOn: "2026-04-01",
        },
        key,
      );
      for (const reviewer of reviewers)
        step = workflow(deps).transition(
          reviewer,
          step.taskId,
          "act",
          { action: "approve" },
          key + reviewer.userId,
        );
    }
    for (const kind of ["PAY_RUN", "WAGE_RUN"]) {
      const staff = kind === "PAY_RUN";
      const people = db
        .prepare(
          "SELECT p.id,p.code FROM hr_people p WHERE company_id='CLS' AND project_id=? AND kind=? ORDER BY code",
        )
        .all(projectId, staff ? "Staff" : "Subcontract");
      for (let month = 4; month <= 13; month++) {
        const period =
          month === 13 ? "2027-01" : "2026-" + String(month).padStart(2, "0");
        const lines = [...people.slice(0, 4), people.at(-1)].map(
          ({ id: personId }, i) => {
            const gross =
              (staff ? 4000000 : 1600000) +
              i * 100000 +
              month * 10000 +
              (projectId === "NH44-B" ? 50000 : 0);
            const components = {
              pf: 120000,
              esi: staff && i === 4 ? 0 : 10000,
              professionalTax: 20000,
              tds: staff ? 50000 : 0,
              bonus: month === 10 ? 75000 : 0,
              gratuity: 0,
              settlement: 0,
              overtime: i * 12000,
            };
            const allocation = [{ projectId, site, shareMilli: 1000 }];
            if (staff && projectId === "LVR-A" && i === 0) {
              allocation[0].shareMilli = 600;
              allocation.push({
                projectId: "NH44-B",
                site: projects[1].site,
                shareMilli: 400,
              });
            }
            if (staff && i === 3) allocation.length = 0;
            return {
              personId,
              gross,
              deductions: 140000 + components.esi + components.tds,
              pf: 130000,
              esi: staff && i === 4 ? 0 : 30000,
              other: staff && i === 4 ? 35000 : 5000,
              days: 26000 - i * 1000,
              lop: i * 1000,
              ot: i * 1000,
              department: staff
                ? i % 2
                  ? "Engineering"
                  : "Operations"
                : "Site",
              components,
              allocation,
              mode: i === 1 ? "Cash" : "Bank",
            };
          },
        );
        provisionRun({ db, config }, maker, {
          kind,
          projectId,
          period,
          lines,
          reviewers: month <= 12 ? reviewers : null,
        });
        if (staff)
          for (const [i, line] of lines.entries()) {
            const id = ["CLS", kind, projectId, period, line.personId].join(
              ":",
            );
            const bank =
              i === 1 ? null : i % 2 ? "Demo Bank South" : "Demo Bank Central";
            const prior = db
              .prepare("SELECT employer_esi FROM pay_lines WHERE id=?")
              .get(id);
            if (!prior) continue;
            addWorking({ db, config }, maker, id, {
              state: projectId === "LVR-A" ? "TS" : "AP",
              pfWages: 1500000,
              eps: 80000,
              esiWages: prior.employer_esi ? 1800000 + i * 50000 : line.gross,
              esiLimit: 2100000,
              taxable: line.gross - line.components.pf,
              lopAmount: Math.round((line.gross * i) / 26),
              bank,
              tail: bank ? String(4000 + i) : null,
              ifsc: bank ? "DEMO000000" + i : null,
              batch: bank ? projectId + "-" + period : null,
            });
          }
      }
    }
  }
}
