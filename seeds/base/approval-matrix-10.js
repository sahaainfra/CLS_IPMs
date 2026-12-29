// Who checks and approves the papers of tenders and rate schedules. The rows of
// wf_definitions decide; this is their first version. The maker is not a step.
// The steps of the owner's older tender papers are provisional, and the amounts
// by tender value are for the company to set. No amount is written here.
const step = (role, label, more = {}) => ({ code: role, role, label, ...more });
const estimation = "Estimation Manager",
  tender = "Tender Manager",
  commercial = "Commercial Manager";
const unlessMaker = (role, label) =>
  step(role, label, {
    when: { field: "makerRole", except: role },
    reason: "maker is the " + label,
  });
const onlyFor = (role, label, maker, name) =>
  step(role, label, {
    when: { field: "makerRole", equals: maker },
    reason: "The " + name + " checks it",
  });
const director = step("DIR", "Director");
const byTenderManager = [
  unlessMaker("TDRMGR", tender),
  onlyFor("COMMGR", commercial, "TDRMGR", tender),
];
export const matrix10 = {
  // The five papers that Step 10 adds.
  SOR_EDITION: [
    unlessMaker("ESTMGR", estimation),
    step("COMMGR", commercial),
    {
      ...director,
      when: { field: "firstOfKind", equals: true },
      reason: "The authority and the discipline are not new",
    },
  ],
  OWN_RATE: [
    unlessMaker("ESTMGR", estimation),
    step("COMMGR", commercial, {
      when: { field: "commercial", equals: true },
      reason: "Not a central rate",
    }),
  ],
  OH_PROFIT_PROFILE: [step("CFO", "CFO"), director],
  TENDER_COSTING: [
    unlessMaker("TDRMGR", tender),
    step("COMMGR", commercial),
    director,
    step("MD", "Managing Director", {
      when: { field: "belowCost", equals: true },
      reason: "The quote is not below the cost with overheads",
    }),
  ],
  TENDER_REQUIREMENTS: byTenderManager,
  // The owner's tender papers.
  TDR_TENDER: byTenderManager,
  TDR_BID_DECISION: [unlessMaker("COMMGR", commercial), director],
  TDR_SUBMISSION: [
    unlessMaker("TDRMGR", tender),
    step("COMMGR", commercial),
    director,
  ],
  TDR_EMD: [
    step("COMMGR", commercial),
    { code: "FIN", role: "ACCMGR", label: "Finance" },
    director,
  ],
  TDR_AWARD: [unlessMaker("COMMGR", commercial), director],
  BD_CREDENTIAL: byTenderManager,
  // Leads, opportunities and the settings of the step.
  BD_LEAD: byTenderManager,
  BD_OPPORTUNITY: byTenderManager,
  BD_DIRECT_AWARD: [unlessMaker("COMMGR", commercial), director],
  BD_OPTION: [
    unlessMaker("COMMGR", commercial),
    {
      ...director,
      when: { field: "makerRole", except: "DIR" },
      reason: "maker is the Director",
    },
  ],
};
