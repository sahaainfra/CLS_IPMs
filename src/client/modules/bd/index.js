import { lazy } from "react";
import {
  setupFlag,
  setupPath,
  setupRight,
  tenderFlag,
  tenderView,
} from "../../../shared/bd.js";
import {
  decisionPath,
  decisionsPath,
  decisionView,
  newTenderPath,
  tenderCalendarPath,
  tenderCreate,
  tenderDashPath,
  tenderDataPath,
  tenderPath,
  tendersPath,
} from "../../../shared/tenders.js";
import {
  ohpFlag,
  ohpPath,
  ohpProfilePath,
  ohpView,
} from "../../../shared/ohp.js";
// The pages of Tenders. Each area of the module adds its own block.
const setup = [
  {
    path: setupPath,
    label: "Rate setup",
    permission: setupRight,
    flag: setupFlag,
    icon: "settings",
    Page: lazy(() => import("./RateSetup")),
  },
];
// The pages of ERP-359. The list of ERP-356 keeps its address, the menu leads here.
const page = (path, label, icon, load, more = {}) => ({
  path,
  label,
  permission: tenderView,
  flag: tenderFlag,
  icon,
  Page: lazy(load),
  ...more,
});
const aside = { menu: false };
const tenders = [
  page(tenderDashPath, "Tender dashboard", "chart", () => import("./tenders/Dashboard")),
  page(tendersPath, "Tender register", "folder", () => import("./tenders/Register")),
  page(tenderPath, "Tender", "folder", () => import("./tenders/Tender"), aside),
  page(newTenderPath, "New tender", "folder", () => import("./tenders/NewTender"), { ...aside, permission: tenderCreate }),
  page(decisionsPath, "Go or no-go", "check", () => import("./tenders/Decisions"), { permission: decisionView }),
  page(decisionPath, "Evaluation of a go or no-go", "check", () => import("./tenders/Decisions"), { ...aside, permission: decisionView }),
  page(tenderCalendarPath, "Tender calendar", "calendar", () => import("./tenders/Calendar")),
  {
    path: tenderDataPath,
    label: "Tender data",
    permission: tenderView,
    flag: tenderFlag,
    icon: "folder",
    menu: false,
    Page: lazy(() => import("./TenderData")),
  },
];
const overheads = [
  {
    path: ohpPath,
    label: "Overheads and profit",
    permission: ohpView,
    flag: ohpFlag,
    icon: "calculator",
    Page: lazy(() => import("./OhpProfiles")),
  },
  {
    path: ohpProfilePath,
    label: "Overhead and profit profile",
    permission: ohpView,
    flag: ohpFlag,
    icon: "calculator",
    menu: false,
    Page: lazy(() => import("./OhpProfile")),
  },
];
export const bdPages = [...setup, ...tenders, ...overheads];
