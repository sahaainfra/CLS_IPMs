import { adminPages, adminService } from "./admin.js";
export const adminRoutes = Object.entries(adminPages).flatMap(
  ([page, [view, edit]]) => {
    const path = "/core/" + page;
    return [
      ["get", path, view, page],
      ["patch", path, edit, page],
      ...(page === "company-settings" ? [] : [["post", path, edit, page]]),
      ...(page === "numbering" ? [["post", path + "/submit", edit, page]] : []),
    ];
  },
);
export function mountAdmin(api, deps) {
  for (const [method, path, , page] of adminRoutes) {
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const service = adminService(deps, req.actor, page);
      const data =
        method === "get"
          ? service.list(req.query)
          : service.save(
              path.endsWith("/submit") ? "submit" : method,
              req.body,
              req.get("Idempotency-Key"),
            );
      res.json({ data });
    });
  }
}
