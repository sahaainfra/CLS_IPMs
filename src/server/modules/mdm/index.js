import { mount } from "./routes.js";
export { register, master, withMdm } from "./service.js";
export const mdm = {
  code: "mdm",
  routePrefix: "/mdm",
  tables: ["mdm_items", "mdm_work"],
  mount,
};
