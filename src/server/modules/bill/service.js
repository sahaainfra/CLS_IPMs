// What every part of Client billing shares: the scope of a call, the numbers,
// the contract, the attached paper of the client, and the rule that a decision
// is made online.
import { can } from "../../platform/authz/index.js";
import { homeView, measureView, offlineRefused } from "../../../shared/bill.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { instant, store, today } from "../updates/store.js";
export { dayOf, listOf, textOf };
const denied = "Client billing access denied";
export const flagOn = (deps, actor, flag) =>
  isEnabled(deps.db, flag, deps.config.mode, actor.companyId);
const projectsIn = (s) =>
  s.all(
    "SELECT * FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  );
// One project, one right and one flag for every call of the module. The shape is
// the one of Projects too (g.s, g.projectId, g.projects), so its readers work.
export function billScope(deps, actor, projectId, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  check(flagOn(deps, actor, flag), 404, "Page unavailable");
  check(valid(projectId) && projectId !== "all", 422, "Choose one project");
  check(can(actor, right, { projectId }), 403, denied);
  const s = store(deps, actor),
    project = s.one(
      "SELECT * FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
    );
  check(project, 403, denied);
  return { deps, actor, s, projectId, projects: [project], day: today(deps) };
}
// The projects of a list: the one that is asked for, or all that are allowed.
export function billProjects(deps, actor, asked, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  check(flagOn(deps, actor, flag), 404, "Page unavailable");
  const allowed = projectsIn(store(deps, actor)).filter((p) =>
      can(actor, right, { projectId: p.code }),
    ),
    chosen =
      !asked || asked === "all"
        ? allowed
        : allowed.filter((p) => p.code === asked);
  check(chosen.length, 403, denied);
  return chosen;
}
export const may = (g, right) =>
  can(g.actor, right, { projectId: g.projectId });
// A value of the company reaches every project, so its owner needs the right in
// all of them.
export const everywhere = (deps, actor, right) =>
  projectsIn(store(deps, actor)).every((p) =>
    can(actor, right, { projectId: p.code }),
  );
// A record in the scope of its own project. A record of another company answers
// the same as one that is not there.
export function recordScope(deps, actor, table, id, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  const row = store(deps, actor).find(table, String(id ?? ""));
  check(row, 404, "Record not found");
  return { ...billScope(deps, actor, row.project_id, right, flag), row };
}
// The contract of the client: one for each project (Step 11).
export function contractOf(g) {
  const row = g.s.one(
    "SELECT * FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
  check(row?.approval === "APPROVED", 422, "Approve the contract first");
  return row;
}
// A phone that was offline sends what it kept with the time it was kept
// (queuedAt, or offline from the queue of the site pages). A decision that comes this
// way is refused, a record is not.
export const online = (body) => check(!body?.queuedAt && !body?.offline, 409, offlineRefused);
// ---------- numbers ----------
const makes = "bill.record.create";
export const series = {
  BILL_MB: { prefix: "CMB", createPermission: makes },
  BILL_CERT: { prefix: "CERT", createPermission: makes },
  BILL_RCPT: { prefix: "RCPT", createPermission: makes },
  BILL_CLI: { prefix: "CLI", createPermission: makes },
  BILL_WHD: { prefix: "WHD", createPermission: makes },
  BILL_CLD: { prefix: "CLD", createPermission: makes },
  BILL_GRQ: { prefix: "GRQ", createPermission: makes },
  BILL_BCL: { prefix: "BCL", createPermission: makes },
  BILL_BTC: { prefix: "BTC", createPermission: makes },
  // ERP-138: a dispute about a certificate, a reminder to the client
  BILL_DSP: { prefix: "BDP", createPermission: makes },
  BILL_RMD: { prefix: "RMD", createPermission: makes },
  BILL_BSC: { prefix: "BSC", createPermission: makes },
};
export function nextNumber(g, key, requestKey) {
  ensureSeries(g.deps.db, { companyId: g.s.c, series: key, ...series[key] });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    actor: g.actor,
    series: key,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
// The contract's own numbering: RA-18, SPS-15, EI-04. `own` starts the count.
export function contractNumber(g, table, prefix) {
  const last = g.s.one(
    `SELECT max(CAST(substr(reference,instr(reference,?)+?) AS INTEGER)) AS n FROM ${table}
     WHERE company_id=? AND project_id=? AND instr(reference,?)>0`,
    prefix + "-",
    prefix.length + 1,
    g.s.c,
    g.projectId,
    prefix + "-",
  ).n;
  return prefix + "-" + String((last ?? 0) + 1).padStart(2, "0");
}
export const billNumber = (g, prefix) =>
  contractNumber(g, "bill_bills", g.projectId + "/" + prefix);
// ---------- the paper of the client ----------
// The tables whose rows carry one, and the column that names it.
export const paperTables = {
  bill_certifications: "client_doc_file_id",
  bill_receipts: "advice_file_id",
  bill_client_deductions: "document_file_id",
  bill_client_instructions: "document_file_id",
  bill_mb_entries: "check_file_id",
  bill_mb_checks: "file_id",
  bill_papers: "file_id",
  bill_advance_receipts: "advice_file_id",
  bill_type_changes: "file_id",
  // The paper that an index was read from (ERP-136).
  ctr_pv_indices: "name",
  bill_stage_changes: "file_id",
  bill_extra_items: "approval_file_id",
  bill_deviation_statements: "answer_file_id",
  bill_carried_lines: "cleared_file_id",
  bill_disputes: "decided_file_id",
  bill_short_reasons: "file_id",
  proj_guarantees: "file_id",
  bill_security_requests: "answer_file_id",
  bill_guarantee_charges: "file_id",
};
// Who sees the measurement book sees the sheet that the client signed and what the client
// asked for.
const paperRights = { bill_mb_checks: measureView, bill_client_instructions: measureView };
export const paperKind = "CLIENT_PAPER";
export const paperFiles = (deps) =>
  Object.fromEntries(
    Object.entries(paperTables).map(([table, column]) => [
      table,
      (actor, id) => {
        const row = store(deps, actor).find(table, id);
        check(row, 404, "Record not found");
        const scope = { projectId: row.project_id },
          canView = can(actor, paperRights[table] ?? homeView, scope);
        return {
          ...scope,
          canView,
          canAttach:
            canView && (row.created_by === actor.userId || can(actor, makes, scope)),
          canRemove: false,
          attachmentKinds: [paperKind],
          entity: { [column]: row[column] },
        };
      },
    ]),
  );
// The file has to be there, in this project, before the record is saved.
export function clientPaper(g, fileId, message) {
  check(valid(fileId), 422, message);
  const file = g.s.find("core_files", fileId);
  check(file && file.project_id === g.projectId, 422, message);
  return file.id;
}
export const linkPaper = (g, table, id, fileId, caption, key) =>
  files(g.deps).attach(
    g.actor,
    { entityType: table, entityId: id, fileId, kind: paperKind, caption },
    key + "-paper",
  );
export const whole = (v, least = 0, most = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(v) && v >= least && v <= most;
