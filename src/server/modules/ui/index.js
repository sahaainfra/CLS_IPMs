import { navigationService, navigationRoutes } from "./navigation.js";
export { navigationRoutes };
import { preferences, preferenceRoutes } from "./preferences.js";
export { preferenceRoutes };
import { mountHome } from "./routes.js";
export { homeRoutes } from "./routes.js";
export const ui = {
  code: "ui",
  routePrefix: "/ui",
  tables: [
    "ui_work_items",
    "ui_preferences",
    "ui_navigation_entries",
    "ui_context",
  ],
  mount(api, deps) {
    mountHome(api, deps, this.routePrefix);
    const navigate = navigationService(deps);
    for (const [method, path] of navigationRoutes)
      api[method](this.routePrefix + path, (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ data: navigate(path, req.actor, req.query, req.body) });
      });
    for (const [method, path] of preferenceRoutes)
      api[method](this.routePrefix + path, (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({
          data: preferences(
            deps,
            req.actor,
            req.query.projectId,
            method === "patch" ? (req.body ?? null) : undefined,
          ),
        });
      });
  },
};
