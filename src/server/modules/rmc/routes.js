import { readRegister } from "./service.js";
export function mount(api, deps) {
  api.get("/rmc/register", (req, res) =>
    res
      .set("Cache-Control", "private, no-store")
      .json({ data: readRegister(deps, req.actor, req.query) }),
  );
}
