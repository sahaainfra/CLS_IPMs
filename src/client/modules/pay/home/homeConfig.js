export function value(key, n) {
  if (key === "payrollPaise")
    return (
      "₹" +
      (n / 1e9).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) +
      " Cr"
    );
  if (key === "statutoryPaise")
    return (
      "₹" +
      (n / 1e7).toLocaleString("en-IN", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 2,
      }) +
      " L"
    );
  return n.toLocaleString("en-IN");
}
export function rowToItem({ permission, ...r }, t = (k) => k) {
  return {
    ...r,
    openPermission: permission,
    title: t(r.title),
    label: t(r.label),
    step: r.stepBar.at,
    date: new Date(r.due).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
  };
}
export const homeConfig = {
  titleKey: "Payroll",
  subtitleKey: "Salaries, worker wages, PF and ESI, payslips",
  value,
  rowToItem,
  mainAction: {
    tile: "payrollPaise",
    to: "/payroll/runs?tab=new",
    permission: "pay.payroll.create",
    labelKey: "Run payroll",
  },
  tiles: [
    ["payrollPaise", "December payroll"],
    ["attendanceGaps", "Attendance gaps"],
    ["missingAccounts", "No bank account"],
    ["statutoryPaise", "PF and ESI due 15 Jan"],
  ].map(([key, labelKey], i) => ({
    key,
    labelKey,
    shortKey: {payrollPaise: "Dec payroll", attendanceGaps: "Time gaps", missingAccounts: "No account", statutoryPaise: "PF, ESI · 15 Jan"}[String(key)],
    permission: "pay.payroll.view",
    to: "/pay/home",
    query: key,
    tone: i === 1 || i === 2 ? "error" : "",
  })),
};
