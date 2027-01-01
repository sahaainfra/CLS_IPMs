import { actions, paise } from "./actions.js";
import { entries, field, milli, writeScope } from "./entries.js";
import { date } from "../hr/validators.js";
import { check, valid } from "../eng/validators.js";
import { taxBook } from "../mdm/tax.js";
import { splitGst } from "../../../shared/gst.js";
import { rateSettings } from "./rates.js";
import { issuedFuel } from "../inv/machines.js";

export function datedRates(s, r) {
  const list = s.all(
    "SELECT effective_from,rate_paise FROM plant_hire_rates WHERE company_id=? AND agreement_id=? AND deleted_at IS NULL ORDER BY effective_from",
    s.c,
    r.id,
  );
  return list.length
    ? list
    : [{ effective_from: r.day, rate_paise: r.rate_paise }];
}
export function rateOn(schedule, day) {
  return schedule.findLast((r) => r.effective_from <= day).rate_paise;
}
export function saveRules(s, r, id, b) {
  for (const k of ["paidIdle", "paidBreakdown"])
    field(!b[k] || ["Yes", "No"].includes(b[k]), k, "Choose Yes or No");
  const optional = (key) => (b[key] ? paise(b, key) : 0);
  const minimum = b.minimum ? milli(b, "minimum", true) : 0;
  field(
    minimum <= (b.basis === "HOUR" ? 744000 : 31000),
    "minimum",
    "Check guaranteed hours or days",
  );
  s.save(
    "plant_rent_rules",
    {
      paid_idle: +(b.paidIdle === "Yes"),
      paid_breakdown: +(b.paidBreakdown === "Yes"),
      minimum_milli: minimum,
      mobilisation_paise: optional("mobilisation"),
      deductions_paise: optional("deductions"),
    },
    s.find("plant_rent_rules", id),
    id,
  );
  // Only the editable agreement can change. Approved schedules are immutable.
  const old = s.all(
    "SELECT * FROM plant_hire_rates WHERE company_id=? AND agreement_id=? AND deleted_at IS NULL",
    s.c,
    id,
  );
  field(!b.changes || valid(b.changes), "changes", "Check the dated rates");
  const next = [{ effective_from: r.day, rate_paise: r.rate_paise }];
  if (b.changes)
    for (const text of b.changes.split(",")) {
      const [day, price, ...extra] = text.trim().split(/\s+/);
      field(
        date(day) &&
          !extra.length &&
          day > next.at(-1).effective_from &&
          day <= r.through_on &&
          /^\d{1,9}(\.\d{1,2})?$/.test(price) &&
          Number(price) > 0,
        "changes",
        "Use increasing dates and positive rates inside the agreement",
      );
      next.push({ effective_from: day, rate_paise: Math.round(+price * 100) });
    }
  for (const row of old)
    if (!next.some((n) => n.effective_from === row.effective_from))
      s.save("plant_hire_rates", { deleted_at: new Date().toISOString() }, row);
  for (const row of next)
    s.save(
      "plant_hire_rates",
      { agreement_id: id, ...row },
      old.find((o) => o.effective_from === row.effective_from),
    );
}
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
/** What the approved machine log of a month is worth by the terms of a hire.
 * `own` has the terms of an order of Procurement in place of an agreement. */
