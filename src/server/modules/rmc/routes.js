import { readRegister } from "./service.js";
import { rmcHome, list, record, remind } from "./home.js";
import { replay } from "../../platform/http/idempotency.js";
import { check } from "../eng/validators.js";
export function mount(api, deps) {
  const reads = {
    register: readRegister,
    home: (d, a, q) => rmcHome(d, a, q.projectId),
    list,
    record,
  };
  for (const [path, load] of Object.entries(reads))
    api.get("/rmc/" + path, (req, res) =>
      res
        .set("Cache-Control", "private, no-store")
        .json({ data: load(deps, req.actor, req.query) }),
    );
  api.post("/rmc/remind", (req, res) => {
    check(req.body?.id, 422, "Choose a record");
    const row = record(deps, req.actor, req.body);
    check(row.canRemind, 403, "Reminder unavailable");
    const result = replay(deps, req, () => ({
      status: 200,
      body: { data: remind(deps, req.actor, req.body) },
    }));
    res.status(result.status).json(result.body);
  });
}
