import { protocolView, sodAccept } from "../../../shared/finProtocol.js";
import { replay } from "../../platform/http/idempotency.js";
import { definitions } from "./protocol.js";
import { acceptConflict, dutyMatrix } from "./sod.js";
// The routes of the protocol. The third column is the right of the route.
/** @type {any[]} */
export const protocolRoutes = [
  ["get", "/fin/protocol/definitions", protocolView, (d, a, r) => definitions(d, a, r.query)],
  ["get", "/fin/protocol/sod", protocolView, (d, a) => dutyMatrix(d, a)],
  ["post", "/fin/protocol/sod/acceptances", sodAccept, (d, a, r) => acceptConflict(d, a, r.body), 201],
];
export function mountProtocol(api, deps) {
  for (const [method, path, , run, status = 200] of protocolRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") return res.json({ data: run(deps, req.actor, req) });
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req) },
      }));
      return res.status(result.status).json(result.body);
    });
}
