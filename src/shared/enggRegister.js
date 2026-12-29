// The drawing register: what the server and the pages share.
import { drawingView } from "./engg.js";
export const registerPath = "/engg/drawings",
  drawingPath = "/engg/drawing",
  sitePath = "/engg/site";
// The chips of the register. A drawing can stand under more than one: one that
// is in use while its next revision waits for approval.
export const registerChips = {
  All: "",
  "In use": "IN_USE",
  Waiting: "WAITING",
  "With client": "WITH_CLIENT",
  "Not usable": "NOT_USABLE",
  Superseded: "SUPERSEDED",
};
export const registerSort = ["number", "issued"];
export const registerReport = "engg-drawing-register",
  registerReportKeys = { [registerReport]: drawingView };
// The Excel file that brings a register into the ERP.
export const importColumns = [
  ["number", "Drawing number"],
  ["title", "Title"],
  ["discipline", "Discipline"],
  ["revision", "Revision"],
  ["status", "Status"],
  ["issuedOn", "Issued on", false],
  ["wbs", "WBS codes", false],
  ["location", "Location", false],
  ["designer", "Designer code", false],
  ["size", "Sheet size", false],
  ["scale", "Scale", false],
];
export const importDates = ["issuedOn"],
  importMax = 300,
  elementsMax = 300;
// The words that stand on every page of a file that is not for work any more.
export const supersededWords = "SUPERSEDED, DO NOT USE",
  withdrawnWords = "WITHDRAWN, DO NOT USE";
// What an engineer reads while the new revision waits for the Project Manager.
export const waitsForRelease =
  "A newer revision is approved and waiting for the PM's release";
