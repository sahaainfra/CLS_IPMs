import { replay } from "../../platform/http/idempotency.js";
import { billRoutes } from "./billRoutes.js";
import { check } from "../eng/validators.js";
import {
  addFile,
  changeVisit,
  createVisit,
  listVisits,
  machineVisits,
  operatorCheck,
  readVisit,
  submitCall,
  submitVisit,
} from "./serviceVisits.js";
const base = "/plant/service-visits";
export const visitRoutes = [
  ["get", base, (d, a, r) => listVisits(d, a, r.query)],
  [
    "get",
    base + "/:id",
    (d, a, r) => readVisit(d, a, r.params.id, r.query.projectId),
  ],
  [
    "get",
    "/plant/equipment/:id/service-visits",
    (d, a, r) => machineVisits(d, a, r.params.id, r.query.projectId),
  ],
  ["post", base, (d, a, r) => createVisit(d, a, r.body), 201],
  ["patch", base + "/:id", (d, a, r) => changeVisit(d, a, r.params.id, r.body)],
  [
    "post",
    base + "/:id/files",
    (d, a, r, key) => addFile(d, a, r.params.id, r.body, key),
    201,
  ],
  [
    "post",
    base + "/:id/call/submit",
    (d, a, r, key) => submitCall(d, a, r.params.id, r.body, key),
  ],
  [
    "post",
    base + "/:id/operator-check",
    (d, a, r) => operatorCheck(d, a, r.params.id, r.body),
  ],
  [
    "post",
    base + "/:id/submit",
    (d, a, r, key) => submitVisit(d, a, r.params.id, r.body, key),
  ],
];
export function mountVisits(api, deps) {
  for (const [method, path, act, status = 200] of [
    ...visitRoutes,
    ...billRoutes,
  ])
    api[method](path, (req, res) => {
      const { actor: a } = req;
      res.set("Cache-Control", "private, no-store");
      check(a?.userId, 401, "Sign in required");
      if (method === "get") return res.json({ data: act(deps, a, req) });
      const owner = req.get("X-Upload-Owner");
      check(
        !owner ||
          owner === encodeURIComponent(JSON.stringify([a.companyId, a.userId])),
        403,
        "Wrong session",
      );
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      check(req.body && typeof req.body === "object", 422, "Check the entry");
      const result = replay(deps, req, () => ({
        status,
        body: { data: act(deps, a, req, req.get("Idempotency-Key")) },
      }));
      res.status(result.status).json(result.body);
    });
}
