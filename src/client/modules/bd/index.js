import { lazy } from "react";
import {
  setupFlag,
  setupPath,
  setupRight,
  tenderFlag,
  tenderView,
} from "../../../shared/bd.js";
import { tenderDataPath } from "../../../shared/tenders.js";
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
const tenders = [
  {
    path: tenderDataPath,
    label: "Tender data",
    permission: tenderView,
    flag: tenderFlag,
    icon: "folder",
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
