import { mediaService } from "./media.js";
import { check } from "../eng/validators.js";
export const msgRoutes = [
  ["get", "/msg/media", "core.file.view"],
  ["post", "/msg/media", "core.file.attach"],
];
export const msg = {
  code: "msg",
  routePrefix: "/msg",
  tables: [
    "msg_receipts",
    "msg_media",
    "msg_conversations",
    "msg_members",
    "msg_messages",
  ],
  mount(api, deps) {
    const service = mediaService(deps);
    for (const [method, path] of msgRoutes)
      api[method](path, (req, res) => {
        res.set("Cache-Control", "private, no-store");
        check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
        if (method === "post")
          check(req.is("application/json"), 415, "JSON required");
        const data =
          method === "get"
            ? service.list(req.actor, req.query.projectId, req.query.after)
            : service.send(
                req.actor,
                req.query.projectId,
                req.body,
                req.get("Idempotency-Key"),
                req.get("X-Upload-Owner"),
              );
        res.json({ data });
      });
  },
};
export function unreadCount(db, actor, projects) {
  const count = db.prepare(
    "SELECT COUNT(*) n FROM msg_receipts WHERE company_id=? AND user_id=? AND project_id=? AND read_at IS NULL AND deleted_at IS NULL",
  );
  return projects.reduce(
    (n, p) => n + count.get(actor.companyId, actor.userId, p.code).n,
    0,
  );
}
