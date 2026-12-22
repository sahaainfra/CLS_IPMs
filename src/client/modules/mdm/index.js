import { lazy } from "react";
import {
  registers,
  taxPages,
  aliases,
  mdmView,
  pageFor,
} from "../../../shared/mdmPages.js";
import {
  analysisPath,
  recordPath,
  impactPath,
  schedulePath,
  libraryPath,
} from "./ratePaths";
const Rates = lazy(() => import("./RatePages"));
const Page = lazy(() => import("./MasterPage"));
export const mdmPages = [
  {
    path: "/mdm/home",
    label: "Item Master home",
    permission: mdmView,
    Page: lazy(() => import("./home/MdmHomePage")),
  },
  {
    path: "/admin/items/reports",
    label: "Item Master reports",
    permission: mdmView,
    Page: lazy(() => import("./Reports")),
  },
  ...registers.map((page) => ({
    ...page,
    Page: page.path === libraryPath ? Rates : Page,
  })),
  ...aliases.map(([key, path, label]) => ({
    ...pageFor(key),
    path,
    label,
    Page,
  })),
].map((page) => ({
  ...page,
  icon: "folder",
  flag: taxPages.some((k) => pageFor(k).path === page.path)
    ? "ff.mdm.p0602"
    : "ff.mdm.p0603",
}));
mdmPages.push(
  ...[
    [analysisPath, "Rate analyses"],
    [recordPath, "Rate analysis"],
    [schedulePath, "Schedule of rates"],
    [impactPath, "Rate change impact"],
  ].map(([path, label]) => ({
    path,
    label,
    permission: "mdm.analyse.view",
    flag: "ff.mdm.p0606",
    icon: "folder",
    Page: Rates,
  })),
);
export const entries = mdmPages.map(({ path, label }) => [path, label]);
