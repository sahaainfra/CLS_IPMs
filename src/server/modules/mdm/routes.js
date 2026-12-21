import { scope } from "./access.js";
import { nextCode, checkItem, requestItem } from "./items.js";
import { register } from "./service.js";
import { readPage, writePage } from "./pages.js";
import { mdmHome } from "./home.js";
import { replay } from "../../platform/http/idempotency.js";
export const mdmRoutes = [
  ["get", "/mdm/items/next-code", "preview"],
  ["post", "/mdm/items/check", "check"],
  ["post", "/mdm/items", "request"],
  ["get", "/mdm/home", "home"],
  ["get", "/mdm/pages/:key", "list"],
  ["get", "/mdm/pages/:key/record", "record"],
  ["post", "/mdm/pages/:key", "create"],
  ["put", "/mdm/pages/:key", "edit"],
  ["post", "/mdm/pages/:key/submit", "submit"],
];
function mountPages(api, deps) {
  for (const [method, path, action] of mdmRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const key = req.params.key,
        a = req.actor;
      if (action === "preview")
        return res.json({ data: nextCode(deps, a, req.query) });
      if (action === "check")
        return res.json({ data: checkItem(deps, a, req.body) });
      if (action === "request") {
        scope(deps, a, "items", req.body?.projectId);
        const result = replay(deps, req, () => ({
          status: 200,
          body: { data: requestItem(deps, a, req.body) },
        }));
        return res.status(result.status).json(result.body);
      }
      if (method === "get")
        return res.json({
          data:
            action === "home"
              ? mdmHome(deps, a, req.query.projectId)
              : readPage(deps, a, key, req.query, action === "record"),
        });
      scope(deps, a, key, req.body?.projectId, true);
      const result = replay(deps, req, () => ({
        status: 200,
        body: { data: writePage(deps, a, key, req.body, action) },
      }));
      res.status(result.status).json(result.body);
    });
}

export function mount(api, deps) {
  mountPages(api, deps);
  api.get("/mdm/register", (req, res) =>
    res
      .set("Cache-Control", "private, no-store")
      .json({ data: register(deps, req.actor, req.query.projectId) }),
  );
}
