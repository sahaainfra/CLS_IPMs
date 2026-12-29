import { mountWords } from "./core/words.js";
import {plan} from "./plan/index.js";
import {bud} from "./bud/index.js";
import {fin} from "./fin/index.js";
import {proc} from "./proc/index.js";
import {mountEnergy} from "./rmc/powerRoutes.js";
import {est} from "./est/index.js";
import { inv } from "./inv/index.js";
import { ctr } from "./ctr/index.js";
import { engg } from "./engg/index.js";
import { site } from "./site/index.js";
import { rmc } from "./rmc/index.js";
import { bd } from "./bd/index.js";
import { bill } from "./bill/index.js";
import { shut } from "./shut/index.js";
import { bim } from "./bim/index.js";
import { qa } from "./qa/index.js";
import { plant } from "./plant/index.js";
import {mdm} from "./mdm/index.js";
import {ops} from "./ops/index.js";
import {mountUpdates} from "./updates/index.js";
import {mountEvents} from "../platform/events/routes.js";
import { pay } from "./pay/index.js";
import { hr } from "./hr/index.js";
import { mountReports } from "./core/reports.js";
import { mountSignatures } from "./core/signatures.js";
import { mountFormats } from "./core/documentFormats.js";
import { mountAdmin } from "./core/routes.js";
import { mountTheme } from "./core/theme.js";
import { mountCalendar } from "./core/calendarRoutes.js";
import { mountCoreHome } from "./core/home.js";
import { mountSetup } from "./core/setup.js";
import {proj} from "./proj/index.js";
import { msg } from "./msg/index.js";
import { ui } from "./ui/index.js";
import { mountNumbering } from "./core/numbering/index.js";
import { mountFiles } from "./core/files/index.js";
import { mountRevisions } from "./core/revisions.js";
import { eng } from "./eng/index.js";
import { migrationCount } from "../platform/db/index.js";
import { mount } from "./iam/index.js";
export const registry = [
  rmc,
  est,
  {code:"hse",routePrefix:"/hse",tables:["hse_esg_readings","hse_observations"],mount(api,deps){mountEnergy(api,deps,true)}},
  inv,
  ctr,
  engg,
  site,
  bim,
  qa,
  bd,
  bill,
  shut,
  plant,
  mdm,
  ops,
  proj,
  bud, plan, fin, proc,
  pay,
  hr,
  msg,
  eng,
  ui,
  {
    code: "core",
    routePrefix: "/health",
    tables: [
    "mis_periods", "mis_close_items", "mis_submissions", "mis_escalations", "mis_snapshots", "mis_adjustments", "mis_defaults",
      "core_migrations",
      "core_word_changes", "core_word_editors", "core_word_reviews", "core_word_options",
      "ntf_approval_alerts","core_posting_queue","core_idempotency_keys",
      "core_companies",
      "core_company_profile",
      "core_report_signoffs",
      "core_print_settings",
      "core_signoff_versions",
      "core_signoff_chains",
      "core_setup_requests",
      "core_feature_flags",
      "core_audit",
      "core_demo_records",
      "core_revisions",
      "core_revision_lines",
      "core_revision_reasons",
      "core_financial_years",
      "core_parameters",
      "core_setup_records",
      "core_project_series",
      "core_holidays",
      "core_states","core_state_holidays","core_company_holidays","core_work_weeks","core_holiday_sources","core_pincodes",
      "core_gst_items",
      "core_number_series",
      "core_number_counters",
      "core_number_issues",
      "core_files",
      "core_file_meta",
      "core_capture_records",
      "core_file_uploads",
      "core_record_files",
      "core_photo_purposes",
      "core_audit_chain",
    ],
    mount(api, deps) {
      const { db } = deps;
      mountRevisions(api, deps);
      mountEvents(api,deps);
      mountUpdates(api,deps);
      mountNumbering(api, deps);
      mountSetup(api, deps);
      mountCoreHome(api, deps);
      mountAdmin(api,deps);
      mountTheme(api, deps);
      mountWords(api, deps);
      mountCalendar(api, deps);
      mountReports(api, deps);
      mountFormats(api, deps);
      mountSignatures(api, deps);
      mountFiles(api, deps);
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
      "iam_profiles",
      "iam_project_directory",
      "iam_designations",
      "iam_project_accounts",
      "iam_account_roles",
      "iam_access_requests",
      "iam_assignments",
      "iam_roles",
      "iam_devices",
      "iam_sessions",
      "iam_challenges",
      "iam_limits",
      "iam_policy",
      "iam_factor_policy",
      "iam_password_history",
      "iam_backup_codes",
    ],
    mount,
  },
];
