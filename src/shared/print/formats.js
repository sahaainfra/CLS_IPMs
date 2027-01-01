// The format register: which papers the company has, who looks after each and
// which layouts can be chosen. The rows of the first revision are in the migration.
export const formatsPath = "/core/document-formats",
  formatsFlag = "ff.core.print_documents",
  formatsView = "core.formats.view",
  formatsEdit = "core.formats.edit",
  formatType = "CORE_FORMAT";
export const modules = {
  PUR: { label: "Purchase", manager: "PROCMGR" },
  SUB: { label: "Subcontracts", manager: "COMMGR" },
  STR: { label: "Stores", manager: "PROCMGR" },
  BIL: { label: "Client billing", manager: "COMMGR" },
  ACC: { label: "Accounts", manager: "ACCMGR" },
  ADM: { label: "Administration", manager: "HRMGR" },
  SIT: { label: "Site work", manager: "COMMGR" },
  HSE: { label: "Safety", manager: "COMMGR" },
};
// Every choice with its words. The first word of a list is the default.
export const choices = {
  style: { boxes: "Boxes", light: "Light", compact: "Compact" },
  termsPlace: { annexure: "Annexure", "same-page": "Same page" },
  termsColumns: { 2: "2 columns", 1: "1 column" },
  signaturesAt: { order: "On the order", end: "After the terms" },
  signPerRow: { 4: "4 boxes", 3: "3 boxes" },
  secondLanguage: { none: "English only", te: "Telugu", hi: "Hindi" },
  // An image of a signature is neither a DSC nor an eSign. Which paper needs which
  // kind: confirm with the company's legal and tax advisers.
  signature: {
    image: "Image on approval",
    name: "Name only",
    pen: "Pen on paper",
    dsc: "DSC · Waiting for provider set-up",
    esign: "Aadhaar eSign · Waiting for provider set-up",
  },
  mono: { false: "Colour", true: "Black and white" },
};
export const choiceLabels = {
  style: "Look",
  termsPlace: "Place of the terms",
  termsColumns: "Columns of the terms",
  signaturesAt: "Place of the signatures",
  signPerRow: "Signatures in a row",
  secondLanguage: "Second language",
  signature: "Kind of signing",
  mono: "Printer",
};
export const defaultLayout = {
  style: "boxes",
  termsPlace: "annexure",
  termsColumns: 2,
  signaturesAt: "order",
  signPerRow: 4,
  secondLanguage: "none",
  signature: "image",
  mono: false,
};
// A choice arrives as a word of an address or as a value of JSON.
export function readLayout(input = {}) {
  const out = {};
  for (const [key, allowed] of Object.entries(choices)) {
    if (input[key] === undefined || input[key] === "") continue;
    const word = String(input[key]);
    if (!Object.hasOwn(allowed, word)) return null;
    out[key] =
      typeof defaultLayout[key] === "number"
        ? Number(word)
        : typeof defaultLayout[key] === "boolean"
          ? word === "true"
          : word;
  }
  return out;
}
