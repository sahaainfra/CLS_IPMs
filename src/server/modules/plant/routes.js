import { mountVisits } from "./visitRoutes.js";
import { createMachine, readMaster } from "./master.js";
import { jobFile, submitPlan } from "./maintenance.js";
import { plantReport, reportMenu } from "./reports.js";
import { previewRent } from "./rent.js";
import { nameWork } from "./works.js";
import { attachMeter, logHistory } from "./shifts.js";
import { fuelRead, reviewFuel } from "./diesel.js";
import { rateRead, sendRates, rateAccess } from "./rates.js";
import { operation } from "../../../shared/plantPages.js";
import { pageScope } from "./entries.js";
import { equipmentData, machineScope } from "./equipment.js";
import { savePaper } from "./documents.js";
import { readPlant } from "./service.js";
import { plantHome, plantList, plantRecord } from "./home.js";
export function mount(api, deps) {
  mountOperations(api, deps);
  mountVisits(api, deps);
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

import { readPage } from "./pages.js";
import { writeEntry, writeScope } from "./entries.js";
import { check } from "../eng/validators.js";
import { replay } from "../../platform/http/idempotency.js";
export const plantRoutes = [
  ["get", "/plant/equipment", "master"],
  ["post", "/plant/equipment", "addMachine"],
  ["get", "/plant/pm/plans", "plans"],
  ["get", "/plant/pm/due", "serviceDue"],
  ["post", "/plant/pm/plans", "addPlan"],
  ["post", "/plant/job-cards/:id/files", "billFile"],
  ["get", "/plant/reports", "catalog"],
  ["get", "/plant/reports/:key", "report"],
  ["post", "/plant/hire-bills/preview", "rent"],
  ["post", "/plant/hire-bills/:id/work", "work"],
  ["get", "/plant/logs/:id/history", "chain"],
  ["post", "/plant/logs/:id/files", "logs"],
  ["post", "/plant/fuel/dips/:id/file", "fuel-dip"],
  ["get", "/plant/fuel/reconciliation", "reconciliation"],
  ["get", "/plant/fuel/matching", "matching"],
  ["get", "/plant/fuel/over-limit", "over-limit"],
  ["post", "/plant/fuel/anomalies", "review"],
  ["get", "/plant/machine-rates", "rates"],
  ["get", "/plant/hire-agreements", "hire"],
  ["get", "/plant/fleet/costs", "costs"],
  ["post", "/plant/machine-rates/send-to-library", "publish"],
  ["post", "/mdm/resource-rates", "publish"],
  ["put", "/plant/resource-rates/:id", "publish"],
  ["get", "/plant/equipment/:id", "details"],
  ["get", "/plant/equipment/:id/documents", "documents"],
  ["post", "/plant/equipment/:id/documents", "paper"],
  ["get", "/plant/equipment/:id/tag", "tag"],
  ["get", "/plant/equipment/:id/history", "history"],
  ["get", "/plant/allocations", "deployment"],
  ["get", "/plant/logs", "logs"],
  ["get", "/plant/issues", "issues"],
  ["get", "/plant/fuel/consumption", "consumption"],
  ["get", "/plant/maintenance/history", "maintenance"],
  ["get", "/plant/fleet/snapshots", "cost"],
  ["get", "/plant/documents/due", "due"],
  ["get", "/plant/pages/:key", "list"],
  ["get", "/plant/pages/:key/record", "record"],
  ["post", "/plant/entries/:kind", "create"],
  ["put", "/plant/entries/:kind", "edit"],
  ["post", "/plant/entries/:kind/submit", "submit"],
];
function mountOperations(api, deps) {
  for (const [method, path, action] of plantRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        if (["master", "plans", "serviceDue"].includes(action))
          return res.json({
            data: readMaster(deps, req.actor, req.query, action),
          });
        if (action === "report" || action === "catalog")
          return res.json({
            data:
              action === "catalog"
                ? reportMenu(deps, req.actor, req.query)
                : plantReport(deps, req.actor, req.params.key, req.query),
          });
        if (action === "chain")
          return res.json({
            data: logHistory(deps, req.actor, req.params.id, req.query),
          });
        if (
          ["over-limit", "matching", "reconciliation"].includes(action) ||
          (action === "consumption" && !req.query.equipmentId)
        )
          return res.json({
            data: fuelRead(deps, req.actor, action, req.query),
          });
        if (
          ["rates", "costs", "hire"].includes(action) ||
          (action === "cost" && !req.query.equipmentId)
        )
          return res.json({
            data: rateRead(deps, req.actor, req.query, action),
          });
        if (!req.params.key)
          return res.json({
            data: equipmentData(
              deps,
              req.actor,
              action,
              req.params.id,
              req.query,
            ),
          });
        const key = req.params.key.replace(/-new$/, "/new");
        const data = readPage(
          deps,
          req.actor,
          key,
          req.query,
          action === "record",
        );
        const { page, size, total } = data;
        return res.json({
          data,
          ...(page ? { page: { page, size, total } } : {}),
        });
      }
      const a = req.actor,
        kind = req.params.kind;
      check(a?.userId, 401, "Sign in required");
      const owner = req.get("X-Upload-Owner");
      check(
        !owner ||
          owner === encodeURIComponent(JSON.stringify([a.companyId, a.userId])),
        403,
        "Wrong session",
      );
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      if (["addMachine", "addPlan", "billFile"].includes(action)) {
        const s = writeScope(
          deps,
          a,
          {
            addMachine: "equipment",
            addPlan: "pm-schedule",
            billFile: "job-cards",
          }[action],
          req.body,
        );
        const key = req.get("Idempotency-Key");
        const result = replay(deps, req, () => ({
          status: 200,
          body: {
            data:
              action === "addMachine"
                ? createMachine(deps, a, s, req.body, key)
                : action === "addPlan"
                  ? submitPlan(deps, a, req.body, key)
                  : jobFile(deps, a, s, req.params.id, req.body, key),
          },
        }));
        return res.status(result.status).json(result.body);
      }
      if (action === "work") {
        const result = replay(deps, req, () => ({
          status: 200,
          body: { data: nameWork(deps, a, req.params.id, req.body) },
        }));
        return res.status(result.status).json(result.body);
      }
      if (action === "rent")
        return res.json({ data: previewRent(deps, a, req.body) });
      if (["logs", "fuel-dip", "publish", "review"].includes(action)) {
        const { body, params } = req;
        if (action === "publish") rateAccess(deps, a, body);
        else if (action === "review")
          pageScope(deps, a, operation("fuel-anomalies"), body?.projectId);
        else writeScope(deps, a, action, body);
        const result = replay(deps, req, () => ({
          status: 200,
          body: {
            data:
              action === "publish"
                ? sendRates(deps, a, body, params.id)
                : action === "review"
                  ? reviewFuel(deps, a, body)
                  : attachMeter(
                      deps,
                      a,
                      action,
                      params.id,
                      body,
                      req.get("Idempotency-Key"),
                    ),
          },
        }));
        return res.status(result.status).json(result.body);
      }
      if (action === "paper") {
        const { m } = machineScope(
          deps,
          a,
          req.params.id,
          req.body?.projectId,
          true,
        );
        const result = replay(deps, req, () => ({
          status: 200,
          body: {
            data: savePaper(deps, a, m, req.body, req.get("Idempotency-Key")),
          },
        }));
        return res.status(result.status).json(result.body);
      }
      writeScope(deps, a, kind, req.body);
      const result = replay(deps, req, () => ({
        status: 200,
        body: {
          data: writeEntry(
            deps,
            a,
            kind,
            req.body,
            action,
            req.get("Idempotency-Key"),
          ),
        },
      }));
      res.status(result.status).json(result.body);
    });
}
