import { favourites } from "./phone.js";
import { workspace } from "./navigation.js";
export const phoneRoutes = [
  ...["get", "post", "put", "delete"].map((m) => [
    m,
    "/favourites",
    "ui.home.view",
  ]),
  ["get", "/device-settings", "ui.home.view"],
];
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
    "ui_favourites",
  ],
  mount(api, deps) {
    mountHome(api, deps, this.routePrefix);
    for (const [method, path] of phoneRoutes)
      api[method](this.routePrefix + path, (req, res) => {
        res.set("Cache-Control", "no-store");
        const { entries } = workspace(deps, req.actor, req.query.projectId);
        const data =
          path === "/device-settings"
            ? preferences(deps, req.actor, req.query.projectId)
            : favourites(
                deps,
                req.actor,
                entries,
                method,
                req.body,
                req.get("Idempotency-Key"),
              );
        res.json({ data });
      });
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
