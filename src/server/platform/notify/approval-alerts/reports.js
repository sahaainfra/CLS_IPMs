import { createHash } from "node:crypto";
import {
  acts,
  alertsAdmin,
  logReport,
  postStates,
  unroutedReport,
} from "../../../../shared/approvalAlerts.js";
import { ownReport } from "../../../modules/core/ownedReports.js";
import { reportPaper } from "../../../modules/core/reportPaper.js";
import { check } from "../../../modules/eng/validators.js";
import { offset, today } from "../../../modules/updates/store.js";
import { alertScope } from "./detail.js";
import { readPosts, unrouted } from "./settings.js";
// The two reports of the alerts, in the print format of every report.
const time = (at) =>
  at
    ? new Date(at).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";
const text = (key, label, width = 18) => ({ key, label, width });
const most = 500;
const sheets = {
  [logReport](deps, a, q) {
    const to = q.to || today(deps),
      from = q.from || offset(to, -6),
      d = readPosts(deps, a, { from, to, status: q.status, size: most });
    check(d.sums.total <= most, 422, "Choose a shorter period");
    return {
      title: "Approval alerts log",
      from,
      to,
      asOf: to,
      filters: { from, to, status: q.status || undefined },
      columns: [
        text("paper", "Paper", 24),
        text("number", "Number"),
        text("act", "Decision", 12),
        text("group", "Group", 24),
        text("posted", "Posted at"),
        text("state", "Status", 14),
        { key: "muted", label: "Muted by", width: 10, type: "number" },
        text("failure", "Why it failed", 24),
      ],
      rows: d.rows.map((r) => ({
        paper: r.title + (r.cycle > 1 ? " · Cycle " + r.cycle : ""),
        number: r.docNo ?? "No access",
        act: acts[r.act],
        group: r.group.title ?? [r.group.projectName, "Project"].filter(Boolean).join(" · "),
        posted: time(r.postedAt),
        state: postStates[r.state],
        muted: r.muted,
        failure: r.failure ?? "",
      })),
      totals: { paper: "Total", muted: d.sums.muted },
    };
  },
  [unroutedReport](deps, a) {
    const { s, events } = alertScope(deps, a, alertsAdmin),
      routes = s.all("SELECT doc_type FROM ntf_approval_routes WHERE company_id=? AND deleted_at IS NULL", s.c),
      rows = unrouted(deps, s, [...events.values()], routes);
    return {
      title: "Papers that no group is told of",
      asOf: today(deps),
      filters: {},
      columns: [
        text("paper", "Paper", 30),
        text("code", "Code", 24),
        text("module", "Module", 12),
        { key: "approved", label: "Approved so far", width: 14, type: "number" },
        text("last", "Last approval"),
      ],
      rows: rows.map((r) => ({
        paper: r.title ?? r.docType,
        code: r.docType,
        module: r.module,
        approved: r.approved,
        last: time(r.lastApproved),
      })),
      totals: { paper: "Total", approved: rows.reduce((n, r) => n + r.approved, 0) },
    };
  },
};
export function alertSheet(deps, a, key, q = {}) {
  check(Object.hasOwn(sheets, key), 404, "Report not found");
  const result = { key, logKey: key, projectId: "all", ...sheets[key](deps, a, q) };
  return {
    ...result,
    filters: Object.fromEntries(Object.entries(result.filters).filter(([, v]) => v !== undefined)),
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function alertFile(deps, a, key, q) {
  const data = alertSheet(deps, a, key, q);
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, a, data, q);
}
ownReport("ntf", alertSheet);
