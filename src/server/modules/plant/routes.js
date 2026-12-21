import { readPlant } from "./service.js";
export function mount(api, deps) {
  api.get("/plant/register", (req, res) => {
    res
      .set("Cache-Control", "private, no-store")
      .json({ data: readPlant(deps, req.actor, req.query) });
  });
}
