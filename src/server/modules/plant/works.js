// The work (WBS) that a machine worked for: the shift names it, and the bill of a
// hire names it for the shifts that name none. The books need it (ERP-177).
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { partEnabled } from "./entries.js";
import { plantEnabled } from "./service.js";
import { fleetPage } from "../../../shared/fleet.js";
import { issuedFuel } from "../inv/machines.js";
import { shareOut } from "../../../shared/shareOut.js";
export const hireCode = "PLT-HIRE",
  hireRight = "plant.hire_bill.create";
export const worksOf = (s, projectId) =>
  s
    .all(
      "SELECT code AS id,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      projectId,
    )
    .map((w) => ({ ...w, name: w.id + " · " + w.name }));
/** The work that a form names, or null where it names none. */
export function workOf(s, projectId, code) {
  if (code == null || code === "") return null;
  if (
    !valid(code) ||
    !s.one(
      "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
      code,
    )
  )
    throw Object.assign(Error("Choose a work (WBS) of this project"), {
      status: 422,
      fieldErrors: { wbsCode: "Choose a work (WBS) of this project" },
    });
  return code;
}
export const rentOf = (s, id) =>
  JSON.parse(s.find("plant_rent_drafts", id)?.calculation ?? "null");
/** Whether the bill needs a work of its own: a shift that counts names none. */
export const needsWork = (s, bill) =>
  !bill.wbs_code &&
  (rentOf(s, bill.id)?.certified ?? [{ units: 1 }]).some(
    (r) => r.units && !r.wbs,
  );
/** The cost of a hire bill by the works where the machine worked, and the diesel
 * of our store that the owner bears, taken back where it was given. */
export function hireParts(s, bill) {
  const q = rentOf(s, bill.id),
    diesel = q?.dieselPaise ?? 0,
    weights = new Map();
  for (const r of q?.certified ?? [])
    if (r.units) {
      const wbs = r.wbs ?? bill.wbs_code ?? null;
      weights.set(wbs, (weights.get(wbs) ?? 0) + r.units * r.ratePaise);
    }
  if (!weights.size) weights.set(bill.wbs_code ?? null, 1);
  const costs = shareOut(bill.amount_paise + diesel, [...weights.values()]),
    // The bill fixed the diesel that is taken back. A slip that came or went since
    // changes only where it is taken from, never how much.
    slips = diesel
      ? issuedFuel(s, bill.machine_id, bill.day, bill.through_on).filter(
          (f) => f.paise > 0,
        )
      : [],
    fuel = slips.length
      ? slips
      : [{ wbs: bill.wbs_code ?? [...weights.keys()][0], costCode: hireCode, paise: 1 }],
    back = shareOut(
      diesel,
      fuel.map((f) => f.paise),
    );
  return [
    ...[...weights.keys()].map((wbs, i) => ({
      figure: "value",
      amountPaise: costs[i],
      wbs,
      costCode: hireCode,
    })),
    ...(diesel
      ? fuel.map((f, i) => ({
          figure: "diesel",
          amountPaise: back[i],
          wbs: f.wbs,
          costCode: f.costCode,
        }))
      : []),
  ];
}
/** The maker of hire bills names the work of a bill that was approved without
 * one. Its amount stays, and Accounts posts it again. */
export function nameWork(deps, a, id, b = {}) {
  check(a?.userId, 401, "Sign in required");
  check(
    plantEnabled(deps, a) && partEnabled(deps, a, fleetPage("hire-bill")),
    404,
    "Page unavailable",
  );
  const s = store(deps, a),
    bill = s.find("plant_actions", String(id));
  check(
    bill?.kind === "hire-bill" &&
      can(a, hireRight, { projectId: bill.project_id }),
    403,
    "Entry access denied",
  );
  check(b.version === bill.version, 409, "Entry changed or locked");
  const wbs = workOf(s, bill.project_id, b.wbsCode);
  check(wbs, 422, "Choose a work (WBS) of this project");
  check(needsWork(s, bill), 409, "The bill names its work already");
  check(
    !s.one(
      "SELECT 1 FROM fin_journals WHERE company_id=? AND source_type='PLANT_ACTION' AND source_id=? LIMIT 1",
      s.c,
      bill.id,
    ),
    409,
    "The bill is in the books already",
  );
  s.save("plant_actions", { wbs_code: wbs }, bill);
  return { id: bill.id, number: bill.number, wbsCode: wbs };
}
