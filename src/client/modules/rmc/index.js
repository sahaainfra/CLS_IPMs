import { lazy } from "react";
import { rmcFlag } from "../../../shared/rmc";
import { pages } from "../../../shared/rmcPages";
const Page = lazy(() => import("./Operations"));
export const rmcPages = [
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
