// The events of Payroll that enter the books. Salary figures are read here for
// the journal only; a page shows them to people with pay.salary.view.
import {
  awaitPostingEvent,
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { total } from "../fin/posting/parts.js";
const module = "pay",
  step = 5;
const paper = (s, row) => {
  const r = s.find("pay_documents", row.doc_id);
  return { r, d: JSON.parse(r?.details ?? "{}") };
};
// The person of the paper, with the department of the latest payroll register.
function person(s, project, code) {
  const p =
    code &&
    s.one(
      "SELECT id,code FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      project,
      code,
    );
  return {
    employee: p?.code ?? null,
    department:
      (p &&
        s.one(
          "SELECT l.department FROM pay_lines l JOIN pay_runs r ON r.id=l.run_id WHERE l.company_id=? AND l.person_id=? AND l.deleted_at IS NULL ORDER BY r.period DESC LIMIT 1",
          s.c,
          p.id,
        )?.department) ||
      null,
  };
}
const run = ({ s, row }) => {
  const { d } = paper(s, row),
    deductions = d.deductionsPaise ?? 0;
  return {
    common: person(s, row.project_id, d.employee ?? d.worker),
    parts: [
      { figure: "gross", amountPaise: row.amount_paise + deductions },
      { figure: "deductions", amountPaise: deductions },
      { figure: "net", amountPaise: row.amount_paise },
    ],
  };
};
definePostingEvent("pay.run.approved", {
  module,
  step,
  label: "Salary run approved",
  read: run,
});
definePostingEvent("pay.wages.approved", {
  module,
  step,
  label: "Wage run approved",
  read: run,
});
definePostingEvent("pay.settlement.approved", {
  module,
  step,
  label: "Final settlement approved",
  read({ s, row }) {
    const { d } = paper(s, row),
      dues = ["unpaidPaise", "leavePaise", "otherPaise"].map((k) => ({
        amountPaise: d[k] ?? 0,
      }));
    return {
      common: person(s, row.project_id, d.employee),
      parts: [
        { figure: "gross", amountPaise: total(dues) },
        { figure: "recoveries", amountPaise: d.recoveriesPaise ?? 0 },
        { figure: "net", amountPaise: row.amount_paise },
      ],
    };
  },
});
definePostingEvent("pay.payment.approved", {
  module,
  step,
  label: "Salary or wages paid",
  read({ s, row }) {
    const { r } = paper(s, row),
      source = r?.source_id && s.find("pay_documents", r.source_id),
      d = JSON.parse(source?.details ?? "{}");
    return {
      common: {
        ...person(s, row.project_id, d.employee ?? d.worker),
        reference: source?.doc_no,
      },
      parts: [
        { figure: "value", amountPaise: row.amount_paise },
        {
          figure: source?.kind === "wage-runs" ? "wages" : "salary",
          amountPaise: row.amount_paise,
        },
      ],
    };
  },
});
for (const [name, label] of [
  ["pay.contractor.approved", "Wages of a labour contractor approved"],
  ["pay.filing.approved", "Statutory filing approved"],
  ["pay.benefit.approved", "Bonus or gratuity approved"],
])
  definePostingEvent(name, { module, step, label });
awaitPostingEvent("pay.post.employer_share", {
  module,
  step,
  label: "Employer share of PF and ESI",
  act: "Payroll approves the month with the employer share of each person",
});
const papers = {
  runs: "pay.run.approved",
  "wage-runs": "pay.wages.approved",
  fnf: "pay.settlement.approved",
  posting: "pay.payment.approved",
};
for (const [kind, event] of Object.entries(papers))
  definePostingCheck({
    module,
    label: {
      runs: "Salary run approved",
      "wage-runs": "Wage run approved",
      fnf: "Final settlement approved",
      posting: "Salary or wages paid",
    }[kind],
    sql: `SELECT id,doc_no no,project_id project,amount_paise amount FROM pay_documents WHERE company_id=?1 AND kind='${kind}' AND state='APPROVED'
     AND effective_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
    events: [event],
    figures: ["net", "value"],
    side: "CR",
  });
