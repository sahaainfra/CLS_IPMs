import { replay } from "../../platform/http/idempotency.js";
import { arrivalEntity, billEntity, moveEntity } from "../../../shared/shuttering.js";
import { sendPaper } from "../core/documentFormats.js";
import { billFiles } from "./hireBills.js";
import { arrivalFiles, moveFiles } from "./moves.js";
import { resolvers } from "./papers.js";
import { shutRoutes } from "./routes.js";
import "./close.js";
import "./events.js";
import "./payable.js";
export function withShut(deps) {
  const out = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      [moveEntity]: moveFiles(deps),
      [arrivalEntity]: arrivalFiles(deps),
      [billEntity]: billFiles(deps),
    },
    workflowResolvers: { ...deps.workflowResolvers },
  };
  Object.assign(out.workflowResolvers, resolvers(out));
  return out;
}
export const shut = {
  code: "shut",
  routePrefix: "/shut",
  tables: [
    "items",
    "places",
    "components",
    "sets",
    "set_lines",
    "moves",
    "move_lines",
    "stock",
    "entries",
    "options",
    "hire_bills",
    "hire_bill_lines",
  ].map((t) => "shut_" + t),
  mount(api, deps) {
    for (const [method, path, , answer, created = 200] of shutRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        if (path.startsWith("/shut/reports"))
          return answer(deps, req).then((paper) => sendPaper(res, paper));
        // A read saves nothing and needs no key.
        if (method === "get") return res.json({ data: answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        return res.status(status).json(body);
      });
  },
};
