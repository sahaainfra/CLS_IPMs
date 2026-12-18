import { mountHome } from "./routes.js";
export { homeRoutes } from "./routes.js";
export const ui = {
  code: "ui",
  routePrefix: "/ui",
  tables: ["ui_work_items"],
  mount(api, deps) {
    mountHome(api, deps, this.routePrefix);
  },
};
