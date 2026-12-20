import { submitComponent } from "../../src/server/modules/pay/components.js";
import { withPay } from "../../src/server/modules/pay/index.js";
import { submitDocument } from "../../src/server/modules/pay/documents.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { identity } from "../../src/server/platform/authz/index.js";
import { saveDocument } from "../../src/server/modules/pay/documents.js";
import { laws } from "../../src/shared/payPages.js";
export function seedPayPages(db, config) {
  if (
    !config.demo ||
    !["development", "test"].includes(config.mode) ||
    !db.isTransaction
  )
    throw Error("Demo payroll transaction required");
  const maker = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE id='CLS:swathi.g'").get(),
  );
  for (const [projectId, employee, monthlyPaise] of [
    ["LVR-A", "E1001", 4800000],
    ["NH44-B", "E2001", 4200000],
  ]) {
    const deps = withPay({ db, config }),
      flow = workflow(deps);
    const user = (login) =>
      identity(
        db,
        db
          .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
          .get(login),
      );
    const definitions = [
      ["BASIC", "Basic", "earning", "fixed", true, true, true, true],
      ["DA", "Dearness allowance", "earning", "% of", true, true, true, true],
      [
        "HRA",
        "House rent allowance",
        "earning",
        "% of",
        true,
        false,
        true,
        true,
      ],
      [
        "OT",
        "Overtime",
        "earning",
        "attendance-based",
        true,
        false,
        true,
        true,
      ],
      ["PF", "Provident fund", "deduction", "% of"],
      ["ESI", "Employee state insurance", "deduction", "% of"],
      ["PT", "Professional tax", "deduction", "formula"],
      ["EPF", "Employer PF", "employer contribution", "% of"],
      ["EESI", "Employer ESI", "employer contribution", "% of"],
    ];
    for (const [
      i,
      [
        code,
        name,
        type,
        calculation,
        taxable = false,
        pfWage = false,
        esiWage = false,
        pt = false,
      ],
    ] of definitions.entries()) {
      if (
        db
          .prepare(
            "SELECT 1 FROM pay_components WHERE company_id=? AND project_id=? AND code=?",
          )
          .get(maker.companyId, projectId, code)
      )
        continue;
      const pending = submitComponent(deps, maker, projectId, {
        code,
        name,
        type,
        calculation,
        taxable,
        pfWage,
        esiWage,
        pt,
        order: i + 1,
        active: true,
        effectiveFrom: "2026-01-01",
      });
      const key = "demo-component-" + projectId + "-" + code;
      const hr = flow.transition(
        user("suresh.k"),
        pending.taskId,
        "act",
        { action: "approve" },
        key + "-hr",
      );
      flow.transition(
        user("ravi.s"),
        hr.taskId,
        "act",
        { action: "approve" },
        key + "-dir",
      );
    }
    const add = (k, title, details, effectiveOn = "2026-12-01", key = k) => {
      const id = "DEMO-" + projectId + "-" + key;
      if (!db.prepare("SELECT 1 FROM pay_documents WHERE id=?").get(id))
        saveDocument(
          { db, config },
          maker,
          k,
          { projectId, title, effectiveOn, details },
          null,
          id,
        );
    };
    add(
      "wage-runs",
      "First fortnight wages",
      {
        worker: projectId === "LVR-A" ? "W1035" : "W2019",
        startOn: "2026-12-01",
        muster: "MR-" + projectId + "-12",
        paidDaysMilli: 12500,
        dailyPaise: 85000,
        overtimeMilli: 2000,
        overtimeRatePaise: 15000,
        deductionsPaise: 0,
      },
      "2026-12-15",
    );
    add(
      "contractor-wages",
      "Masonry crew",
      {
        contractor: "Demo masonry crew",
        workers: 8,
        claimedPaise: 7500000,
        amountPaise: 7400000,
        evidence: "Signed muster " + projectId,
      },
      "2026-12-16",
    );
    add("compliance", "November PF filing", {
      scheme: "PF",
      dueOn: "2026-12-15",
      filedOn: "2026-12-12",
      receipt: "DEMO-PF-" + projectId,
      amountPaise: 1250000,
    });
    add("registers", "Staff bonus register", {
      registerType: "Bonus",
      person: employee,
      period: "December 2026",
      amountPaise: 150000,
      reference: "DEMO-BONUS-" + projectId,
    });
    add(
      "posting",
      "Awaiting an approved run",
      { method: "Bank transfer", paymentReference: "DEMO-BANK-" + projectId },
      "2026-12-31",
    );
    add(
      "fnf",
      "Exit settlement",
      {
        employee,
        lastDay: "2026-12-15",
        unpaidPaise: 1000000,
        leavePaise: 120000,
        otherPaise: 0,
        recoveriesPaise: 50000,
        reference: "Exit clearance " + projectId,
      },
      "2026-12-16",
    );
    add("declarations", "Investment declaration", {
      employee,
      financialYear: "2026-27",
      section: "80C",
      amountPaise: 1200000,
      reference: "Evidence " + projectId,
    });
    const key = "november-staff",
      id = "DEMO-" + projectId + "-" + key;
    if (!db.prepare("SELECT 1 FROM pay_documents WHERE id=?").get(id)) {
      const linked = db
        .prepare(
          "SELECT person_code FROM hr_punch_profiles WHERE project_id=? AND user_id=?",
        )
        .get(projectId, maker.userId);
      add(
        "runs",
        "November salary",
        {
          employee: linked.person_code,
          mode: "Cash against receipt",
          monthlyPaise,
          paidDaysMilli: 30000,
          periodDays: 30,
          extrasPaise: 0,
          deductionsPaise: 250000,
        },
        "2026-11-30",
        key,
      );
      const sub = submitDocument(
        deps,
        maker,
        "runs",
        { version: 1 },
        id,
        id + "-submit",
      );
      const second = flow.transition(
        user("suresh.k"),
        sub.taskId,
        "act",
        { action: "approve" },
        id + "-hr",
      );
      flow.transition(
        user("ravi.s"),
        second.taskId,
        "act",
        { action: "approve" },
        id + "-dir",
      );
    }
    const codes =
      projectId === "LVR-A"
        ? ["E1002", "E1007", "E1012"]
        : ["E2002", "E2007", "E2012", "E2017", "W2022", "W2027"];
    for (const code of codes) {
      const worker = code.startsWith("W");
      add(
        worker ? "wage-runs" : "runs",
        "Check bank account · " + code,
        worker
          ? {
              worker: code,
              startOn: "2026-12-01",
              muster: "MR-" + code,
              paidDaysMilli: 10000,
              dailyPaise: 90000,
              overtimeMilli: 0,
              overtimeRatePaise: 0,
              deductionsPaise: 0,
            }
          : {
              employee: code,
              monthlyPaise,
              periodDays: 31,
              paidDaysMilli: 30000,
              extrasPaise: 0,
              deductionsPaise: 0,
              varianceLimitPaise: 50000,
              holdReason: code === "E1002" ? "Review attendance" : null,
            },
        "2026-12-14",
        "bank-" + code,
      );
    }
    const structure = "Site staff";
    add("components", "Basic salary", {
      structure,
      component: "Basic",
      amountPaise: monthlyPaise,
    });
    add("assignments", "December salary revision", {
      employee,
      structure,
      monthlyPaise,
      revision: "Annual review",
    });
    for (const scheme of laws)
      add(
        "statutory",
        scheme,
        { scheme, authority: "Pending HR confirmation" },
        "2026-12-01",
        "law-" + scheme.replaceAll(" ", "-"),
      );
    add("calendar", "December payroll dates", {
      cutoff: "2026-12-25",
      payOn: "2026-12-31",
      remarks: "Review attendance before cutoff",
    });
    add(
      "runs",
      "December staff pay",
      {
        employee,
        monthlyPaise,
        paidDaysMilli: 31000,
        periodDays: 31,
        extrasPaise: 0,
        deductionsPaise: 0,
      },
      "2026-12-31",
    );
  }
}
