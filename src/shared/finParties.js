// The party ledgers of Accounts: the kinds, their control accounts and the words,
// once for the server and the browser.
export const partiesPath = "/finance/parties",
  partyPage = "/finance/parties/party",
  lettersPath = "/finance/balance-confirmations";
export const partiesFlag = "ff.fin.p2321";
export const partiesView = "fin.party.view";
export const lettersSend = "fin.balconf.send";
export const checkOption = "fin.opt.subledger_daily_check",
  letterOption = "fin.opt.balance_confirmation";
export const partyStatementKey = "fin-party-statement",
  partyLetterKey = "fin-balance-confirmation";
export const partyReportKeys = {
  [partyStatementKey]: partiesView,
  [partyLetterKey]: partiesView,
};
/** The page of one party. */
export const partyTo = (type, id) =>
  partiesPath + "/" + type + "/" + encodeURIComponent(id);
// What a control account holds of its parties. BALANCE is what is due now.
export const accountRoles = {
  BALANCE: "Due now",
  UNBILLED: "Not billed yet",
  RETENTION: "Retention",
  SECURITY: "Security deposit",
  WITHHELD: "Money withheld",
  ADVANCE: "Advance left",
  EARNED: "Hire earned",
  COST: "Cost",
};
/** @typedef {{label:string,one:string,key:"partner"|"employee"|"machine"|"bank",accounts:Record<string,string>}} PartyLedger */
/** One ledger for each kind of party. Every line on its control accounts names a
 * party of that kind. @type {Record<string,PartyLedger>} */
export const partyLedgers = {
  clients: {
    label: "Clients",
    one: "Client",
    key: "partner",
    accounts: {
      140001: "BALANCE",
      140002: "RETENTION",
      140004: "SECURITY",
      140005: "WITHHELD",
      240001: "ADVANCE",
      240014: "ADVANCE",
    },
  },
  suppliers: {
    label: "Suppliers",
    one: "Supplier",
    key: "partner",
    accounts: {
      230001: "BALANCE",
      230002: "BALANCE",
      230004: "BALANCE",
      230006: "UNBILLED",
      160001: "ADVANCE",
    },
  },
  subcontractors: {
    label: "Subcontractors",
    one: "Subcontractor",
    key: "partner",
    accounts: {
      230003: "BALANCE",
      230005: "RETENTION",
      230007: "SECURITY",
      230008: "UNBILLED",
      160002: "ADVANCE",
    },
  },
  employees: {
    label: "Employees",
    one: "Employee",
    key: "employee",
    accounts: {
      240002: "BALANCE",
      240003: "BALANCE",
      160003: "ADVANCE",
      150004: "ADVANCE",
    },
  },
  machines: {
    label: "Machines",
    one: "Machine",
    key: "machine",
    accounts: { 560013: "EARNED", 560003: "COST", 560006: "COST" },
  },
  banks: {
    label: "Banks",
    one: "Bank account",
    key: "bank",
    accounts: { 150002: "BALANCE", 220001: "BALANCE" },
  },
};
// The accounts where the tax that is cut from a party stands: by us, and from us.
export const tdsAccounts = {
  ours: ["240010", "240011"],
  theirs: ["160008", "160009"],
};
// The kinds of the partner master that a kind of party takes. Everybody who is
// not a client and not a subcontractor supplies us.
export const kindOf = (kind) =>
  kind === "Customer"
    ? "clients"
    : kind === "Subcontractor"
      ? "subcontractors"
      : "suppliers";
export const checkStates = {
  EQUAL: "Equal",
  DIFFERENCE: "Difference",
  EMPTY: "Nothing posted yet",
};
// Why a line stands on a control account and in no party ledger.
export const strayReasons = {
  NO_PARTY: "Posted without a party",
  WRONG_PARTY: "This party does not belong to this account",
};
export const partyTabs = [
  ["", "Bills"],
  ["payments", "Payments"],
  ["holds", "Advances and holds"],
  ["tax", "Tax"],
  ["statement", "Statement"],
  ["history", "History"],
];
// The age of an open paper, from its day.
export const ageBands = [
  ["d30", 30, "Up to 30 days"],
  ["d60", 60, "31 to 60 days"],
  ["d90", 90, "61 to 90 days"],
  ["over", Infinity, "Over 90 days"],
];
export const letterStates = {
  MADE: "Not sent yet",
  SENT: "Waiting",
  AGREED: "Agreed",
  DIFFERS: "Differs",
  NO_REPLY: "No reply",
};
export const sentWays = {
  HAND: "By hand",
  POST: "By post or courier",
  EMAIL: "By e-mail from our mailbox",
};
/** Debit is above zero. The word of the side stands behind the amount. */
export const sideOf = (paise) => (paise > 0 ? "Dr" : paise < 0 ? "Cr" : "");
