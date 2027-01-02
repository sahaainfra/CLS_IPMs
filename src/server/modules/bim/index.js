import "../../../shared/words/bim.js";
import { replay } from "../../platform/http/idempotency.js";
import { releaseType } from "../../../shared/bim.js";
import "./events.js";
import { versionFiles } from "./models.js";
import { releaseResolver } from "./release.js";
import { bimRoutes } from "./routes.js";
import { finish, putPart } from "./uploads.js";
import { elementOf } from "./report.js";
import { askForReading } from "./reading.js";
// The release paper in the approval engine, the files of a version and its elements. The
// server gives bimReading, the worker that reads a new file (modelReading in reading.js).
export function withBim(deps) {
  const out = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      bim_model_versions: versionFiles(deps),
    },
  };
  out.bimElements = deps.bimElements ?? elementOf;
  if (deps.bimReading)
    out.bimReader = (g, version) => {
      askForReading({ ...g, deps: out }, version);
      deps.bimReading.wake();
    };
  out.workflowResolvers = {
    ...deps.workflowResolvers,
    [releaseType]: releaseResolver(out),
  };
  return out;
}
// These two work on the disk while other people go on. A part that comes twice,
// or a second finish, gives the same answer, so they keep no key.
const slow = new Set([putPart, finish]);
export const bim = {
  code: "bim",
  routePrefix: "/bim",
  tables: [
    "models",
    "model_versions",
    "version_drawings",
    "uploads",
    "requirements",
    "options",
    "jobs",
    "elements",
    "version_reports",
  ].map((t) => "bim_" + t),
  mount(api, deps) {
    for (const [method, path, , answer, created = 200] of bimRoutes)
      api[method](path, async (req, res) => {
        res.set("Cache-Control", "no-store");
        if (method === "get" || slow.has(answer))
          return res.json({ data: await answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        return res.status(status).json(body);
      });
  },
};
