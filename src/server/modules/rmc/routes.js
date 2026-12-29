import {mountBatchReports} from "./reports.js";
import {mountEnergy} from "./powerRoutes.js";
import { readRegister } from "./service.js";
import { rmcHome, list, record, remind } from "./home.js";
import { replay } from "../../platform/http/idempotency.js";
import { check } from "../eng/validators.js";
export function mount(api, deps) {
  mountPages(api, deps);
  mountEnergy(api,deps);
  mountBatchReports(api,deps);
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

import { pages } from "../../../shared/rmcPages.js";
import { access, discard, documents, save, submit } from "./operations.js";
import { checkMix, readPage } from "./reads.js";
import { plan, production } from "./plan.js";
import { event, makeTicket } from "./delivery.js";

export const rmcRoutes = [
  ...["silos", "scales"].map((k) => [
    "get",
    "/rmc/plants/:id/" + k,
    "consumption",
    k,
  ]),
  ["get", "/rmc/production/board", "production"],
  ["get", "/rmc/mix-designs/check", "mix-designs", "check"],
  ["get", "/rmc/board", "receipt", "board"],
  ["get", "/rmc/reports/mixer-trips", "delivery-tickets", "trips"],
  ["get", "/rmc/requisitions/:id/plan", "requisitions", "plan"],
  ...["tickets", "delivery-tickets"].flatMap((k) => [
    ["get", "/rmc/" + k + "/by-code", "receipt", "code"],
    ...["arrive", "receive", "reject", "events"].map((action) => [
      "post",
      "/rmc/" + k + "/:id/" + action,
      "receipt",
      action,
    ]),
  ]),
  // A draft that nobody sent is given up by its maker.
  ["post", "/rmc/requisitions/:id/discard", "requisitions", "discard"],
  ...["schedule", "close", "machines"].map((action) => [
    action === "machines" ? "put" : "post",
    "/rmc/requisitions/:id/" + action,
    "requisitions",
    action,
  ]),
  ...pages.flatMap(({ key }) => {
    const path = "/rmc/" + key;
    const routes = [["get", path, key]];
    if (key !== "cost-report") routes.push(["get", path + "/:id", key]);
    if (documents[key]) {
      routes.push(["post", path, key, "create"]);
      if (key !== "delivery-tickets")
        routes.push(
          ["patch", path + "/:id", key, "edit"],
          ["post", path + "/:id/submit", key, "submit"],
        );
    }
    return routes;
  }),
];
function mountPages(api, deps) {
  for (const [method, path, key, action] of rmcRoutes)
    api[method](path, (req, res) => {
      const {
        actor,
        query,
        params: { id },
        body: b,
      } = req;
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        const g = access(deps, actor, key, query.projectId);
        return res.json({
          data:
            action === "plan"
              ? plan(g, id)
              : action === "check"
                ? checkMix(query)
                : readPage(g, query, id, action),
        });
      }
      check(actor?.userId, 401, "Sign in required");
      const owner = req.get("X-Upload-Owner");
      check(
        (!owner ||
          owner ===
            encodeURIComponent(
              JSON.stringify([actor.companyId, actor.userId]),
            )) &&
          req.get("sec-fetch-site") !== "cross-site",
        403,
        "Wrong session",
      );
      const kind =
        { arrive: "ARRIVED", receive: "RECEIVED", reject: "REJECTED" }[
          action
        ] ?? b?.kind;
      const schedule = ["machines", "schedule", "close"].includes(action);
      const permission =
        key === "receipt"
          ? ["BACK", "DEPARTED"].includes(kind)
            ? "rmc.batch.create"
            : "rmc.ticket.receive"
          : schedule
            ? "rmc.requisition.schedule"
            : documents[key][2];
      const g = access(deps, actor, key, b?.projectId, permission);
      const run = () => {
        if (schedule) return production(g, id, b, action);
        if (key === "receipt") return event(g, id, b, kind);
        if (key === "delivery-tickets") return makeTicket(g, b);
        if (action === "submit") return submit(g, id);
        if (action === "discard") return discard(g, id);
        return save(g, b, id, action === "edit");
      };
      const result = replay(deps, req, () => ({
        status: 200,
        body: { data: run() },
      }));
      res.status(result.status).json(result.body);
    });
}
