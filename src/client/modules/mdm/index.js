import { lazy } from "react";
import { pages, mdmView, pageFor } from "../../../shared/mdmPages.js";
const Page = lazy(() => import("./MasterPage"));
export const mdmPages = [
  {
    path: "/mdm/home",
    label: "Item Master home",
    permission: mdmView,
    Page: lazy(() => import("./home/MdmHomePage")),
  },
  ...pages.map((page) => ({ ...page, Page })),
  {
    ...pageFor("items"),
    path: "/admin/items/new",
    label: "New item",
    permission: "mdm.item.create",
    Page,
  },
].map((page) => ({ ...page, icon: "folder", flag: "ff.mdm.p0603" }));
export const entries = mdmPages.map(({ path, label }) => [path, label]);
