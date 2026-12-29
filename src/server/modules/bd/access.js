import { can } from "../../platform/authz/index.js";
import {
  companyPaper,
  filedUnder,
} from "../../platform/workflow/companyPapers.js";
import { tenderFlag, tenderManage, tenderView } from "../../../shared/bd.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
// Tenders belong to the company, so a right in any project opens them.
const enabled = (deps, a, flag) =>
  isEnabled(deps.db, flag, deps.config.mode, a.companyId);
export function bdScope(deps, a, right, flag) {
  check(a?.userId, 401, "Sign in required");
  check(enabled(deps, a, flag), 404, "Page unavailable");
  check(can(a, right), 403, "Tender access denied");
  return store(deps, a);
}
// The Directors and the Tender Manager see every tender, everybody else the
// tenders they own, made or are on. Every list adds this to its WHERE, with the
// tender as `t`. `all` is a right that opens every record of one kind.
export function tenderFilter(a, all = tenderManage) {
  if (can(a, all) || can(a, tenderManage)) return { sql: "1=1", args: [] };
  return {
    sql: `(t.owner_id=? OR t.created_by=? OR EXISTS(SELECT 1 FROM tdr_team m WHERE m.tender_id=t.id AND m.user_id=? AND m.deleted_at IS NULL))`,
    args: [a.userId, a.userId, a.userId],
  };
}
export function seesTender(s, a, id, all = undefined) {
  const { sql, args } = tenderFilter(a, all);
  return !!s.one(
    `SELECT 1 FROM tdr_tenders t WHERE t.company_id=? AND t.id=? AND t.deleted_at IS NULL AND ${sql}`,
    s.c,
    id,
    ...args,
  );
}
// Opens one tender, or answers as if it were not there.
export function openTender(deps, a, id, right = tenderView, flag = tenderFlag) {
  const s = bdScope(deps, a, right, flag);
  check(seesTender(s, a, id), 404, "Tender not found");
  return { s, tender: s.find("tdr_tenders", id) };
}
// The approval of a paper of this module. `tender` names the tender of a row.
export const bdPaper = (deps, { flag, right, all, tender, ...paper }) =>
  companyPaper(deps, {
    canView: (a, row) =>
      enabled(deps, a, flag) &&
      can(a, right) &&
      (!tender || seesTender(store(deps, a), a, tender(row), all)),
    ...paper,
  });
// The number of a new paper, and the project it is filed under. Call it inside
// the save. `create` is the right of the person who makes papers of this kind.
export function numbered(deps, a, series, key, create) {
  const project = filedUnder(store(deps, a));
  ensureSeries(deps.db, {
    companyId: a.companyId,
    series,
    createPermission: create,
    userId: a.userId,
  });
  return {
    filed_under: project,
    reference: issueNumber(deps.db, {
      companyId: a.companyId,
      projectId: project,
      actor: a,
      series,
      requestKey: key,
      at: new Date(instant(deps)),
    }),
  };
}
