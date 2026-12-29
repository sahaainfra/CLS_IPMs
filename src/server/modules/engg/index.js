import { replay } from "../../platform/http/idempotency.js";
import { sendPaper } from "../core/documentFormats.js";
import {
  issueType,
  queryCloseType,
  queryIssueType,
  transmittalType,
} from "../../../shared/engg.js";
import { issueResolver } from "./issue.js";
import { queryCloseResolver, queryIssueResolver } from "./queries.js";
import { revisionFiles } from "./register.js";
import { importPath, showFile } from "./registerRoutes.js";
import { enggRoutes } from "./routes.js";
import { transmittalResolver } from "./transmittals.js";
import "./events.js";
// The papers of Drawings in the approval engine and the files of a revision.
export function withEngg(deps) {
  const out = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      engg_drawing_revisions: revisionFiles(deps),
    },
  };
  // The resolvers know each other: a paper that is sent again goes through its
  // own door and comes back to the engine.
  out.workflowResolvers = {
    ...deps.workflowResolvers,
    [issueType]: issueResolver(out),
    [transmittalType]: transmittalResolver(out),
    [queryIssueType]: queryIssueResolver(out),
    [queryCloseType]: queryCloseResolver(out),
  };
  return out;
}
export const engg = {
  code: "engg",
  routePrefix: "/engg",
  tables: [
    "drawings",
    "drawing_revisions",
    "drawing_links",
    "releases",
    "transmittals",
    "transmittal_items",
    "transmittal_responses",
    "copies",
    "rfis",
    "deliverables",
    "design_submittals",
    "dsp_stages",
    "crs",
    "drawing_uses",
    "options",
    "elements",
  ].map((t) => "engg_" + t),
  mount(api, deps) {
    for (const [method, path, , answer, created = 200] of enggRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        // A read saves nothing and needs no key. A file comes as it is.
        if (method === "get") {
          const out = answer(deps, req);
          return out?.then
            ? out.then((file) => (file.mime ? showFile(res, file) : sendPaper(res, file)))
            : res.json({ data: out });
        }
        // The check of an Excel file saves nothing either.
        if (path === importPath && req.body?.dryRun === true)
          return res.json({ data: answer(deps, req) });
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        return res.status(status).json(body);
      });
  },
};
