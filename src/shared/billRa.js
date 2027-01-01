// The bill to the client and its checklist (ERP-134): the words and the paths that the
// server and the pages share.
export const billNewPath = "/bill/client-bill-new",
  // The checklist of one bill: /bill/bills/<id>/checklist.
  billSheetPath = "/bill/bills",
  checklistPath = (id) => billSheetPath + "/" + id + "/checklist",
  checklistType = "BILL_CHECKLIST";
export const checkWords = {
  DONE: "Done",
  MISSING: "Missing",
  NOT_NEEDED: "Not needed",
  OVERRIDDEN: "Overridden",
  NOT_CHECKED: "Not checked",
  // It does not stop the bill: the client may hold its payment (ERP-109).
  AT_RISK: "Payment may be held",
};
export const checkTones = { DONE: "good", MISSING: "bad", OVERRIDDEN: "warn", AT_RISK: "bad" };
// The papers of a bill. The first four answer a line of its checklist.
export const billPapers = {
  TEST_REGISTER: "Test register",
  MAS_REGISTER: "Materials at site register (MAS)",
  HINDRANCE_REGISTER: "Hindrance register",
  MATERIAL_BILLS: "Self-attested tax-paid bills of materials",
  COVERING_LETTER: "Covering letter",
  LINE: "Evidence of a checklist line",
};
export const registerPapers = ["TEST_REGISTER", "MAS_REGISTER", "HINDRANCE_REGISTER"];
// Who answers for a line: a role of the project. An own line has one of these too.
export const lineOwners = {
  QS: "Quantity Surveyor",
  BILLMGR: "Billing and Commercial Manager",
  QC: "Quality Engineer",
  SE: "Site Engineer",
  PM: "Project Manager",
};
// Every line of the checklist, in its order. A locked line cannot be switched off for a
// contract. `never`: nobody can release it, also not the Project Director.
export const checkLines = [
  { key: "MEASURED", label: "Measured and approved", owner: "QS", locked: true, never: true },
  { key: "CLIENT_CHECK", label: "Check share of the client", owner: "QS" },
  { key: "STAGE_PROOF", label: "Proof of the stages", owner: "QS" },
  { key: "GATES", label: "RFI, NCR and permit of every line", owner: "QS", locked: true },
  { key: "MIN_INTERIM_BILL", label: "Minimum interim bill", owner: "BILLMGR" },
  { key: "LABOUR_DOCUMENTS", label: "Labour documents with the client", owner: "BILLMGR", locked: true, never: true },
  { key: "REGISTERS", label: "Test, MAS and hindrance registers attached", owner: "QS" },
  { key: "AGENCY", label: "Serious findings of the quality agency closed", owner: "QC" },
  { key: "MATERIAL_BILLS", label: "Tax-paid bills for the MAS register", owner: "QS" },
  { key: "DEVIATION", label: "Deviation in the limit or stated to the client", owner: "QS" },
  { key: "CONSUMPTION", label: "Material consumption check", owner: "QS" },
  { key: "PRICE_VARIATION", label: "Price variation statement", owner: "QS" },
  { key: "GUARANTEES", label: "Guarantees valid", owner: "BILLMGR" },
  { key: "DEDUCTIONS", label: "Deductions worked out by the server", owner: "BILLMGR", locked: true },
];
export const checkLine = (key) => checkLines.find((l) => l.key === key);
export const changeActions = {
  OFF: "Switch off",
  ON: "Switch on again",
  ADD: "Add a line",
  REMOVE: "Take the line away",
};
// What a bill is made of, in the order of the page.
export const lineKinds = {
  STAGE: "Stages",
  BOQ: "BOQ items",
  EXTRA: "Extra items",
  MILESTONE: "Milestones",
  ESCALATION: "Price variation",
  AREA: "Area",
};
