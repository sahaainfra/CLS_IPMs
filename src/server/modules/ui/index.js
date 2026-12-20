import { mountAgentic } from "./agentic.js";
import { myDay } from "./myDay.js";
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
    "ui_profile_records","ui_profile_layouts", "ui_reporting_lines",
    "ui_home_samples", "ui_dashboard_downloads",
    "ui_work_items",
    "ui_agentic_state",
    "ui_agentic_changes",
    "ui_agentic_templates",
    "ui_agentic_links",
    "ui_agentic_dismissals",
    "ui_agentic_history",
    "ui_agentic_closes",
    "ui_agentic_views",
    "ui_options",
    "ui_preferences",
    "ui_navigation_entries",
    "ui_context",
    "ui_favourites",
  ],
  mount(api, deps) {
    mountHome(api, deps, this.routePrefix);
    mountAgentic(api, deps);
    api.get("/ui/my-day", (req, res) =>
      res
        .set("Cache-Control", "no-store")
        .json({ data: myDay(deps, req.actor, req.query.projectId) }),
    );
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
