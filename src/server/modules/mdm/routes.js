import { register } from "./service.js";
export function mount(api, deps) {
  api.get("/mdm/register", (req, res) =>
    res
      .set("Cache-Control", "private, no-store")
      .json({ data: register(deps, req.actor, req.query.projectId) }),
  );
}
