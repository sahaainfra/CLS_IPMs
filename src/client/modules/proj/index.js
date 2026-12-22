import { lazy } from "react";
import { projectFlag, projectPages } from "../../../shared/projectPages";
const Home = lazy(() => import("./home/ProjHomePage"));
const Workspace = lazy(() => import("./Workspace"));
export const projPages = projectPages.map((page) => ({
  ...page,
  Page: page.key === "home" ? Home : Workspace,
  flag: projectFlag,
  icon: "folder",
}));
