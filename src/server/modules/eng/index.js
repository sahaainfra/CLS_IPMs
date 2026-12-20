import { workflow } from "../../platform/workflow/service.js";
import { check } from "./validators.js";
export const routes = [
 ["post","/tasks/:id/query","query","workflow.protocol.act"],
 ["post","/queries/:id/answer","answer","workflow.protocol.view"],
 ["post","/tasks/:id/factor","factor","workflow.protocol.act"],
 ["post","/instances/:id/seen","seen","workflow.protocol.act"],
  ["get", "/protocol", "protocol", "workflow.protocol.view"],
  ["get", "/protocol/mine", "mine", "workflow.protocol.view"],
  ["get", "/protocol/signoff", "signoff", "workflow.protocol.view"],
  ["get", "/tasks", "tasks", "workflow.protocol.view"],
  ["get", "/instances/:id", "describe", "workflow.protocol.view"],
  ["post", "/tasks/:id/act", "act", "workflow.protocol.act"],
  ["post", "/instances/:id/resubmit", "resubmit", "workflow.protocol.act"],
  ["post", "/instances/:id/withdraw", "withdraw", "workflow.protocol.act"],
  ["get", "/definitions", "definitions", "workflow.definition.manage"],
  [
    "post",
    "/definitions/:id/activate",
    "activate",
    "workflow.definition.manage",
  ],
];
export const eng = {
  code: "wf",
  routePrefix: "/workflow",
  tables: [
    "line_decisions", "conditions", "queries", "cycle_snapshots", "submit_checklists", "seen", "remark_files", "factor_checks", "held_drafts", "policy_changes",
    "definitions",
    "activations",
    "instances",
    "tasks",
    "history",
    "matrix",
    "authority_limits",
    "delegations",
    "requests",
    "outbox",
  ].map((t) => "wf_" + t),
  mount(api, deps) {
    const service = workflow(deps);
    for (const [method, path, action] of routes)
      api[method](this.routePrefix + path, (req, res) => {
        res.set("Cache-Control", "no-store");
        check(req.actor, 401, "Sign in required");
        check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
        const {
          actor,
          params: { id },
          query,
        } = req;
        const key = req.get("Idempotency-Key");
        if (action === "mine" || action === "tasks")
          return res.json(
            service.mine(
              actor,
              action === "tasks" ? { ...query, status: "waiting" } : query,
            ),
          );
        if (method === "post") {
          check(req.is("application/json"), 415, "JSON required");
          return res.json({
            data:
              ["query","answer","seen","factor"].includes(action)?service.interact(actor,id,action,req.body,key,req.sessionId):action === "activate"
                ? service.activate(actor, id, key)
                : service.transition(actor, id, action, req.body, key,req.sessionId),
          });
        }
        res.json({ data: service[action](actor, id ?? query) });
      });
  },
};
