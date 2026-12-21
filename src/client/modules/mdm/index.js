import { lazy } from "react";
import {
  registers,
  aliases,
  mdmView,
  pageFor,
} from "../../../shared/mdmPages.js";
const Page = lazy(() => import("./MasterPage"));
export const mdmPages = [
  {
    path: "/mdm/home",
    label: "Item Master home",
    permission: mdmView,
    Page: lazy(() => import("./home/MdmHomePage")),
  },
  ...registers.map((page) => ({ ...page, Page })),
  ...aliases.map(([key, path, label]) => ({
    ...pageFor(key),
    path,
    label,
    Page,
  })),
].map((page) => ({ ...page, icon: "folder", flag: "ff.mdm.p0603" }));
export const entries = mdmPages.map(({ path, label }) => [path, label]);
