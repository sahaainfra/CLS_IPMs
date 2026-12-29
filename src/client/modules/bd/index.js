import { lazy } from "react";
import { setupFlag, setupPath, setupRight } from "../../../shared/bd.js";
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
export const bdPages = [...setup];
