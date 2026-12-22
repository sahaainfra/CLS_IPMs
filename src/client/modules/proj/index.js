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
    Page: Money,
  });
