import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset, today } from "../updates/store.js";
import { shareMethods, shareOption } from "../../../shared/finCentres.js";
import { optionValue } from "../fin/options.js";
// The runs that share the cost of the head office with the projects.
/** The month of a run: one that has ended, once, by the rule in force. */
export function runMonth(g, rule, asked) {
  const now = today(g.deps).slice(0, 7),
    month = asked ?? offset(now + "-01", -1).slice(0, 7);
  check(
    typeof month === "string" && date(month + "-01") && month < now,
    422,
    "Choose a month that has ended",
  );
  const docs = g.s.all(
    "SELECT id,kind,state,payload FROM bud_documents WHERE company_id=? AND kind IN ('ALLOCATION','RUN') AND deleted_at IS NULL ORDER BY updated_at DESC,rowid DESC",
    g.s.c,
  );
  check(
    docs.find((d) => d.kind === "ALLOCATION" && d.state === "APPROVED")?.id ===
      rule.id,
    409,
    "A newer sharing rule is in force",
  );
  check(
    !docs.some(
      (d) =>
        d.kind === "RUN" &&
        !["REJECTED", "WITHDRAWN"].includes(d.state) &&
        JSON.parse(d.payload).month === month,
    ),
    409,
    "The head office cost of this month is shared already",
  );
  return month;
}
/** The rule that shares the head office cost, and each run of it. */
export const isSharing = (d) => ["ALLOCATION", "RUN"].includes(d.kind);
export const knownMethod = (method) => Object.hasOwn(shareMethods, method);
/** Whether the books of a project take its share, by the option of Accounts. */
export const sharesPosted = (s, projectId) =>
  optionValue(s, shareOption, { projectId }).on;
