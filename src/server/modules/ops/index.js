import { can } from "../../platform/authz/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { store } from "../updates/store.js";
import {
  board,
  raise,
  fulfil,
  processDepartures,
  companyAccess,
  requisitionResolver,
} from "./requisitions.js";
import { list, policy, resolver, request, setLocation } from "./backups.js";
import {
  download as collect,
  scheduledCompany,
  startBackup,
  startRestoreTest,
  startVerify,
} from "./companyBackups.js";
import { scheduledAudit } from "./auditCheck.js";
import { active } from "./queue.js";
import {
  mountProjects,
  projectResolver,
  scheduledProjects,
} from "./projectBackups.js";
import { home, observe } from "./home.js";
export function withOps(deps) {
  const out = { ...deps, workflowResolvers: { ...deps.workflowResolvers } };
  out.workflowResolvers.IT_REQUISITION = requisitionResolver(out);
  for (const op of ["OPS_DOWNLOAD", "OPS_RESTORE", "OPS_POLICY"])
    out.workflowResolvers[op] = resolver(out, op);
  for (const op of ["OPS_PROJECT_POLICY", "OPS_PROJECT_DOWNLOAD"])
    out.workflowResolvers[op] = projectResolver(out, op);
  return out;
}
const view = "admin.super.view",
  run = "ops.backup.run",
  download = "ops.backup.download",
  restore = "ops.restore.request";
export const opsRoutes = [
  ["get", "/admin/super/home", view, "home"],
  ["get", "/iam/requisitions", "iam.requisition.view", "board"],
  ["post", "/iam/requisitions", "iam.requisition.raise", "raise"],
  ["post", "/iam/requisitions/:id/fulfil", "iam.requisition.fulfil", "fulfil"],
  ["get", "/ops/backups", view, "list"],
  ["post", "/ops/backups/run", run, "run"],
  ["post", "/ops/backups/location", run, "location"],
  ["post", "/ops/backups/schedule", run, "schedule"],
  ["post", "/ops/backups/:id/verify", run, "verify"],
  ["post", "/ops/backups/:id/download-request", download, "downloadRequest"],
  ["post", "/ops/backups/:id/download", download, "download"],
  ["get", "/ops/restores", view, "restores"],
  ["post", "/ops/restores", restore, "restore"],
  ["post", "/ops/restores/:id/test", restore, "test"],
];
export const ops = {
  code: "ops",
  routePrefix: "/ops",
  tables: [
    "ops_backups",
    "ops_backup_checks",
    "ops_backup_schedules",
    "ops_restore_requests",
    "ops_project_backups",
    "ops_project_backup_schedules",
    "iam_transfer_events",
  ],
  mount(api, deps) {
    api.use((req, res, next) => {
      if (
        !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        /^\/iam\/(users?|roles?|assignments?|limits?|authority-limits?|access|accounts?|permissions?|grants?)(\/|$)/i.test(
          req.path,
        )
      )
        return res.status(req.actor ? 403 : 401).json({
          error: { code: "FORBIDDEN", message: "Raise an IT requisition" },
        });
      observe(deps, req, res, next);
    });
    mountProjects(api, deps);
    for (const [method, path, permission, op] of opsRoutes)
      api[method](path, async (req, res) => {
        const a = req.actor,
          b = req.body,
          id = req.params.id,
          key = req.get("Idempotency-Key");
        check(a, 401, "Sign in required");
        check(
          can(a, permission) &&
            (path.startsWith("/iam/") ||
              companyAccess(store(deps, a), a, permission)),
          403,
          "Access denied",
        );
        check(
          isEnabled(deps.db, "ff.ops.super", deps.config.mode, a.companyId),
          404,
          "Feature disabled",
        );
        res.set("Cache-Control", "no-store");
        if (method === "get")
          return res.json({
            data:
              op === "home"
                ? home(deps, a, req.query)
                : op === "board"
                  ? board(deps, a, req.query.projectId)
                  : op === "restores"
                    ? list(deps, a).requests
                    : list(deps, a),
          });
        check(
          b &&
            req.is("application/json") &&
            req.get("sec-fetch-site") !== "cross-site",
          403,
          "Invalid request",
        );
        check(valid(key), 422, "Idempotency-Key required");
        if (op === "run")
          return res.json({
            data: startBackup(
              deps,
              a,
              b.reason,
              key,
              b.monthly === true ? "monthly" : "manual",
            ),
          });
        if (op === "download") {
          const result = await collect(deps, a, b.requestId, id);
          if (!result.file)
            return res
              .status(409)
              .json({ error: { message: "Verification failed" } });
          return res.download(result.file, id + ".cls");
        }
        const actions = {
          raise: () => raise(deps, a, b, key),
          fulfil: () => fulfil(deps, a, id, b),
          location: () => setLocation(deps, a, b),
          schedule: () => policy(deps, a, b, key),
          verify: () => startVerify(deps, a, id),
          downloadRequest: () => request(deps, a, id, b, key, "OPS_DOWNLOAD"),
          restore: () => request(deps, a, b.backupId, b, key, "OPS_RESTORE"),
          test: () => startRestoreTest(deps, a, id),
        };
        const result = replay(deps, req, () => ({
          status: 200,
          body: { data: actions[op]() },
        }));
        res.status(result.status).json(result.body);
      });
  },
};
export function scheduledOps(input) {
  const deps = withOps(input);
  for (const { id } of deps.db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    const a = { companyId: id, userId: "scheduler" };
    const token = "scheduled:" + id;
    // The next minute's run waits for the end of this one.
    if (!active.has(token)) {
      active.add(token);
      const done = () => active.delete(token);
      let run;
      try {
        run = scheduledProjects(deps, a, (keep, folder) =>
          scheduledCompany(deps, a, keep || undefined, folder),
        );
      } finally {
        if (!run?.then) done();
      }
      run
        ?.catch((error) => console.error("Scheduled backup", error.message))
        .finally(done);
    }
    scheduledAudit(deps, a);
    processDepartures(deps, a);
  }
}
