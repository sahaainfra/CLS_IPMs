// What the contract asks of quality (ERP-109): the words and the rules that the server
// and the pages share. No figure of a contract stands in the code: each project has its
// own rules, entered from its contract. A template is only the start of such rules.
export const contractRulesPath = "/qa/contract-rules",
  externalPath = "/qa/external-samples",
  tpqaPath = "/qa/tpqa",
  methodsPath = "/qa/method-statements",
  // The pages of this part, in the order of their tabs.
  contractTabs = {
    [externalPath]: "Samples",
    [tpqaPath]: "TPQA",
    [contractRulesPath]: "Contract rules",
    [methodsPath]: "Method statements",
  };
export const contractRulesEdit = "qa.contract_rules.edit",
  externalView = "qa.external_sample.view",
  tpqaRecord = "qa.tpqa.record";
export const contractRulesType = "QA_CONTRACT_RULES",
  methodType = "QA_METHOD_STATEMENT",
  externalType = "QA_EXTERNAL_SAMPLE";
// The people of the client that a contract can name as a witness.
export const clientLevels = {
  JE: "Junior Engineer (JE)",
  AE: "Assistant Engineer (AE)",
  EE: "Executive Engineer (EE)",
  EIC: "Engineer-in-Charge (EIC)",
  AUTHORITY: "Authority's Engineer",
  TPQA: "Third-party quality agency (TPQA)",
};
export const witnessWhat = {
  SAMPLE: "Samples taken",
  FIELD_TEST: "Tests in the site laboratory",
  RECEIPT: "Receipts in the MAS register",
};
export const accreditations = {
  NABL: "NABL accredited",
  GOVERNMENT: "Government institute",
  APPROVED: "Approved by the EIC",
};
export const ruleStates = {
  WAITING: "Waiting for approval",
  RETURNED: "Sent back",
  IN_FORCE: "In force",
  REPLACED: "Replaced",
};
export const externalStages = {
  PACKED: "Packed",
  SENT: "Sent",
  AT_LAB: "At lab",
  REPORT: "Report received",
  CHECKED: "Checked",
  APPROVED: "Approved",
};
// Where the sample still is on its way, so that a report can be late.
export const awayStages = ["SENT", "AT_LAB"];
export const externalAlerts = {
  OVERDUE: "Report overdue",
  DUE_TOMORROW: "Report due tomorrow",
  NO_FILE: "Report without its file",
  FAILED: "Failed",
};
export const findingStates = { OPEN: "Open", ACTED: "Action taken", CLOSED: "Closed" };
export const findingSeverities = { MINOR: "Minor", SERIOUS: "Serious" };
export const mayBeHeld = "Payment may be held";
export const methodStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  WITH_CLIENT: "With the client",
  APPROVED: "Approved",
  REPLACED: "Replaced",
};
// The parts of a method statement, in the order of the page.
export const methodParts = {
  description: "Description",
  steps: "Steps",
  tools: "Tools and machines",
  materials: "Materials and makes",
  roles: "Roles",
  tests: "Tests and frequency",
  safety: "Safety",
  measurement: "Mode of measurement",
};
export const methodLists = {
  pre: "Checklist before the work",
  during: "Checklist during the work",
  post: "Checklist after the work",
};
export const copyKinds = ["TEST_REGISTER", "MAS_REGISTER", "HINDRANCE_REGISTER"];
const no = (note = null) => ({ needed: false, note });
// A project whose contract was not entered yet asks for nothing.
export const emptyRules = {
  witness: [],
  notice: { hours: null, time: null, note: null },
  tpqa: { engaged: false, agency: null, note: null },
  labs: [],
  labsNote: null,
  outside: [],
  outsideNote: null,
  methods: { ...no(), client: false },
  preActivity: no(),
  registers: { every: 0, quarterly: false, note: null },
  covering: no(),
  people: [],
};
const witness = (what, by, shareBp, note) => ({ what, by, shareBp, mandatory: false, wbsCode: null, note });
// The start of the rules of a contract. Each figure is the one of the tender, with its
// clause. What the tender leaves open stays empty here and is entered by a person.
export const contractTemplates = {
  "PTC-SHIVPURI": {
    title: "CPWD style EPC contract, PTC Shivpuri",
    source: "NIT 33/EEPCD/BPL/26-27",
    rules: {
      ...emptyRules,
      witness: [
        { ...witness("SAMPLE", ["JE"], 10000, "Register of tests 5.2: samples are taken jointly with the JE. Without a JE the AE comes to all of them"), mandatory: true },
        witness("SAMPLE", ["AE"], 5000, "Register of tests 5.2: at least 50 % of the samples in the presence of the AE"),
        { ...witness("FIELD_TEST", ["JE"], 10000, "Register of tests 5.3: field laboratory tests in the presence of the JE"), mandatory: true },
        witness("FIELD_TEST", ["AE"], 5000, "Register of tests 5.3: at least 50 % of the tests in the presence of the AE"),
        witness("FIELD_TEST", ["EE"], 1000, "Register of tests 5.3: at least 10 % of the tests in the presence of the EE"),
        witness("RECEIPT", ["JE", "AE"], 10000, "Register of tests 6.2.2: the JE or the AE checks every entry of a receipt in the MAS register"),
      ],
      notice: {
        hours: null,
        time: null,
        note: "QAP 1.3(a): the EIC is told the date and the time of a test. The tender gives no number of hours",
      },
      tpqa: {
        engaged: true,
        agency: null,
        note: "QAP 1.9: an agency of the client checks and takes its own samples. Serious findings that are not put right may hold the payment",
      },
      labsNote: "QAP 1.3(e): laboratories of the Government, IITs, NITs and research centres, or any laboratory approved by the EIC",
      outsideNote: "QAP 1.3(c) and (d): tests that the site laboratory cannot do, as often as the CPWD Specifications 2019 or the EIC say. The tender gives no share",
      methods: {
        needed: true,
        client: true,
        note: "QAP 1.1(a) and (b): an activity starts only after the EIC has approved its method statement",
      },
      preActivity: {
        needed: true,
        note: "QAP 1.1(c): before an activity starts in an area the site in-charge and the AE sign its checklist",
      },
      registers: {
        every: 2,
        quarterly: true,
        note: "Register of tests 6.1: copies of all test registers, the MAS register and the hindrance register with each alternate running bill and the final bill, or no payment. QAP 1.4: scanned copies every quarter",
      },
      covering: {
        needed: true,
        note: "QAP (x): water lines, drains, conduits and sewers are tested before they are covered",
      },
    },
  },
};
/** A share in words: 50 %, 54.55 %. @param {number} bp */
export const shareWords = (bp) => (bp % 100 ? (bp / 100).toFixed(2) : String(bp / 100)) + " %";
/** What a share asks of so many: a part counts as a whole one. @param {number} n @param {number} bp */
export const askedOf = (n, bp) => Math.ceil((n * bp) / 10000);
/** The quarter of a day: 2026-Q4. @param {string} day */
export const quarterOf = (day) => day.slice(0, 4) + "-Q" + Math.ceil(Number(day.slice(5, 7)) / 3);
/** The last day of a quarter. @param {string} quarter */
export function quarterEnd(quarter) {
  const [year, q] = quarter.split("-Q").map(Number);
  return new Date(Date.UTC(year, q * 3, 0)).toISOString().slice(0, 10);
}
/** The quarter after this one. @param {string} quarter */
export function nextQuarter(quarter) {
  const [year, q] = quarter.split("-Q").map(Number);
  return q === 4 ? `${year + 1}-Q1` : `${year}-Q${q + 1}`;
}
