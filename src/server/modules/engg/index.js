import { replay } from "../../platform/http/idempotency.js";
import { sendPaper } from "../core/documentFormats.js";
import {
  issueType,
  queryCloseType,
  queryIssueType,
  transmittalType,
  withdrawalType,
} from "../../../shared/engg.js";
import { check } from "../eng/validators.js";
import { issueResolver } from "./issue.js";
import { copyFiles } from "./copies.js";
import { queryCloseResolver, queryFiles, queryIssueResolver } from "./queries.js";
import { revisionFiles } from "./register.js";
import { importPath, showFile } from "./registerRoutes.js";
import { enggRoutes } from "./routes.js";
import { answerFiles, transmittalResolver } from "./transmittals.js";
import { withdrawalResolver } from "./withdrawals.js";
import "./events.js";
import "./needs.js";
// The papers of Drawings in the approval engine and the files of a revision.
export function withEngg(deps) {
  const out = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      engg_drawing_revisions: revisionFiles(deps),
      engg_transmittal_responses: answerFiles(deps),
      engg_copies: copyFiles(deps),
      engg_rfis: queryFiles(deps),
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
    [withdrawalType]: withdrawalResolver(out),
  };
  return out;
}
// A drawing opens in the browser, a report is saved. Neither may run anything.
function sendFile(res, { bytes, type, fileName }) {
  const shown = /^(application\/pdf|image\/)/.test(type);
  res.set(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'",
  );
  res.attachment(fileName + (shown && type === "application/pdf" ? ".pdf" : ""));
  if (shown)
    res.set(
      "Content-Disposition",
      res.get("Content-Disposition").replace("attachment", "inline"),
    );
  return res.type(type).send(bytes);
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
    "ref_removals",
    "withdrawals",
    "file_opens",
  ].map((t) => "engg_" + t),
  mount(api, deps) {
    for (const [method, path, , answer, created = 200] of enggRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "no-store");
        // A read saves nothing and needs no key. A file or a paper comes as it is.
        if (method === "get")
          return Promise.resolve(answer(deps, req)).then((data) =>
            data?.mime
              ? showFile(res, data)
              : data?.inline
                ? sendFile(res, data)
                : data?.pages || data?.bytes
                  ? sendPaper(res, data)
                  : res.json({ data }),
          );
        // The check of an Excel file saves nothing either.
        if (path === importPath && req.body?.dryRun === true)
          return res.json({ data: answer(deps, req) });
        check(req.actor?.userId, 401, "Sign in required");
        const { status, body } = replay(deps, req, () => ({
          status: created,
          body: { data: answer(deps, req, req.get("Idempotency-Key")) },
        }));
        return res.status(status).json(body);
      });
  },
};
