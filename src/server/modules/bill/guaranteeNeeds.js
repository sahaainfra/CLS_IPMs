// What the guarantees and their letters ask of a person: on the Home page and in My work
// (home.js). It stands apart from the register, so that Home does not load the whole module.
import { billSubmit } from "../../../shared/bill.js";
import { alertDays, guaranteeKinds, guaranteeManage, guaranteesPath, requestKinds, requestOpen } from "../../../shared/billGuarantees.js";
import { offset } from "../updates/store.js";
import { guaranteeFacts } from "./guaranteeWords.js";
import { contractRules } from "./options.js";
// 60, 30 and 7 days before the end the same row comes again as a new one.
export function guaranteeNeeds(g, has) {
  const row = g.s.one("SELECT approval FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL", g.s.c, g.projectId);
  if (row?.approval !== "APPROVED") return [];
  const scope = { ...g, projects: g.projects ?? g.s.all("SELECT * FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId) },
    manage = has(guaranteeManage),
    send = has(billSubmit);
  if (!manage && !send) return [];
  const out = [],
    add = (id, no, title, detail, due, since, q = "") =>
      out.push({
        id: "bill-guarantee-" + id,
        project: g.projectId,
        module: "bill",
        kind: due ? "expiry" : "task",
        title: no + " · " + title,
        detail,
        due,
        since,
        updatedAt: since,
        link: guaranteesPath + "?" + new URLSearchParams({ project: g.projectId, ...(q && { q }) }),
      }),
    open = g.s.all(
      `SELECT id,reference,kind,guarantee_id,state,updated_at FROM bill_security_requests WHERE company_id=? AND project_id=? AND state IN ('DRAFT','APPROVED') AND deleted_at IS NULL ORDER BY reference LIMIT 50`,
      g.s.c,
      g.projectId,
    );
  for (const x of open) {
    if (x.state === "DRAFT" && manage) add("draft-" + x.id, x.reference, "Letter to finish", requestKinds[x.kind], null, x.updated_at, "requests");
    if (x.state === "APPROVED" && send) add("send-" + x.id, x.reference, "Approved letter to send", requestKinds[x.kind], null, x.updated_at, "requests");
  }
  if (!manage || !contractRules(scope).opt("guarantee_alerts")) return out;
  const asked = new Set(
    g.s
      .all(
        "SELECT guarantee_id id FROM bill_security_requests WHERE company_id=? AND project_id=? AND kind='RENEW' AND state IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        JSON.stringify(requestOpen),
      )
      .map((x) => x.id),
  );
  for (const x of guaranteeFacts(scope).facts) {
    const mark = x.daysLeft === null || x.word === "CAN_RETURN" ? null : x.daysLeft < 0 ? 0 : (alertDays.findLast((n) => x.daysLeft <= n) ?? null);
    if (mark !== null)
      add(x.id + "-" + mark, x.row.number, x.daysLeft < 0 ? "Guarantee has ended" : "Guarantee ends", guaranteeKinds[x.row.kind], x.row.valid_to, offset(x.row.valid_to, -mark));
    else if (x.word === "EXTENSION_NEEDED" && !asked.has(x.id)) add(x.id + "-short", x.row.number, "Guarantee to extend", guaranteeKinds[x.row.kind], null, x.row.updated_at);
  }
  return out;
}
