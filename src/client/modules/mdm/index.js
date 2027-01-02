import { lazy } from "react";
import {
  registers,
  taxPages,
  aliases,
  mdmView,
  pageFor,
} from "../../../shared/mdmPages.js";
import {
  changesPath,
  partnerOptionsPath,
  partnerView,
  statutoryPath,
} from "../../../shared/partners.js";
import {
  bookPath,
  indexPath,
  libraryFlag as sorFlag,
  rateView,
} from "../../../shared/rateSchedules.js";
import { importFlag, importPath, importRight } from "../../../shared/sorImport.js";
import { basicFlag, leadPath } from "../../../shared/basicRates.js";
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
mdmPages.push(
  {
    path: bookPath,
    label: "Schedule book",
    permission: rateView,
    flag: sorFlag,
    icon: "folder",
    Page: lazy(() => import("./SorBook")),
  },
  {
    path: indexPath,
    label: "Cost index",
    permission: rateView,
    flag: sorFlag,
    icon: "folder",
    Page: lazy(() => import("./CostIndex")),
  },
  {
    path: importPath,
    label: "Import a schedule",
    permission: importRight,
    flag: importFlag,
    icon: "folder",
    Page: lazy(() => import("./SorImport")),
  },
);
// ERP-363
mdmPages.push({
  path: leadPath,
  label: "Lead and lift",
  permission: rateView,
  flag: basicFlag,
  icon: "folder",
  Page: lazy(() => import("./LeadLift")),
});
const Partners = lazy(() => import("./partners/PartnerPages"));
mdmPages.push(
  ...[
    [statutoryPath, "Partner tax and bank"],
    [changesPath, "Partner changes"],
    [partnerOptionsPath, "Partner options"],
  ].map(([path, label]) => ({
    path,
    label,
    permission: partnerView,
    flag: "ff.mdm.p0603",
    icon: "folder",
    Page: Partners,
  })),
);
export const entries = mdmPages.map(({ path, label }) => [path, label]);
