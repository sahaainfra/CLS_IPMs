import { ledgers } from "./ledgers";
import { projectText } from "./labels";
import { lazy } from "react";
import { projectPages } from "../../../shared/projectPages";
const Money = lazy(() => import("./Money"));
const Home = lazy(() => import("./home/ProjHomePage"));
const Workspace = lazy(() => import("./Workspace"));
export const projPages = [
  ...projectPages.slice(0, 3),
  projectPages.at(-1),
  ...projectPages.slice(3, -1),
].map((page) => ({
  ...page,
  Page: page.key === "home" ? Home : page.key === "money" ? Money : Workspace,
  icon: page.key === "money" ? "erp.group.projects" : "folder",
}));
for (const [path, label, , permission, key] of ledgers)
  projPages.push({
    ...projPages.find((p) => p.key === "money"),
    key,
    path,
    label,
    permission,
    te: projectText("te")(label),
    hi: projectText("hi")(label),
    Page: Money,
  });
projPages.push({
  key: "reports",
  kind: "report",
  path: "/proj/reports",
  label: "Project reports",
  te: projectText("te")("Project reports"),
  hi: projectText("hi")("Project reports"),
  icon: "erp.group.projects",
  permission: "proj.project.view",
  flag: "ff.proj.p1001",
  Page: lazy(() => import("./Reports")),
});
