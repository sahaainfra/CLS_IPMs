// Once a day the whole audit chain is read and checked. The check only
// reports: it never repairs or changes the chain.
import { verifyAudit } from "../../platform/audit/index.js";
import { atomic, store, today } from "../updates/store.js";
import { projects } from "./requisitions.js";
import { holders, settle, tell } from "./projectBackups.js";
import { databaseFile, work } from "./companyBackups.js";
import { active, enqueue } from "./queue.js";
const table = "core_audit_checks",
  view = "admin.super.view",
  id = "ops-audit";
export const lastAuditCheck = (s) =>
  s.one(
    "SELECT checked_on day,ok FROM core_audit_checks WHERE company_id=? AND deleted_at IS NULL ORDER BY checked_on DESC LIMIT 1",
    s.c,
  );
export function checkAudit(deps, a) {
  const s = store(deps, a),
    day = today(deps);
  if (lastAuditCheck(s)?.day === day) return;
  const ok = verifyAudit(deps.db, s.c);
  atomic(deps.db, () => {
    s.save(table, { checked_on: day, ok: Number(ok) });
    if (ok) return settle(s, id + ":");
    const code = projects(s)[0]?.code;
    if (!code) return;
    for (const role of ["SUPERADMIN", "DIR"])
      for (const user of holders(s, role, view))
        tell(
          s,
          user,
          id,
          code,
          "Audit record check failed",
          day,
          day,
          "/admin/super?project=all",
          view,
        );
  });
}
// A long chain takes seconds to read, so it is read in the backup worker.
export function scheduledAudit(deps, a) {
  if (!databaseFile(deps)) return checkAudit(deps, a);
  const token = "audit:" + a.companyId;
  if (active.has(token) || lastAuditCheck(store(deps, a))?.day === today(deps))
    return;
  active.add(token);
  enqueue(() => work(deps, a, { op: "audit" }))
    .catch((error) => console.error("Audit check", error.message))
    .finally(() => active.delete(token));
}
