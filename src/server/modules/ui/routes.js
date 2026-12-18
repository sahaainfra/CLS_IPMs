import { uiHome } from "./home.js";
export const homeRoutes = [
  ["/home", "ui.home.view"],
  ["/home/needs-you", "ui.home.view"],
];
export function mountHome(api, deps, prefix) {
  const home = uiHome(deps);
  for (const [path] of homeRoutes)
    api.get(prefix + path, (req, res) => {
      res.set("Cache-Control", "no-store");
      const data = home(req.actor, req.query.projectId);
      res.json({
        data:
          path === "/home"
            ? data
            : {
                items: data.work.filter((r) => !r.done),
                totals: data.totals,
                asOf: data.asOf,
              },
      });
    });
}
