export const plantView = "plant.register.view";
export const plantFlag = "ff.plant.p1701";
export const steps = ["Reported", "Checked", "Certified", "Closed"];
export const metrics = {
  machinesOnSite: "Machines on site",
  workingToday: "Working today",
  documentsDue: "Documents due",
  dieselOverLimit: "Diesel over limit",
};
export const listPath = (key) =>
  key === "documentsDue" || key === "repairs"
    ? "/plant/maintenance"
    : "/plant/dashboard";
export const recordLink = (project, id) =>
  "/plant/record?" + new URLSearchParams({ project, id });
