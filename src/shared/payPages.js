// All money crosses the API in paise, fractional quantities in thousandths.
export const laws = [
  "PF",
  "ESI",
  "Professional tax",
  "Labour welfare fund",
  "Income tax",
];
export const pages = {
  components: {
    label: "Pay Components & Salary Structures",
    fields: {
      structure: "text",
      component: ["Basic", "Allowance", "Deduction", "Employer contribution"],
      amountPaise: "money",
    },
  },
  assignments: {
    label: "Employee Pay Assignments & Revisions",
    fields: {
      employee: "staff",
      structure: "text",
      monthlyPaise: "money",
      revision: "text",
    },
  },
  statutory: {
    label: "Statutory Parameters",
    fields: {
      scheme: laws,
      rateMilli: "rate",
      ceilingPaise: "optionalMoney",
      fixedPaise: "optionalMoney",
      endOn: "optionalDate",
      authority: "text",
    },
  },
  calendar: {
    label: "Payroll Calendar",
    fields: { cutoff: "date", payOn: "date", remarks: "text" },
  },
  runs: {
    label: "Payroll Run",
    fields: {
      employee: "staff",
      monthlyPaise: "money",
      paidDaysMilli: "quantity",
      periodDays: "integer",
      extrasPaise: "money",
      deductionsPaise: "money",
    },
  },
  register: { label: "Payroll Register & Variance", view: "runs" },
};
export function formatField(kind, value) {
  if (value == null) return "—";
  if (["money", "optionalMoney"].includes(kind))
    return (
      "₹" +
      (value / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  if (kind === "rate" || kind === "quantity")
    return (
      (value / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }) +
      (kind === "rate" ? "%" : "")
    );
  return String(value);
}
export const fields = {
  structure: "Salary structure",
  component: "Component type",
  amountPaise: "Amount",
  employee: "Employee",
  monthlyPaise: "Monthly salary",
  revision: "Reason for revision",
  scheme: "Scheme",
  rateMilli: "Rate (%)",
  ceilingPaise: "Ceiling",
  fixedPaise: "Fixed amount",
  endOn: "Valid until",
  authority: "Authority reference",
  cutoff: "Attendance cutoff",
  payOn: "Pay date",
  remarks: "Notes",
  paidDaysMilli: "Paid days",
  periodDays: "Days in period",
  extrasPaise: "Other earnings",
  deductionsPaise: "Deductions",
};
