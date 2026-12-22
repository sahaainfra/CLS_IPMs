import { lazy } from "react";
import { rmcFlag } from "../../../shared/rmc";
import { pages } from "../../../shared/rmcPages";
const Page = lazy(() => import("./Operations"));
export const rmcPages = [
  {
    path: "/rmc/power-staff",
    label: "Materials, power and staff",
    flag: "ff.rmc.p2003",
    permission: "rmc.cost.view",
    icon: "folder",
    Page: lazy(() => import("./Power")),
  },
  {
    path: "/rmc/reports",
    label: "Plant reports",
    flag: "ff.rmc.p2002",
    permission: "rmc.batch.view",
    icon: "folder",
    Page: lazy(() => import("./Reports")),
  },
  {
    path: "/est/rates",
    label: "Rate library",
    flag: "ff.est.register",
    permission: "est.rate.view",
    icon: "folder",
    Page: lazy(() => import("./Library")),
  },
  {
    permission: "rmc.requisition.view",
    flag: rmcFlag,
    icon: "folder",
    path: "/rmc/home",
    label: "Plant home",
    Page: lazy(() => import("./home/RmcHomePage")),
  },
  ...pages.map(({ path, label, permission, flag }) => ({
    path,
    label,
    permission,
    flag,
    icon: "folder",
    Page,
  })),
];
