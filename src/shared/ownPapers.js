// The approval papers of these modules show the names of their approvers and
// carry no old wording of an amount. One prefix a line, so that prompts built
// side by side join easily.
const prefixes = [
  "PROC",
  "INV",
  "CTR",
  "ENGG",
  "SITE",
  "BILL",
  "CLIENT",
  "SHUT",
  "BIM",
  "QA",
  "HSE",
];
const types = [
  "FMC_CHANGE",
  "MDM_PARTNER_CHANGE",
  "FIN_AP_BILL",
  "FIN_AP_DIRECT",
  "FIN_CENTRE_TRANSFER",
  "FIN_VOUCHER",
  "FIN_PAYMENT",
  "FIN_CASH_EXCEPTION",
  "FIN_BUDGET_RELEASE",
  "FIN_ASSET",
  "FIN_GUARANTEE_MONEY",
  "FIN_BANK_LETTER",
  "FIN_GST_ITC",
];
/** @param {string} type */
export const ownPaper = (type) => prefixes.includes(type.split("_")[0]);
/** @param {string} type */
export const namedPaper = (type) => ownPaper(type) || types.includes(type);
