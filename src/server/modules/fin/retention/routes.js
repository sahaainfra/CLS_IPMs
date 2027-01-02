import { retentionView } from "../../../../shared/finRetention.js";
import { replay } from "../../../platform/http/idempotency.js";
import { readRetention, releaseHeld } from "./page.js";
// The routes of the money held. The third column is the right of the route.
export const retentionRoutes = [
  ["get", "/fin/retention", retentionView, (d, a, r) => readRetention(d, a, r.query)],
  ["post", "/fin/retention/:id/release", retentionView, (d, a, r, key) => releaseHeld(d, a, r.params.id, r.body, key), 201],
];
export function mountRetention(api, deps) {
  for (const [method, path, , run, status = 200] of retentionRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") return res.json({ data: run(deps, req.actor, req) });
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) },
      }));
      return res.status(result.status).json(result.body);
    });
}
