import { pages } from "../../../shared/payPages.js";
export const pay = [
  ["/pay/home", "Payroll"],
  ["/payroll/my-payslips", "My Payslips"],
  ...Object.entries(pages).map(([k, v]) => ["/payroll/" + k, v.label]),
];
export const payPages = pay.map(([path, label]) => ({
  path,
  label,
  flag: "ff.pay.p0801",
  permission:
    path === "/payroll/my-payslips" ? "ui.home.view" : "pay.payroll.view",
}));

import { lazy } from "react";
const Page = lazy(() => import("./Payroll.jsx"));
const roots = ["/payroll/costs", "/payroll/reports"].map((path, i) => ({
  path,
  label: i ? "Payroll reports" : "Payroll",
  flag: "ff.pay.p2402",
  permission: "pay.run.view",
  Page,
}));
const Part = lazy(() => import("./Part.jsx"));
export const parts = [
  ["runs", "Payroll runs", "pay.run.view"],
  ["warnings", "Payroll warnings", "pay.report.cost"],
  ["my-payslips", "My pay statement", "ui.home.view"],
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
  path:
    "/payroll/" +
    ({
      runs: "statement-runs",
      "my-payslips": "my-statement",
      "wage-register": "wage-statement",
    }[slug] || slug),
  flag: "ff.pay.p2402",
  Page: Part,
}));
export const reportPages = [...roots, ...parts];
