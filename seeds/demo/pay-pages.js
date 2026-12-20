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
