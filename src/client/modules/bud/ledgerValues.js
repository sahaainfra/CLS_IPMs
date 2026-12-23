export const level = (used, budget) =>
  !used
    ? "OK"
    : used >= budget
      ? "Over"
      : used * 10 >= budget * 9
        ? "Warn"
        : used * 5 >= budget * 4
          ? "Watch"
          : "OK";
export const waitingLine =
  "Committed comes from purchase requests, orders and work orders (Procurement Step 15, Subcontracts Step 17). Actual comes from goods receipts and issues (Stores Step 16), bills (Step 22, Finance Step 23), payroll and machinery.";
