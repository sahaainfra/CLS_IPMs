import { lazy } from "react";
const Page = lazy(() => import("./Payroll.jsx"));
const roots = ["/payroll", "/payroll/reports"].map((path, i) => ({
  path,
  label: i ? "Payroll reports" : "Payroll",
  flag: "ff.pay.p2402",
  permission: "pay.run.view",
  Page,
}));
const Part = lazy(() => import("./Part.jsx"));
export const parts = [
  ["runs", "Payroll runs", "pay.run.view"],
  ["components", "Pay components", "pay.component.view"],
  ["warnings", "Payroll warnings", "pay.report.cost"],
  ["my-payslips", "My payslips", "pay.payslip.own"],
  ["wage-register", "Wage register and muster roll", "pay.report.cost"],
  ["pf", "PF statement", "pay.report.statutory"],
  ["esi", "ESI statement", "pay.report.statutory"],
  ["pt", "Professional tax", "pay.report.statutory"],
  ["tds", "TDS and Form 16", "pay.report.statutory"],
  ["bank-transfer", "Bank transfer list", "pay.report.bank"],
  ["cash-pay", "Cash pay list", "pay.report.bank"],
  ["no-bank", "No bank account", "pay.report.bank"],
  ["attendance-vs-pay", "Attendance against pay", "pay.report.statutory"],
  ["lop", "Loss of pay days", "pay.report.statutory"],
  ["overtime", "Overtime register", "pay.report.statutory"],
].map(([slug, label, permission]) => ({
  slug,
  label,
  permission,
  statement: !["runs", "components", "warnings", "my-payslips"].includes(slug),
  path: "/payroll/" + slug,
  flag: "ff.pay.p2402",
  Page: Part,
}));
export const pay = [...roots, ...parts];
