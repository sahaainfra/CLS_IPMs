import { pages } from "../../../shared/payPages.js";
export const pay = [
  ["/pay/home", "Payroll"],
  ...Object.entries(pages).map(([k, v]) => ["/payroll/" + k, v.label]),
];
export const payPages = pay.map(([path, label]) => ({
  path,
  label,
  flag: "ff.pay.p0801",
  permission: "pay.payroll.view",
}));
