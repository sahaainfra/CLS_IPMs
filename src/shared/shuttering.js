// The words, rights and pages of Shuttering, once for the server and the browser.
export const shutFlag = "ff.shut.p0519",
  shutView = "shut.view",
  shutMove = "shut.move",
  // The number series of a movement belongs to a right that ends in "create".
  shutMoveCreate = "shut.move.create",
  masterEdit = "shut.master.edit",
  settingsEdit = "shut.settings.edit",
  // Cost, hire rates and values are read with the right of the Stores ledger.
  shutMoney = "inv.ledger.view",
  homePath = "/shut/home",
  registerPath = "/shut/stock",
  movesPath = "/shut/moves",
  setsPath = "/shut/sets",
  settingsPath = "/shut/settings",
  moveEntity = "shut_moves",
  // The photos of a transfer at its arrival belong to the receiving project.
  arrivalEntity = "shut_arrivals",
  transferType = "SHUT_TRANSFER",
  lossType = "SHUT_LOSS";
/** @type {Record<string, string>} */
export const ownerships = { OWN: "Own", RENTED: "Rented" };
/** @type {Record<string, string>} */
export const itemKinds = {
  PLATE: "Shuttering plate",
  PROP: "Adjustable prop",
  SPAN: "Adjustable span",
  U_JACK: "U-jack",
  BASE_JACK: "Base jack",
  H_FRAME: "H-frame",
  CUP_VERTICAL: "Cup-lock vertical",
  CUP_LEDGER: "Cup-lock ledger",
  COLUMN_BOX: "Column box",
  SLAB_PANEL: "Slab panel",
  OTHER: "Other piece",
};
/** @type {Record<string, string>} */
export const units = { NOS: "nos", M2: "m²" };
/** @type {Record<string, string>} */
export const rateBases = { DAY: "Per day", MONTH: "Per month" };
/** @type {Record<string, string>} */
export const placeKinds = {
  YARD: "Yard",
  SITE: "Site",
  AREA: "Floor or pour area",
};
// CHECK holds pieces whose damage or loss waits for a decision, TRANSIT what is
// on the road between two projects.
/** @type {Record<string, string>} */
export const pieceStates = {
  IN_USE: "In use",
  READY: "Ready",
  REPAIR: "Under repair",
  CHECK: "Waiting for decision",
  SCRAP: "Scrap",
  TRANSIT: "On the road",
};
/** @type {Record<string, string>} */
export const moveKinds = {
  RECEIVE: "Receive",
  ISSUE: "Issue to pour area",
  DESHUTTER: "Deshuttering",
  SHIFT: "Shift inside the site",
  TRANSFER: "Transfer to another project",
  REPAIR: "Send for repair",
  REPAIRED: "Back from repair",
  LOSS: "Damage or loss",
  RETURN: "Return to the hirer",
};
/** @type {Record<string, string>} */
export const sources = {
  STORES: "From our store",
  OPENING: "Counted before the ERP",
  HIRE: "Hired in",
};
/** @type {Record<string, string>} */
export const outcomes = {
  READY: "Good",
  REPAIR: "To repair",
  SCRAP: "Damaged beyond repair",
  LOST: "Missing",
};
/** @type {Record<string, string>} */
export const moveStates = {
  POSTED: "Posted",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
  DISPATCHED: "On the road",
  RECEIVED: "Received",
};
/** @type {Record<string, string>} */
export const movePhotos = {
  SHUT_PIECES: "Photo of the pieces",
  SHUT_DAMAGE: "Photo of the damage",
};
export const shutOptions = [
  {
    key: "shut.opt.enabled",
    label: "Shuttering register",
    help: "New movements of shuttering can be posted. The register stays open to read when it is off.",
    standard: true,
  },
  {
    key: "shut.opt.uses_count",
    label: "Count the uses",
    help: "Each deshuttering adds one use to the pieces that are our own.",
    standard: true,
  },
];
// Every list as Excel and PDF, with its page.
export const shutReports = [
  ["items", "Shuttering material master"],
  ["stock", "Shuttering register"],
  ["idle", "Idle rented shuttering"],
  ["areas", "Shuttering by pour area"],
  ["sets", "Formwork sets"],
  ["moves", "Shuttering movements"],
].map(([key, title]) => ({ key, title, logKey: "inv-shut-" + key }));
export const shutReportKeys = Object.fromEntries(
  shutReports.map((r) => [r.logKey, shutView]),
);
// m² of a number of pieces, in thousandths, rounded once.
export const areaOf = (milli, areaMilli) =>
  areaMilli == null ? null : Math.round((milli * areaMilli) / 1000);
export const count = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: milli % 1000 ? 3 : 0,
    maximumFractionDigits: 3,
  });
export const measure = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
