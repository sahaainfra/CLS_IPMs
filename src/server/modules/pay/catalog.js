import { column, count, text, table, person } from "./costs.js";
const groups = [
  [
    "Staff cost",
    "cost",
    [
      ["cost-by-month", "Staff cost by month"],
      ["yearly-cost", "Yearly cost per staff"],
      ["cost-by-project", "Cost by project"],
      ["cost-by-designation", "Cost by designation"],
      ["cost-by-department", "Cost by department"],
      ["trend", "Month on month trend"],
    ],
  ],
  [
    "Salary and wages",
    "cost",
    [
      ["salary-register", "Salary register", "gross deductions net"],
      [
        "wage-register",
        "Wage register and muster roll",
        "site contractor days gross deductions net",
      ],
      ["overtime", "Overtime register", "hours overtime"],
      ["payslips", "All payslips", "days gross deductions net"],
    ],
  ],
  [
    "PF, ESI and tax",
    "statutory",
    [
      ["pf", "PF statement", "pf employerPf"],
      ["esi", "ESI statement", "esi employerEsi"],
      ["pt", "Professional tax", "professionalTax"],
      ["tds", "TDS and Form 16", "gross tds"],
      ["bonus-gratuity", "Bonus and gratuity", "bonus gratuity"],
    ],
  ],
  [
    "Bank and cash",
    "bank",
    [
      ["bank-transfer", "Bank transfer list", "net"],
      ["cash-pay", "Cash pay list", "net"],
      ["no-bank", "No bank account", "net"],
    ],
  ],
  [
    "Attendance and pay",
    "statutory",
    [
      ["attendance-vs-pay", "Attendance against pay", "present days gross"],
      ["lop", "Loss of pay days", "days lop gross"],
    ],
  ],
  ["Settlement", "statutory", [["settlement", "Full and final", "settlement"]]],
];
export const catalog = groups.flatMap(([group, right, list]) =>
  list.map(([key, name, fields]) => ({
    key,
    name,
    fields,
    group,
    permission: "pay.report." + (key === "overtime" ? "statutory" : right),
  })),
);
export const payPermissions = Object.fromEntries(
  catalog.map((r) => ["pay-" + r.key, r.permission]),
);
const labels = {
  pf: "Employee PF",
  esi: "Employee ESI",
  professionalTax: "Professional tax",
  tds: "TDS",
  employerPf: "Employer PF",
  employerEsi: "Employer ESI",
  days: "Payable days",
  hours: "OT hours",
  lop: "LOP days",
  present: "Days present",
};
export function register({ key, fields }, lines) {
  const columns = [
    text("name", "Person"),
    text("period", "Month"),
    text("projectId", "Project"),
    ...fields.split(" ").map((k) => {
      const label = labels[k] || k[0].toUpperCase() + k.slice(1);
      return (
        ["site", "contractor"].includes(k)
          ? text
          : ["days", "hours", "lop", "present"].includes(k)
            ? count
            : column
      )(k, label);
    }),
  ];
  const rows = lines
    .filter((r) => {
      switch (key) {
        case "settlement":
          return r.components.settlement > 0;
        default:
          return true;
      }
    })
    .map((r) => {
      const data = {
        ...r.components,
        ...r,
        name: person(r),
        site: r.allocation[0]?.site,
      };
      return Object.fromEntries(columns.map((c) => [c.key, data[c.key]]));
    });
  return table(columns, rows);
}
