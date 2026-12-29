import { moneyView } from "./subcontracts.js";
// The statements of a subcontractor and the confirmation of the balance: names
// that the server and the pages share.
export const statementFlag = "ff.ctr.p1717",
  statementView = moneyView,
  confirmSend = "ctr.balconf.send",
  statementsPath = "/ctr/statements",
  confirmationsPath = "/ctr/balance-confirmations",
  confirmOption = "ctr.opt.balance_confirmation",
  // How often a letter is made for every subcontractor who works for us.
  confirmEvery = "ctr.balconf.quarterly",
  // The link of a letter works for so many days.
  linkDays = 30,
  statementReportKey = "ctr-statement",
  letterReportKey = "ctr-balance-confirmation",
  notPosted = "Not posted yet";
// The tabs, in the order of the page: key, word and the title of the paper.
export const statementKinds = [
  ["account", "Account", "Account statement"],
  ["billwise", "Bill-wise", "Bill-wise statement"],
  ["workorder", "Work order and budget", "Work order and budget"],
  ["retention", "Retention", "Retention statement"],
  ["advance", "Advances", "Advance statement"],
  ["recoveries", "Recoveries", "Recovery statement"],
  ["tds", "TDS", "TDS statement"],
  ["gst", "GST", "GST statement"],
  ["material", "Material", "Material statement"],
];
export const confirmStates = {
  MADE: "Not sent yet",
  SENT: "Waiting",
  AGREED: "Agreed",
  NOT_AGREED: "Not agreed",
};
