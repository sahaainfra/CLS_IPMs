// BIM: the rights, states, options and the requirements sheet that the server
// and the pages share. In this ERP the three letters of the model file format
// mean Issued For Construction, so the words are always "BIM model" or "model
// file (.ifc)".
import { modelView } from "./bimPaths.js";
export * from "./bimPaths.js";
export const modelManage = "bim.model.manage",
  modelRelease = "bim.model.release";
// The lists of BIM that are printed and who may print them.
export const bimReportKeys = Object.fromEntries(
  ["bim-models", "bim-requirements", "bim-parts", "bim-elements"].map((key) => [key, modelView]),
);
// The type of the release paper in the approval engine.
export const releaseType = "BIM_MODEL_RELEASE";
export const disciplines = {
  ARCH: "Architecture",
  STR: "Structure",
  MEP: "Services (MEP)",
  SITE: "Site and landscape",
  COMBINED: "All disciplines together",
};
export const modelStates = { ACTIVE: "Active", RETIRED: "Retired" };
// Where a version stands. CONVERTING, READY and FAILED belong to the reading of
// the file (ERP-463). CHECK: a person looks at it before it is released.
export const versionStates = {
  UPLOADED: "Uploaded",
  CONVERTING: "Reading the file",
  CHECK: "In check",
  READY: "Ready to release",
  FAILED: "Could not be read",
  RELEASED: "Released",
  SUPERSEDED: "Replaced",
};
// What may follow what. The release itself goes only through the approval.
export const versionMoves = {
  UPLOADED: ["CONVERTING", "CHECK"],
  CONVERTING: ["READY", "CHECK", "FAILED", "UPLOADED"],
  FAILED: ["CONVERTING"],
  CHECK: ["CONVERTING", "READY"],
  READY: ["CONVERTING", "CHECK"],
  RELEASED: [],
  SUPERSEDED: [],
};
export const canBeSent = ["CHECK", "READY"];
// The site opens these. Everything else is for Planning and the designer desk.
export const seenBySite = ["RELEASED", "SUPERSEDED"];
export const MiB = 1024 * 1024,
  // One part of an upload is at most 8 MB.
  partLimit = 8 * MiB,
  partLeast = 64 * 1024;
export const modelMime = "application/x-step",
  modelFileKind = "BIM_MODEL",
  wrongFile =
    "Ask the designer for the .ifc file. A Revit or ArchiCAD file cannot be opened here";
export const projectsKey = "bim.enabled_projects",
  sizeKey = "bim.max_file_mb",
  sheetKey = "bim.opt.requirements_sheet",
  memoryKey = "bim.convert.memory_mb",
  timeKey = "bim.convert.timeout_minutes",
  shapeKey = "bim.opt.shape_volume",
  setsKey = "bim.keep_property_sets";
// The options of the settings page. `standard` holds until somebody changes it.
export const bimOptions = [
  {
    key: projectsKey,
    label: "Projects that use BIM",
    help: "A project shows its BIM models only when it is switched on here. The other projects do not change.",
    unit: "PROJECTS",
    standard: [],
  },
  {
    key: sizeKey,
    label: "Largest model file",
    help: "A larger file is refused before the upload starts.",
    unit: "MB",
    standard: 500,
  },
  {
    key: sheetKey,
    label: "Model requirements sheet",
    help: "The list that tells the designer how to export the model file (.ifc).",
    unit: "SWITCH",
    standard: true,
  },
  {
    key: shapeKey,
    label: "Volume from the shape",
    help: "Where the file states no quantity, the volume is worked out from the shape and marked so.",
    unit: "SWITCH",
    standard: true,
  },
  {
    key: setsKey,
    label: "Property sets to keep",
    help: "The common sets are always kept. Write the names of the designer's own sets here, one in a line.",
    unit: "NAMES",
    standard: [],
  },
  {
    key: memoryKey,
    label: "Memory for reading a file",
    help: "One file is read at a time, beside the ERP. A very large model needs more.",
    unit: "MEMORY",
    standard: 2048,
  },
  {
    key: timeKey,
    label: "Longest time for reading a file",
    help: "A reading that takes longer is stopped, so that the next file can go on.",
    unit: "MINUTES",
    standard: 20,
  },
];
export const requirementStates = {
  OPEN: "Not checked yet",
  DONE: "Done",
  NOT_DONE: "Not done",
  NOT_NEEDED: "Not needed",
};
// What the designer must deliver, so that the ERP can use the model. A project
// may word each line in its own way. The code stays: the reading of the file
// (ERP-463) marks the line by its code.
export const requirementLines = [
  ["SCHEMA", "Export the model file (.ifc) in the format IFC4 or IFC2X3"],
  [
    "QUANTITIES",
    "Switch on the base quantities. In Revit the export setting is “Export base quantities”",
  ],
  ["LEVELS", "Split walls and columns by level"],
  [
    "STOREYS",
    "Make every floor a building storey, with the same name as the location in the ERP",
  ],
  ["TAGS", "Fill the mark or tag of every element"],
  [
    "PROPERTIES",
    "Fill the material, the grade (M30), the size and the wall thickness on every element",
  ],
  [
    "ONE_MATERIAL",
    "One element has one material. A sunshade is not part of the block wall, and a stair is drawn as a stair",
  ],
  [
    "BOQ_CODES",
    "Write the BOQ item code on each element as a classification, where the designer agrees to do it",
  ],
  [
    "SAME_GUID",
    "The same element keeps its GUID between revisions. Export again from the same model, never from a redrawn one",
  ],
  ["ONE_FILE", "One file for each building and discipline"],
  ["STEEL", "Model the reinforcement only where the contract asks for it"],
].map(([code, words]) => ({ code, words }));
// The two lists on paper: columns for Excel and PDF.
export const reportColumns = {
  models: [
    { key: "title", label: "Model", width: 34 },
    { key: "building", label: "Building", width: 20 },
    { key: "discipline", label: "Discipline", width: 18 },
    { key: "author", label: "Author firm", width: 24 },
    { key: "version", label: "Version", width: 10 },
    { key: "state", label: "Status", width: 16 },
    { key: "size", label: "Size (MB)", type: "number", width: 12 },
    { key: "sentBy", label: "Sent by", width: 18 },
    { key: "sentOn", label: "Sent on", type: "date", width: 14 },
  ],
  requirements: [
    { key: "no", label: "No.", type: "number", width: 8 },
    { key: "words", label: "Requirement", width: 80 },
    { key: "source", label: "Clause and page", width: 26 },
    { key: "state", label: "Status", width: 18 },
    { key: "note", label: "Note", width: 36 },
  ],
};
export const sizeText = (bytes) =>
  bytes >= MiB / 10
    ? (bytes / MiB).toLocaleString("en-IN", {
        minimumFractionDigits: bytes < 10 * MiB ? 2 : 0,
        maximumFractionDigits: bytes < 10 * MiB ? 2 : 0,
      }) + " MB"
    : Math.max(1, Math.round(bytes / 1024)) + " KB";
// The name of one element of one version of one model of one project. Later
// prompts carry this whole key into picks, links and quality records: a mark or
// a name alone never says which element is meant.
const guid = /^[0-3][0-9A-Za-z_$]{21}$/;
export const isElementGuid = (value) =>
  typeof value === "string" && guid.test(value);
export const elementKey = ({ projectId, modelId, versionId, guid: id }) =>
  [projectId, modelId, versionId, id].join("|");
