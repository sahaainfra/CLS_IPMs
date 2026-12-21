import { fleetPages } from "../../../shared/fleet";
import { lazy } from "react";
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
export const entries = plantPages.map(({ path, label }) => [path, label]);
