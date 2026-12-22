import {meterRule} from "./energy.js";
import { overLimit as exceeds, tolerance } from "./weights.js";
import { rmcView, recordLink } from "../../../shared/rmc.js";
import { can } from "../../platform/authz/index.js";
import { store, today } from "../updates/store.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";

import { homeEnabled, scope } from "./scope.js";
export { scope, homeEnabled };
export const sources = {
  waiting: "rmc_pours",
  concrete: "rmc_batches",
  mixers: "rmc_tickets",
};
export function source(s, id) {
  if (!valid(id)) return;
  for (const [key, table] of Object.entries(sources)) {
    const row = s.find(table, id);
    if (row) return { key, row };
  }
}
function fileRule(d, a, id) {
  const row = source(store(d, a), id);
  if (!row || !homeEnabled(d, a.companyId)) return null;
  const projectId = row.row.project_id;
  const canView = can(a, rmcView, { projectId });
  return {
    projectId,
    name: row.row.source_code,
    link: recordLink(row.key, projectId, id),
    canView,
    canAttach: canView && can(a, "core.file.attach", { projectId }),
    canRemove: false,
    attachmentKinds: ["PROOF"],
  };
}
import { resolvers, ticketFile } from "./operations.js";
export function withRmc(deps) {
  return {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      rmc_meter:(a,id)=>meterRule(deps,a,id),
      rmc_ticket: (a, id) => ticketFile(deps, a, id),
      rmc_record: (a, id) => fileRule(deps, a, id),
    },
    workflowResolvers: {
      ...deps.workflowResolvers,
      ...resolvers(deps),
      RMC_POUR: {
        chain: "STANDARD_PROJECT_NO_MONEY",
        canView(a, id, projectId) {
          return (
            homeEnabled(deps, a.companyId) &&
            can(a, "rmc.requisition.view", { projectId }) &&
            store(deps, a).find("rmc_pours", id)?.project_id === projectId
          );
        },
      },
    },
  };
}
function pourProgress(r) {
  if (r.approval === "SUBMITTED")
    return {
      step: "Requested",
      state: "waiting for " + (r.reviewer || "approval").toLowerCase(),
    };
  if (r.approval !== "APPROVED")
    return { step: r.approval, state: r.approval.toLowerCase() };
  if (!r.delivered) return { step: "Approved", state: "batch plan ready" };
  return {
    step: "At site",
    state: r.delivered === r.trucks ? "delivered" : "pouring",
  };
}
function ticketProgress(r) {
  if (r.state === "CANCELLED")
    return { step: "Dispatched", state: "cancelled" };
  if (r.state === "RECEIVED" || r.state === "REJECTED")
    return { step: "Received", state: r.state.toLowerCase() };
  if (r.returned_at) return { step: "Returned", state: "returned" };
  if (r.at_site_minutes === null)
    return { step: "Dispatched", state: "on the way" };
  return {
    step: "At site",
    state: r.site_file_id ? "site photo received" : "waiting for site",
  };
}
export function readRegister(deps, actor, { projectId, day: selected }) {
  const s = scope(deps, actor, projectId);
  const snapshot =
    deps.config.demo &&
    s.one(
      "SELECT MAX(day) AS day FROM rmc_batches WHERE COALESCE(approval,'APPROVED')='APPROVED' AND company_id=? AND project_id=? AND deleted_at IS NULL",
      actor.companyId,
      projectId,
    )?.day;
  const day = selected ?? (snapshot || today(deps));
  check(date(day), 422, "Check the day");
  const rows = (table, columns = "", join = "", where = "", ...args) =>
    s.all(
      `SELECT r.*,u.name as owner,u.designation ${columns}
 FROM ${table} r JOIN iam_users u ON u.company_id=r.company_id AND u.id=r.owner_id ${join}
 WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL ${where} ORDER BY r.day,r.source_code`,
      actor.companyId,
      projectId,
      ...args,
    );
  const pours = rows(
    "rmc_pours",
    `,w.doc_type,w.status as approval,
       (SELECT t.role FROM wf_tasks t WHERE t.company_id=w.company_id
          AND t.instance_id=w.id AND t.cycle=w.cycle AND t.action IS NULL
          AND t.deleted_at IS NULL ORDER BY t.seq LIMIT 1) AS reviewer`,
    `JOIN wf_instances w ON w.company_id=r.company_id AND w.project_id=r.project_id AND w.doc_type IN ('RMC_POUR','RMC_REQUISITION') AND w.doc_id=r.id AND w.deleted_at IS NULL`,
  ).map((r) => ({ ...r, ...pourProgress(r) }));
  const limit = tolerance(s, projectId);
  const mixes = new Map(
    s
      .all(
        "SELECT * FROM rmc_mix_designs WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        s.c,
        projectId,
      )
      .map((m) => [m.id, m]),
  );
  const batches = rows(
    "rmc_batches",
    "",
    "",
    "AND COALESCE(r.approval,'APPROVED')='APPROVED' AND r.day=?",
    day,
  ).map((r) => {
    delete r.cost_paise;
    delete r.approval;
    const overLimit = exceeds(r, mixes.get(r.mix_id), limit);
    r.limit_milli = Math.round(limit * 1000);
    return {
      ...r,
      overLimit,
      step: "Batched",
      state: overLimit ? "over limit" : "within limit",
    };
  });
  const tickets = rows("rmc_tickets", "", "", "AND r.day=?", day).map((r) => ({
    ...r,
    ...ticketProgress(r),
  }));
  return {
    projectId,
    day,
    pours,
    batches,
    tickets,
    totals: {
      concreteMilli: batches.reduce((v, r) => v + r.quantity_milli, 0),
      requestsWaiting: pours.filter((r) => r.approval === "SUBMITTED").length,
      mixersOut: new Set(
        tickets
          .filter((r) => !r.returned_at && r.state !== "cancelled")
          .map((r) => r.mixer),
      ).size,
      batchesOverLimit: batches.filter((r) => r.overLimit).length,
    },
  };
}
