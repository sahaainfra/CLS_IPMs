import { readPlant } from "./service.js";
import { plantHome, plantList, plantRecord } from "./home.js";
export function mount(api, deps) {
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
