import { authKey } from "../../platform/auth/index.js";
import { delivery } from "./delivery.js";
import { service } from "./service.js";
import { routes } from "./routes.js";
export { routes };
export function mount(api, deps) {
  const execute = service({
    ...deps,
    key: authKey(deps.config),
    deliver: deps.deliver || delivery(deps.config),
  });
  for (const [method, path, action, access] of routes) {
    api[method](this.routePrefix + path, (req, res) => {
      res.set("Cache-Control", "no-store");
      if (!access || req.get("sec-fetch-site") === "cross-site")
        throw Object.assign(Error("Forbidden"), { status: 403 });
      if (
        method === "post" &&
        !req.is("application/json") &&
        (req.headers["transfer-encoding"] ||
          Number(req.headers["content-length"]))
      )
        throw Object.assign(Error("JSON required"), { status: 415 });
      res.json({
        data: execute(req, res, action, access === "public" ? null : access),
      });
    });
  }
}
