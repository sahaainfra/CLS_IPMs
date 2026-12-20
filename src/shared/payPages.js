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
      mode: ["Bank transfer", "Cash against receipt"],
      holdReason: "optionalText",
      varianceLimitPaise: "optionalMoney",
    },
  },
  register: { label: "Payroll Register & Variance", view: "runs" },

  "wage-runs": {
    label: "Wage Run",
    fields: {
      worker: "worker",
      startOn: "date",
      muster: "text",
      paidDaysMilli: "quantity",
      dailyPaise: "money",
      overtimeMilli: "quantity",
      overtimeRatePaise: "money",
      deductionsPaise: "money",
      mode: ["Bank transfer", "Cash against receipt"],
      holdReason: "optionalText",
      varianceLimitPaise: "optionalMoney",
    },
  },
  "wage-register": { label: "Wage Register & Muster Roll", view: "wage-runs" },
  "contractor-wages": {
    label: "Contractor Wage Verification",
    fields: {
      contractor: "text",
      workers: "integer",
      claimedPaise: "money",
      amountPaise: "money",
      evidence: "text",
    },
  },
  compliance: {
    label: "Statutory Calendar & Filings",
    fields: {
      scheme: laws,
      dueOn: "date",
      filedOn: "optionalDate",
      receipt: "optionalText",
      amountPaise: "money",
    },
  },
  registers: {
    label: "Labour Registers, Form 16 & Bonus / Gratuity",
    fields: {
      registerType: ["Labour register", "Form 16", "Bonus", "Gratuity"],
      person: "text",
      period: "text",
      reference: "text",
      amountPaise: "money",
    },
  },
  posting: {
    label: "Post Payroll & Create Payment",
    fields: {
      source: "source",
      method: ["Bank transfer", "Cash against receipt"],
      paymentReference: "text",
    },
  },
  fnf: {
    label: "Full & Final Settlement",
    fields: {
      employee: "staff",
      lastDay: "date",
      unpaidPaise: "money",
      leavePaise: "money",
      otherPaise: "money",
      recoveriesPaise: "money",
      reference: "text",
    },
  },
  declarations: {
    label: "Tax Declarations",
    fields: {
      employee: "staff",
      financialYear: "text",
      section: "text",
      amountPaise: "money",
      reference: "text",
    },
  },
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
  lastDay: "Last working day",
  unpaidPaise: "Outstanding wages",
  leavePaise: "Leave encashment",
  otherPaise: "Other dues",
  recoveriesPaise: "Recoveries",
  financialYear: "Financial year",
  section: "Tax section",
  mode: "Payment mode",
  holdReason: "Hold reason",
  varianceLimitPaise: "Change alert above",
  worker: "Worker",
  startOn: "Period start",
  muster: "Muster roll reference",
  dailyPaise: "Daily wage",
  overtimeMilli: "Overtime hours",
  overtimeRatePaise: "Overtime per hour",
  contractor: "Contractor",
  workers: "Workers",
  claimedPaise: "Claimed amount",
  evidence: "Verification evidence",
  dueOn: "Due date",
  filedOn: "Filed on",
  receipt: "Filing receipt",
  registerType: "Register type",
  person: "Beneficiary",
  period: "Period",
  reference: "Document reference",
  source: "Approved run",
  method: "Payment method",
  paymentReference: "Payment reference",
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
