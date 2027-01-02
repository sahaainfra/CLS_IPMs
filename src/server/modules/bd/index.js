import { replay } from "../../platform/http/idempotency.js";
import * as awards from "./awards.js";
import * as credentials from "./credentials.js";
import * as deposits from "./deposits.js";
import * as leads from "./leads.js";
import * as ohp from "./ohp.js";
import * as options from "./options.js";
import { bdRoutes } from "./routes.js";
import * as submissions from "./submissions.js";
import * as tenders from "./tenders.js";
import "./events.js";
const areas = [options, leads, tenders, submissions, awards, credentials, ohp];
export function withBd(deps) {
  const out = { ...deps, workflowResolvers: { ...deps.workflowResolvers } };
  for (const area of areas)
    Object.assign(out.workflowResolvers, area.resolvers(out));
  out.fileResolvers = {
    ...deps.fileResolvers,
    ...tenders.fileResolvers(out),
    ...credentials.fileResolvers(out),
    ...deposits.fileResolvers(out),
  };
  return out;
}
export const bd = {
  code: "bd",
  routePrefix: "/bd",
  tables: areas.flatMap((area) => area.tables),
  mount(api, deps) {
    for (const [method, path, , answer, status = 200] of bdRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "private, no-store");
        if (method === "get") {
          const data = answer(deps, req.actor, req);
          // A workbook is sent as a file, everything else as an answer.
          return data?.fileName
            ? res.attachment(data.fileName).send(data.bytes)
            : res.json({ data });
        }
        const result = replay(deps, req, () => ({
          status,
          body: {
            data: answer(deps, req.actor, req, req.get("Idempotency-Key")),
          },
        }));
        return res.status(result.status).json(result.body);
      });
  },
};
