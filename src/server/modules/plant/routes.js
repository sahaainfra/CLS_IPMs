import { readPlant } from "./service.js";
import { plantHome, plantList, plantRecord } from "./home.js";
export function mount(api, deps) {
  mountOperations(api, deps);
  const reads = {
    register: readPlant,
    home: (d, a, q) => plantHome(d, a, q.projectId),
    list: plantList,
    record: plantRecord,
  };
  for (const [path, load] of Object.entries(reads))
    api.get("/plant/" + path, (req, res) => {
      res
        .set("Cache-Control", "private, no-store")
        .json({ data: load(deps, req.actor, req.query) });
    });
}

import { readPage } from "./pages.js";
import { writeEntry, writeScope } from "./entries.js";
import { check } from "../eng/validators.js";
import { replay } from "../../platform/http/idempotency.js";
export const plantRoutes = [
  ["get", "/plant/pages/:key", "list"],
  ["get", "/plant/pages/:key/record", "record"],
  ["post", "/plant/entries/:kind", "create"],
  ["put", "/plant/entries/:kind", "edit"],
  ["post", "/plant/entries/:kind/submit", "submit"],
];
function mountOperations(api, deps) {
  for (const [method, path, action] of plantRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        const key = req.params.key.replace(/-new$/, "/new");
        const data = readPage(
          deps,
          req.actor,
          key,
          req.query,
          action === "record",
        );
        const { page, size, total } = data;
        return res.json({
          data,
          ...(page ? { page: { page, size, total } } : {}),
        });
      }
      const a = req.actor,
        kind = req.params.kind;
      check(a?.userId, 401, "Sign in required");
      const owner = req.get("X-Upload-Owner");
      check(
        !owner ||
          owner === encodeURIComponent(JSON.stringify([a.companyId, a.userId])),
        403,
        "Wrong session",
      );
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      writeScope(deps, a, kind, req.body);
      const result = replay(deps, req, () => ({
        status: 200,
        body: {
          data: writeEntry(
            deps,
            a,
            kind,
            req.body,
            action,
            req.get("Idempotency-Key"),
          ),
        },
      }));
      res.status(result.status).json(result.body);
    });
}