export function quote(s, ag, month, logs, own = null) {
  const terms = own ? own.terms : s.find("plant_hire_terms", ag.id);
  const rules = own ? own.rules : s.find("plant_rent_rules", ag.id);
  const basis = terms?.basis ?? "DAY",
    rates = own ? own.rates : datedRates(s, ag);
  const day = ag.day.startsWith(month) ? ag.day : month + "-01",
    through = ag.through_on.startsWith(month)
      ? ag.through_on
      : new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
          .toISOString()
          .slice(0, 10);
  const certified = [],
    excluded = [];
  const seen = new Set();
  const divisor = basis === "MONTH" ? rateSettings(s).workingDays : 1;
  for (const log of logs) {
    if (
      log.kind !== "logs" ||
      log.machine_id !== ag.machine_id ||
      log.day < day ||
      log.day > through
    )
      continue;
    const shift = {
      id: log.id,
      day: log.day,
      shift: log.shift,
      number: log.number,
    };
    if (log.state !== "APPROVED") {
      excluded.push({ ...shift, state: log.state });
      continue;
    }
    const detail = s.find("plant_shift_details", log.id);
    const working =
      detail?.working_milli ?? log.closing_milli - log.opening_milli;
    const idle = detail?.idle_milli ?? 0,
      breakdown = detail?.breakdown_milli ?? 0;
    const paid =
      working +
      (rules?.paid_idle ? idle : 0) +
      (rules?.paid_breakdown ? breakdown : 0);
    const units =
      basis === "HOUR"
        ? paid
        : paid &&
            !seen.has(log.day) &&
            (basis !== "MONTH" || seen.size < divisor)
          ? 1000
          : 0;
    if (units) seen.add(log.day);
    const cert = s.one(
      "SELECT actor_name FROM wf_history WHERE instance_id=? AND action='approve' ORDER BY ordinal DESC LIMIT 1",
      log.instance,
    );
    certified.push({
      ...shift,
      working,
      idle,
      breakdown,
      units,
      certifier: cert?.actor_name,
      ratePaise: rateOn(rates, log.day),
      ...(log.wbs_code && { wbs: log.wbs_code }),
    });
  }
  // Daily hires pay once per attendance day. Monthly hires prorate up to one month.
  const min = rules?.minimum_milli ?? 0;
  const quantity = sum(certified, "units");
  const extra = quantity
    ? Math.max(
        0,
        Math.min(min, basis === "MONTH" ? divisor * 1000 : min) - quantity,
      )
    : 0;
  const ratePaise = rateOn(rates, day);
  const subtotal = certified.reduce(
    (n, r) => n + BigInt(r.units) * BigInt(r.ratePaise),
    BigInt(extra) * BigInt(ratePaise),
  );
  const rentPaise = Number(
    (subtotal + BigInt(divisor * 500)) / BigInt(divisor * 1000),
  );
  const mobilisationPaise =
    quantity && day === ag.day ? (rules?.mobilisation_paise ?? 0) : 0;
  const deductionsPaise = quantity ? (rules?.deductions_paise ?? 0) : 0;
  const taxable = Math.max(0, rentPaise + mobilisationPaise - deductionsPaise);
  const gst = terms?.gst_code
    ? taxBook(s, ag.project_id, through).current.get(terms.gst_code)
    : null;
  check(
    !terms?.gst_code || (gst && !gst.closed),
    422,
    "Check GST code on the billing date",
  );
  const gross = splitGst(taxable, gst?.rate ?? 0, false).total,
    // The owner gives the diesel by these terms: what our store gave is taken back.
    fuel =
      !own && terms?.fuel_included
        ? sum(issuedFuel(s, ag.machine_id, day, through), "paise")
        : 0,
    totalPaise = gross - fuel;
  const plannedDays = s.one(
    "SELECT rental_days FROM plant_records WHERE company_id=? AND machine_id=? AND kind='rent' AND due_on BETWEEN ? AND ? AND deleted_at IS NULL ORDER BY due_on DESC LIMIT 1",
    s.c,
    ag.machine_id,
    day,
    through,
  )?.rental_days;
  return {
    plannedDays,
    agreementId: ag.id,
    projectId: ag.project_id,
    machineId: ag.machine_id,
    tag: ag.tag,
    machine: ag.machine,
    supplier: ag.note,
    month,
    day,
    through,
    basis,
    ratePaise,
    rates,
    certified,
    excluded,
    days: new Set(certified.map((c) => c.day)).size,
    hoursMilli: sum(certified, "working"),
    idleMilli: sum(certified, "idle"),
    breakdownMilli: sum(certified, "breakdown"),
    paidIdle: !!rules?.paid_idle,
    paidBreakdown: !!rules?.paid_breakdown,
    diesel: terms?.fuel_included ? "Supplier" : "By us",
    minimumMilli: min,
    extraMilli: extra,
    unitsMilli: quantity,
    divisor,
    rentPaise,
    mobilisationPaise,
    deductionsPaise,
    gst: gst?.rate ?? 0,
    gstPaise: gross - taxable,
    ...(fuel && { dieselPaise: fuel }),
    totalPaise,
    // Hours or days whose shift names no work: the bill names it.
    unplaced: !certified.length || certified.some((r) => r.units && !r.wbs),
  };
}
export function previewRent(deps, a, b) {
  const s = writeScope(deps, a, "hire-bill", b);
  return rentRows(s, b);
}
function rentRows(s, b) {
  const { projectId: p, month, agreementId } = b;
  field(
    typeof month === "string" && date(month + "-01") && month >= "1900-01",
    "month",
    "Choose a valid month",
  );
  const all = actions(s, p),
    logs = entries(s, p);
  const rows = all
    .filter(
      (r) =>
        r.kind === "hire-agreements" &&
        r.state === "APPROVED" &&
        r.day.slice(0, 7) <= month &&
        r.through_on.slice(0, 7) >= month &&
        (!agreementId || agreementId === "all" || r.id === agreementId),
    )
    .map((r) => {
      const existing = all.find(
        (e) => e.agreement_id === r.id && e.day.startsWith(month),
      );
      return {
        ...quote(s, r, month, logs),
        existingId: existing?.id,
        state: existing?.state,
      };
    });
  field(
    !agreementId || agreementId === "all" || rows.length,
    "agreementId",
    "Choose an approved agreement for this month",
  );
  return { month, rows };
}
export function calculateBill(s, b, old) {
  field(
    valid(b.agreementId) && b.agreementId !== "all",
    "agreementId",
    "Choose a hire agreement",
  );
  const {
    rows: [q],
  } = rentRows(s, { ...b, month: b.month ?? b.day?.slice?.(0, 7) });
  if (q.existingId && q.existingId !== old?.id)
    throw Object.assign(Error("Rent draft already exists"), {
      status: 409,
      fieldErrors: { existingId: q.existingId },
    });
  field(
    !old || (old.agreement_id === q.agreementId && old.day === q.day),
    "month",
    "Keep the original agreement and month",
  );
  field(
    !b.machineId || b.machineId === q.machineId,
    "machineId",
    "Machine does not match agreement",
  );
  // Accounts may hold the bill of the owner for this month. It enters once.
  check(
    !s.one(
      "SELECT 1 FROM fin_ap_bill_lines l JOIN fin_ap_bills b ON b.id=l.bill_id WHERE l.company_id=? AND l.agreement_id=? AND l.month=? AND b.state NOT IN ('REJECTED','WITHDRAWN') AND l.deleted_at IS NULL AND b.deleted_at IS NULL",
      s.c,
      q.agreementId,
      q.month,
    ),
    409,
    "Accounts has the bill of the owner for this month",
  );
  field(
    q.totalPaise > 0,
    "month",
    "No payable certified shifts or deductions exceed rent",
  );
  const { existingId, state, ...snapshot } = q;
  return snapshot;
}
export function checkBill(s, r) {
  const stored = s.find("plant_rent_drafts", r.id);
  check(stored, 409, "Review the legacy bill against certified attendance");
  const q = calculateBill(
    s,
    { projectId: r.project_id, agreementId: r.agreement_id, day: r.day },
    r,
  );
  const prior = JSON.parse(stored.calculation);
  check(
    q.totalPaise === r.amount_paise &&
      JSON.stringify(q.certified) === JSON.stringify(prior.certified) &&
      q.gst === prior.gst,
    409,
    "Certified attendance or tax changed. Refresh the draft.",
  );
}
