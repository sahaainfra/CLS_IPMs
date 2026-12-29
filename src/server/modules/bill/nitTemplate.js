// The billing terms of a government EPC tender, CPWD GCC (EPC) 2024 style, as
// data: NIT 33/EEPCD/BPL/26-27 (PTC Shivpuri), which the owner shared. It is a
// template to load into a client contract, where every figure can be changed.
// `no` and `title` are the words of the NIT. Where the list of the NIT gives a
// clause by its number only, the title is null and a person enters it.
const lakh = 1e7;
export const nitSource = "NIT 33/EEPCD/BPL/26-27";
// The two parts of the composite contract. The loader says which part of the
// contract each of them is.
export const nitParts = { MAJOR: "Civil part", MINOR: "E&M part" };
// The terms that Step 11 has no field for.
export const nitTerms = {
  certifyingChain: [
    { part: "MAJOR", by: "EE of the major component (civil)", word: "certifies" },
    { part: "MINOR", by: "EE of the minor component (E&M)", word: "certifies" },
  ],
  partMinimum: [
    { part: "MAJOR", paise: 80 * lakh },
    { part: "MINOR", paise: 30 * lakh },
  ],
  stagePartClaim: true,
  securityByPart: true,
  // Shares of the civil value.
  priceComponents: [
    { name: "Cement", bp: 1000 },
    { name: "Labour", bp: 2500 },
    { name: "Other materials", bp: 3000 },
    { name: "Diesel", bp: 0 },
    { name: "Steel", bp: 3500 },
  ],
  registersRule: "ALTERNATE",
  labourDocuments: true,
  labourList: "Labour licence, EPFO, ESIC and BOCW registrations",
  finalRule: "Final bill by the EE of the major component",
};
// The terms that Step 11 holds. They are compared, never written from here.
export const nitProjectTerms = {
  performanceGuaranteeBp: 500,
  mobilisationBp: null,
  securedBp: null,
  securityBp: 250,
  minimumPaise: 80 * lakh,
  cessBp: 100,
  priceVariation: true,
  deviationBp: 3000,
  consumption: [
    { material: "Cement", plusBp: 300, minusBp: 300 },
    { material: "Bitumen", plusBp: 250, minusBp: 0 },
    { material: "Steel", plusBp: 200, minusBp: 200 },
  ],
};
export const nitClauses = [
  {
    no: "Clause 1",
    title: null,
    rule: "Performance guarantee, programme chart and labour licence with EPFO, ESIC and BOCW registrations (or proof of applying) within 7 days of the letter of acceptance; extension 10 days with a late fee of 0.1 % a day of the guarantee",
    control: "GUARANTEE_DATES",
  },
  {
    no: "",
    title: "Performance guarantee",
    rule: "5 % of the contract value or of the estimated cost, whichever is more, plus the gap when the bid is below 80 % of the estimate",
    control: "GUARANTEE_REGISTER",
  },
  {
    no: "",
    title: "Security deposit",
    rule: "2.5 % of the tendered value, worked out separately for each component (civil, E&M)",
    control: "SECURITY",
  },
  {
    no: "Clause 2",
    title: null,
    rule: "Compensation for delay, fixed by the named authority",
    control: "DELAY",
  },
  {
    no: "Clause 5",
    title: null,
    rule: "Milestones with money withheld if missed: drawings 2 months 0.25 %, 1/8 of the value 7 months 1.00 %, 1/2 at 12 months 1.25 %, 3/4 at 17 months 1.25 %, full value at 21 months 1.25 % of the contract value",
    control: "WITHHELD",
  },
  {
    no: "Clause 7",
    title: null,
    rule: "Interim payment only when the gross work since the last payment (with secured advance adjustments) is at least ₹80,00,000.00 for the civil part (₹30,00,000.00 for the E&M part) or as the Engineer-in-Charge decides",
    control: "MINIMUM_BILL",
  },
  {
    no: "Clause 7A",
    title: null,
    rule: "No running account bill is paid until the labour licence and the EPFO, ESIC and BOCW registrations are submitted",
    control: "LABOUR_DOCUMENTS",
  },
  {
    no: "Clause 10B(ii), 10B(iii)",
    title: null,
    rule: "Not applicable in this NIT",
    control: "NOT_NEEDED",
  },
  {
    no: "Clause 10CC",
    title: null,
    rule: "Price escalation applicable: cement 10 %, labour 25 %, other materials 30 %, diesel 0 %, steel 35 % of the civil value",
    control: "PRICE_VARIATION",
  },
  {
    no: "Clause 12",
    title: null,
    rule: "Deviation limit 30 % for the items of the schedule of quantities; beyond it the clause's rate rule applies",
    control: "DEVIATION",
  },
  {
    no: "Clause 38",
    title: null,
    rule: "Quantity variation of materials: cement ±3 %, bitumen +2.5 % only, steel ±2 % per diameter or section, others nil",
    control: "CONSUMPTION",
  },
  {
    no: "",
    title: "Stage payments",
    rule: "Civil works by blocks and activities with weights adding to 100 %; intermediate payments pro rata to the fraction done, the Engineer-in-Charge's assessment final; E&M by its own stage table",
    control: "STAGES",
  },
  {
    no: "",
    title: "Composite contract",
    rule: "Running payment of the major component by its EE and of the minor component (E&M) by its own EE; separate measurement books; final bill by the EE of the major component",
    control: "PARTS",
  },
  {
    no: "",
    title: "General conditions",
    rule: "Labour cess 1 % of the gross value of work done deducted from each bill; GST, income tax and other taxes as applicable recovered from the bill",
    control: "TAX_DEDUCTIONS",
  },
  {
    no: "",
    title: "Special conditions",
    rule: "Self-attested copies of tax-paid bills of materials taken into the MAS register before payment; test, MAS and hindrance registers with each alternate running bill and the final bill",
    control: "REGISTERS",
  },
  {
    no: "",
    title: "Mobilisation and secured advance",
    rule: "No clause with percentage, interest or recovery (only a guarantee form mentions mobilisation advance)",
    control: "POINT_TO_RAISE",
  },
  {
    no: "Clause 25",
    title: null,
    rule: "Disputes to the Dispute Redressal Committee first",
    control: "DISPUTE",
  },
];
// What the NIT leaves open about billing. These go to the client as questions,
// never into the terms.
export const nitPoints = [
  "Minimum interim bill of the E&M part is ₹80 lakh in one place and ₹30 lakh in another",
  "No terms for the mobilisation advance and the secured advance: percentage, interest and recovery",
  "Performance guarantee is valid only to a date before the completion",
];
