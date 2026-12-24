import { fleetPages } from "../../../shared/fleet";
import { lazy } from "react";
import { visitFlag, visitPath, visitView } from "../../../shared/serviceVisits";
import { billFlag, billPath } from "../../../shared/serviceBills";
import { plantView, plantFlag } from "../../../shared/plant.js";
import { operations } from "../../../shared/plantPages.js";
const page = lazy(() => import("./Operations"));
const register = lazy(() => import("./Register"));
export const plantPages = [
  {
    path: "/plant/home",
    label: "Machinery",
    Page: lazy(() => import("./home/PlantHomePage")),
  },
  {
    path: "/plant/reports",
    label: "Machinery reports",
    Page: lazy(() => import("./Reports")),
  },
  { path: "/plant/dashboard", label: "Plant Dashboard", Page: register },
  {
    path: "/plant/maintenance",
    label: "Maintenance Dashboard",
    Page: register,
  },
  { path: "/plant/record", label: "Machinery record", Page: register },
]
  .map((p) => ({
    ...p,
    permission: plantView,
    flag: plantFlag,
    icon: "folder",
  }))
  .concat(
    [...operations, ...fleetPages].map((o) => ({
      ...o,
      Page: page,
      icon: "folder",
    })),
  );
plantPages.splice(
  plantPages.findIndex((p) => p.path === "/plant/owning-cost") + 1,
  0,
  {
    path: "/plant/machine-rates",
    label: "Machine rates",
    permission: "plant.fleet.costs",
    flag: "ff.plant.p1707",
    icon: "folder",
    Page: lazy(() => import("./MachineRates")),
  },
);
plantPages.push({
  path: visitPath,
  label: "Service engineer visits",
  permission: visitView,
  flag: visitFlag,
  icon: "folder",
  Page: lazy(() => import("./ServiceVisits")),
});
plantPages.push({
  path: billPath,
  label: "Service bills",
  permission: visitView,
  flag: billFlag,
  icon: "folder",
  Page: lazy(() => import("./ServiceBills")),
});
plantPages.push({
  path: "/admin/approval-matrix",
  label: "Approval Matrix",
  permission: "workflow.definition.manage",
  flag: "ff.workflow.protocol",
  icon: "folder",
  Page: lazy(() => import("./ApprovalMatrix")),
});
export const entries = plantPages.map(({ path, label }) => [path, label]);
