import { migrationCount } from "../platform/db/index.js";
import { mount } from "./iam/index.js";
export const registry = [
  {
    code: "core",
    routePrefix: "/health",
    tables: [
      "core_migrations",
      "core_companies",
      "core_feature_flags",
      "core_audit",
      "core_demo_records",
    ],
    mount(api, { db }) {
      api.get(this.routePrefix, (req, res) => {
        try {
          res.json({
            data: { status: "ok", db: "ok", migrations: migrationCount(db) },
          });
        } catch {
          throw Object.assign(Error("Database unavailable"), { status: 503 });
        }
      });
    },
  },
  {
    code: "iam",
    routePrefix: "/iam",
    tables: [
      "iam_users",
      "iam_assignments",
      "iam_roles",
      "iam_devices",
      "iam_sessions",
      "iam_challenges",
      "iam_limits",
      "iam_policy",
      "iam_backup_codes",
    ],
    mount,
  },
];
