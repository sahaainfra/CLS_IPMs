import { lazy } from "react";
import { rmcFlag, rmcView, metrics, pathFor } from "../../../shared/rmc";
const register = lazy(() => import("./Register"));
const gate = { permission: rmcView, flag: rmcFlag, icon: "folder" };
export const rmcPages = [
  {
    ...gate,
    path: "/rmc/home",
    label: "Plant home",
    Page: lazy(() => import("./home/RmcHomePage")),
  },
  ...Object.keys(metrics).map((key) => ({
    ...gate,
    path: pathFor(key),
    label: metrics[key].label,
    Page: register,
  })),
];
