// The approval steps of Shuttering as data. The rows of wf_definitions decide;
// these are the steps of the same papers of Stores (INV_TRANSFER, INV_ADJUST),
// provisional until the company sets its own matrix.
const step = (code, role, label, when, reason) => ({
  code,
  role,
  label,
  ...(when && { when, reason }),
});
export const shutChains = {
  SHUT_TRANSFER: [
    step("PMFROM", "PM", "Project Manager, sending"),
    step("PMTO", "PM", "Project Manager, receiving"),
    step("FIN", "ACCMGR", "Finance"),
    step(
      "PD",
      "PD",
      "Project Director",
      { field: "amount", min: 50000000 },
      "Below ₹5 lakh",
    ),
  ],
  SHUT_LOSS: [
    step("PM", "PM", "Project Manager"),
    step("FIN", "ACCMGR", "Finance"),
    step(
      "PD",
      "PD",
      "Project Director",
      { field: "amount", min: 10000000 },
      "Below ₹1 lakh",
    ),
    step(
      "DIR",
      "DIR",
      "Director",
      { field: "amount", min: 100000000 },
      "Below ₹10 lakh",
    ),
  ],
};
// The bill of a hirer goes the way of a loss: the same steps and limits.
shutChains.SHUT_HIRE_BILL = shutChains.SHUT_LOSS;
