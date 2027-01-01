import { machineRate } from "../../../../shared/machineRate.js";
import {
  machineEvent,
  machineOption,
  monthDays,
} from "../../../../shared/finCentres.js";
import { defineEvent, emit } from "../../../platform/events/index.js";
import { atomic, store, today } from "../../updates/store.js";
import { valueOf } from "../../inv/posting.js";
import { shareOut } from "../../../../shared/shareOut.js";
import { optionValue } from "../options.js";
import { senderOf } from "../sender.js";
// Own machines are charged to their project once a month: the hours of the
// approved cost sheet of Machinery at the rate of the last month before it. So
// the machine earns by a rate that was known, and its own cost of the month
// shows whether it earns enough. The diesel is no part of the rate: the project
// pays it with its issue from the store.
defineEvent(machineEvent, {
  module: "plant",
  money: true,
  fields: ["projectId", "docType", "docId", "docNo", "amountPaise", "postingDate"],
});
/** The approved cost sheets, one for a machine and a month, with their parts. */
export const costSheets = (s, { machineId = null, from = "", to = "9999" } = {}) =>
  s.all(
    `SELECT a.id,a.number,a.project_id,a.machine_id,substr(a.day,1,7) month,a.hours_milli,a.owning_paise,d.operator_paise,d.repairs_paise,d.diesel_paise,coalesce(d.meter,u.meter,'HOUR') meter,w.updated_by decided_by
     FROM plant_actions a JOIN wf_instances w ON w.company_id=a.company_id AND w.doc_type='PLANT_ACTION' AND w.doc_id=a.id AND w.status='APPROVED' AND w.deleted_at IS NULL
     JOIN plant_machines m ON m.id=a.machine_id AND m.hired=0 LEFT JOIN plant_cost_splits d ON d.id=a.id AND d.deleted_at IS NULL LEFT JOIN plant_machine_units u ON u.id=a.machine_id AND u.deleted_at IS NULL
     WHERE a.company_id=?1 AND a.kind='owning-cost' AND a.deleted_at IS NULL AND (?2 IS NULL OR a.machine_id=?2) AND substr(a.day,1,7) BETWEEN ?3 AND ?4 ORDER BY a.day,a.number`,
    s.c,
    machineId,
    from,
    to,
  );
/** What a machine cost in its sheet, without the diesel. A sheet without its
 * parts has no rate and says so. */
export const sheetCost = (r) =>
  r.operator_paise == null
    ? null
    : r.owning_paise + r.operator_paise + r.repairs_paise;
const rateOf = (r) =>
  sheetCost(r) && r.hours_milli > 0
    ? machineRate(
        {
          meter: r.meter,
          hoursMilli: r.hours_milli,
          owningPaise: r.owning_paise,
          operatorPaise: r.operator_paise,
          repairsPaise: r.repairs_paise,
          dieselPaise: 0,
        },
        { withDiesel: false },
      )
    : 0;
export const chargesOf = (s, { machineId = null, from = "", to = "9999" } = {}) =>
  s.all(
    "SELECT * FROM fin_machine_charges WHERE company_id=?1 AND (?2 IS NULL OR machine_id=?2) AND month BETWEEN ?3 AND ?4 AND deleted_at IS NULL ORDER BY month,number",
    s.c,
    machineId,
    from,
    to,
  );
// The works of the approved shifts of the month take the charge by their hours.
// The part of shifts that name no work stays with the project.
function worksOfMonth(s, r, amount) {
  const rows = s.all(
      `SELECT d.wbs_code wbs,sum(coalesce(d.working_milli,e.closing_milli-e.opening_milli)) weight FROM plant_entries e LEFT JOIN plant_shift_details d ON d.id=e.id AND d.deleted_at IS NULL
       JOIN wf_instances w ON w.company_id=e.company_id AND w.doc_type IN ('PLANT_LOG','PLANT_ENTRY') AND w.doc_id=e.id AND w.status='APPROVED' AND w.deleted_at IS NULL
       WHERE e.company_id=? AND e.project_id=? AND e.machine_id=? AND e.kind='logs' AND substr(e.day,1,7)=? AND e.deleted_at IS NULL GROUP BY 1 HAVING weight>0 ORDER BY d.wbs_code IS NULL,d.wbs_code`,
      s.c,
      r.project_id,
      r.machine_id,
      r.month,
    ),
    list = rows.length ? rows : [{ wbs: null, weight: 1 }],
    paise = shareOut(
      amount,
      list.map((x) => x.weight),
    );
  return list.map((x, i) => ({ wbs: x.wbs, paise: paise[i] }));
}
/** Charges every month that has ended and has its approved sheet, once. The
 * server calls it with the postings. A month without a rate before it waits. */
export function chargeMachines(deps, companyId) {
  const s = store(deps, { companyId, userId: "system" }),
    now = today(deps).slice(0, 7),
    done = new Set(chargesOf(s).map((r) => r.sheet_id)),
    sheets = costSheets(s);
  let made = 0;
  for (const r of sheets) {
    if (
      done.has(r.id) ||
      r.month >= now ||
      !r.hours_milli ||
      !optionValue(s, machineOption, { projectId: r.project_id }).on
    )
      continue;
    const before = sheets.findLast(
        (x) => x.machine_id === r.machine_id && x.month < r.month && rateOf(x) > 0,
      ),
      // The person who approved the sheet approved the hours.
      person = senderOf(s, r.decided_by, r.project_id);
    if (!before || !person) continue;
    const rate = rateOf(before),
      amount = valueOf(r.hours_milli, rate);
    if (!amount) continue;
    try {
      atomic(deps.db, () => {
        const own = store(deps, person),
          id = own.save("fin_machine_charges", {
            project_id: r.project_id,
            number: r.number,
            machine_id: r.machine_id,
            month: r.month,
            sheet_id: r.id,
            rate_sheet_id: before.id,
            meter: r.meter,
            quantity_milli: r.hours_milli,
            rate_paise: rate,
            amount_paise: amount,
            works_json: JSON.stringify(worksOfMonth(s, r, amount)),
          });
        emit(deps, person, machineEvent, {
          projectId: r.project_id,
          docType: "FIN_MACHINE_CHARGE",
          docId: id,
          docNo: r.number,
          amountPaise: amount,
          postingDate: monthDays(r.month)[1],
          costCode: "PLT-OWN",
          taxSplit: {},
        });
      });
      made++;
    } catch (e) {
      // One sheet never holds up the machines after it.
      console.error("Machine not charged", r.number, e.message);
    }
  }
  return made;
}
export function scheduledCharges(deps) {
  // Like the postings: a company that has not opened its books waits.
  for (const { id } of deps.db
    .prepare(
      "SELECT id FROM core_companies c WHERE EXISTS(SELECT 1 FROM fin_posting_rules r WHERE r.company_id=c.id AND r.deleted_at IS NULL)",
    )
    .all())
    chargeMachines(deps, id);
}
