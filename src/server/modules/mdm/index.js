import { mount } from "./routes.js";
export { register, master, withMdm } from "./service.js";
export const mdm = {
  code: "mdm",
  routePrefix: "/mdm",
  tables: [
    "mdm_items",
    "mdm_work",
    "mdm_item_profiles",
    "mdm_changes",
    "mdm_catalog",
    "mdm_item_specs",
  ],
  mount,
};
