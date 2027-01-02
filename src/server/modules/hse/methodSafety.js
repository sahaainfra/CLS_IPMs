// The safety aspects of a method statement (Quality): the hazards and permits of the HIRA
// that it names, with the PPE, what is done in an emergency and who is responsible. The
// Safety Engineer checks them before the Quality Manager. Where a clause of the contract
// asks for them, no method statement goes to the client without them.
import { permitCodes, riskFlag } from "../../../shared/hse.js";
import { methodSafetyRule, safetyParts } from "../../../shared/hseRisk.js";
import { isEnabled } from "../core/flags.js";
import { listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { option } from "./options.js";
export const safetyOn = (g) => isEnabled(g.deps.db, riskFlag, g.deps.config.mode, g.s.c);
// The clause of this project that asks for it, or null.
export const safetyClause = (g) =>
  safetyOn(g) && option(g, "nit_clauses")
    ? (g.s.one(
        "SELECT source,clause_no FROM hse_contract_clauses WHERE company_id=? AND project_id=? AND rule=? AND deleted_at IS NULL ORDER BY source,clause_no LIMIT 1",
        g.s.c,
        g.projectId,
        methodSafetyRule,
      ) ?? null)
    : null;
const approvedHira = (g) =>
  g.s.all(
    "SELECT id,reference,title,hazards_json,permit_types_json FROM hse_hira WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY reference LIMIT 200",
    g.s.c,
    g.projectId,
  );
// What the form offers: every approved HIRA, the PPE of its permits, and the emergency of
// the safety plan in force.
export function safetyForm(g) {
  if (!safetyOn(g)) return null;
  const ppe = new Map(
      g.s
        .all("SELECT code,ppe_json FROM hse_permit_types WHERE company_id=? AND deleted_at IS NULL", g.s.c)
        .map((x) => [x.code, JSON.parse(x.ppe_json)]),
    ),
    plan = g.s.one(
      "SELECT emergency_json FROM hse_plans WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY approved_at DESC LIMIT 1",
      g.s.c,
      g.projectId,
    ),
    e = plan ? JSON.parse(plan.emergency_json) : {};
  return {
    hira: approvedHira(g).map((h) => {
      const permits = JSON.parse(h.permit_types_json);
      return { id: h.id, reference: h.reference, title: h.title, permits, ppe: [...new Set(permits.flatMap((c) => ppe.get(c) ?? []))] };
    }),
    emergency: [
      ...(e.contacts ?? []).map((c) => [c.name, c.phone].filter(Boolean).join(" ")),
      e.hospital?.name,
      ...(e.assembly ?? []).map((a) => a.place),
    ]
      .filter(Boolean)
      .join(", "),
  };
}
// What is saved with the statement. The hazards are those of today: a later revision of
// the HIRA does not change a statement that people signed.
export function safetyOf(g, s) {
  if (!s || !safetyOn(g)) return null;
  const ids = new Set(listOf(s.hiraIds, "Choose the HIRA", 20)),
    rows = approvedHira(g).filter((h) => ids.has(h.id));
  check(ids.size && rows.length === ids.size, 422, "Choose an approved HIRA");
  return JSON.stringify({
    hira: rows.map((h) => ({ id: h.id, reference: h.reference, title: h.title })),
    hazards: rows.flatMap((h) => JSON.parse(h.hazards_json).map(({ hazard, controls }) => ({ hazard, controls }))),
    permits: Object.keys(permitCodes).filter((code) => rows.some((h) => JSON.parse(h.permit_types_json).includes(code))),
    ...Object.fromEntries(Object.keys(safetyParts).map((k) => [k, textOf(s[k], "The text is too long", { most: 2000 })])),
  });
}
// Before it is sent: complete, and there where the contract asks for it.
export function checkSafety(g, row) {
  if (!row.safety_json) {
    const clause = safetyClause(g);
    return check(!clause, 422, `Fill in the safety aspects first. The contract asks for them: ${clause?.source} ${clause?.clause_no}`);
  }
  const s = JSON.parse(row.safety_json),
    empty = Object.keys(safetyParts).find((k) => !s[k]);
  check(!empty, 422, "Fill in the safety aspects first: " + safetyParts[empty]);
}
