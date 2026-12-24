// Words of the service engineer visits, shared by the server and the pages.
export const visitPath = "/plant/service-visits";
export const visitLink = (project, id) =>
  visitPath + "?" + new URLSearchParams({ project, id });
export const visitView = "plant.service.view",
  visitRecord = "plant.service.record",
  visitFlag = "ff.plant.p1709",
  visitEntity = "plant_service_visit";
export const callType = "PLANT_SERVICE_CALL",
  certificateType = "PLANT_SERVICE_VISIT";
export const reasons = {
  BREAKDOWN: "Breakdown",
  SCHEDULED: "Scheduled service",
  WARRANTY: "Warranty or AMC call",
  INSPECTION: "Inspection or certificate",
  OTHER: "Other",
};
export const faultGroups = {
  ENGINE: "Engine",
  HYDRAULIC: "Hydraulic",
  ELECTRICAL: "Electrical",
  TRANSMISSION: "Transmission",
  TYRES: "Tyres or undercarriage",
  STRUCTURE: "Structure",
  OTHER: "Other",
};
export const payers = {
  WE: "We",
  OWNER: "Hire owner",
  WARRANTY: "Warranty or AMC",
};
export const results = {
  COMPLETED: "Completed",
  PARTLY: "Partly completed",
  NOT: "Not completed",
};
export const partConditions = { NEW: "New", REPAIRED: "Repaired" };
export const oldParts = {
  KEPT: "Kept at site",
  TAKEN: "Taken by the firm",
  SCRAPPED: "Scrapped",
};
export const partSources = {
  FIRM: "The firm",
  STORES: "Our stores",
  CASH: "Bought with cash",
};
export const fileKinds = {
  BEFORE: "Before",
  AFTER: "After",
  REPORT: "Engineer's report",
  OLD_PARTS: "Old parts",
  METER: "Meter",
};
export const fileSources = { CAMERA: "Camera", GALLERY: "Gallery" };
export const waitingFor = {
  RECORDER: "Recorder",
  CALL: "Call authorisation",
  OPERATOR: "Operator's check",
  CERTIFICATE: "Certificate",
};
