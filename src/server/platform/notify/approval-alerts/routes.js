import { alertsAdmin, approvalView } from "../../../../shared/approvalAlerts.js";
import { listGroups, readGroup } from "../../../modules/msg/conversations.js";
import { sendPaper } from "../../../modules/core/documentFormats.js";
import { replay } from "../../http/idempotency.js";
import { readApproval, readCard } from "./detail.js";
import { alertFile } from "./reports.js";
import {
  readEvents,
  readFollows,
  readPeople,
  readPosts,
  retryPost,
  saveFollow,
  saveGroup,
  saveMute,
  saveRoutes,
  saveSettings,
} from "./settings.js";
// The calls of the approval alerts and of the groups they are posted in. The third
// column is the right of the call; each paper is checked with its own right as well.
const N = "/ntf/";
/** @type {any[]} */
export const alertRoutes = [
  ["get", "/approvals/:docType/:docId", approvalView, (d, a, r) => readApproval(d, a, r.params.docType, r.params.docId)],
  ["get", "/approvals/:docType/:docId/card", approvalView, (d, a, r) => readCard(d, a, r.params.docType, r.params.docId, r.query)],
  ["get", N + "approval-events", alertsAdmin, (d, a) => readEvents(d, a)],
  ["put", N + "approval-routes/:docType", alertsAdmin, (d, a, r) => saveRoutes(d, a, r.params.docType, r.body)],
  ["put", N + "approval-settings", alertsAdmin, (d, a, r) => saveSettings(d, a, r.body)],
  ["get", N + "approval-posts", alertsAdmin, (d, a, r) => readPosts(d, a, r.query)],
  ["post", N + "approval-posts/:id/retry", alertsAdmin, (d, a, r) => retryPost(d, a, r.params.id)],
  ["get", N + "approval-groups", alertsAdmin, (d, a) => readPeople(d, a)],
  ["post", N + "approval-groups", alertsAdmin, (d, a, r) => saveGroup(d, a, r.body), 201],
  ["put", N + "approval-groups/:id", alertsAdmin, (d, a, r) => saveGroup(d, a, r.body, r.params.id)],
  ["put", N + "approval-mutes/:groupId", approvalView, (d, a, r) => saveMute(d, a, r.params.groupId, r.body)],
  ["get", N + "approval-follows", approvalView, (d, a) => readFollows(d, a)],
  ["put", N + "approval-follows/:docType", approvalView, (d, a, r) => saveFollow(d, a, r.params.docType, r.body)],
  ["get", "/msg/conversations", "ui.home.view", (d, a) => listGroups(d, a)],
  ["get", "/msg/conversations/:id/messages", "ui.home.view", (d, a, r) => readGroup(d, a, r.params.id, r.query)],
];
export const alertFiles = [["get", N + "approval-reports/:key/file", alertsAdmin]];
export function mountAlerts(api, deps) {
  for (const [method, path, , run, status = 200] of alertRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") return res.json({ data: run(deps, req.actor, req) });
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req) },
      }));
      return res.status(result.status).json(result.body);
    });
  api.get(N + "approval-reports/:key/file", async (req, res) =>
    sendPaper(res, await alertFile(deps, req.actor, req.params.key, req.query)),
  );
}
/** One line in the list of modules. */
export const ntf = {
  code: "ntf",
  routePrefix: "/ntf",
  tables: [
    "ntf_approval_settings",
    "ntf_approval_events",
    "ntf_approval_routes",
    "ntf_approval_posts",
    "ntf_approval_mutes",
    "ntf_approval_follows",
    "ntf_push_queue",
  ],
  mount: mountAlerts,
};
