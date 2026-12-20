export const pay = [["/pay/home", "Payroll"]];
export const payPages = pay.map(([path, label]) => ({
  path,
  label,
  flag: "ff.pay.p0801",
  permission: "pay.payroll.view",
}));
