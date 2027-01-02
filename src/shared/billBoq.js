// The items of the client's BOQ as they are billed (ERP-147): what the server and the page
// share.
export const boqFlag = "ff.bill.p2227",
  boqPath = "/bill/boq";
export const itemWords = {
  NOT_STARTED: "Not started",
  WITHIN: "Within the limit",
  NEAR: "Near the limit",
  BEYOND: "Beyond the limit",
  COMPLETE: "Complete",
};
export const itemWordTones = { WITHIN: "good", COMPLETE: "good", NEAR: "warn", BEYOND: "bad" };
export const itemSources = { PAPER: "From the paper BOQ", EXTRA: "Approved by the client" };
