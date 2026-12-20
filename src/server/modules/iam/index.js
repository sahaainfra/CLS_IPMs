import { authKey } from "../../platform/auth/index.js";
import { delivery } from "./delivery.js";
import { service } from "./service.js";
import { routes } from "./routes.js";
export { routes };
export const authAliases = routes
  .filter(([, , action]) =>
    [
      "login",
      "me",
      "logout",
      "send",
      "verify",
      "pinSet",
      "pinVerify",
      "setup",
      "confirm",
      "backup",
      "forgot",
      "reset",
      "change",
    ].includes(action),
  )
  .map(([method, path, action, access]) => [
    method,
    action === "me" ? "/auth/me" : path,
    action,
    access,
  ]);
export function mount(api, deps) {
  const execute = service({
    ...deps,
    key: deps.authKey??authKey(deps.config),
    deliver: deps.deliver || delivery(deps.config),
  });
  for (const [method, path, action, access] of [
    ...routes.map(([method, path, ...other]) => [
      method,
      this.routePrefix + path,
      ...other,
    ]),
    ...authAliases,
  ]) {
    api[method](path, (req, res) => {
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
