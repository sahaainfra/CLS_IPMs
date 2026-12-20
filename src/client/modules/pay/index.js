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
