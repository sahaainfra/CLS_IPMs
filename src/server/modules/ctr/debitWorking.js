import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import {
  campServices,
  debitKinds,
  debitMake,
  safetyOption,
} from "../../../shared/debitNotes.js";
import { labourFlag, wagesOption } from "../../../shared/labour.js";
import { isEnabled } from "../core/flags.js";
import { days, role } from "./financeLedger.js";
import { ctrOption, settingOf } from "./values.js";
export const notes = "ctr_debit_notes";
const most = 100_000_000_000;
const whole = (n, max = most) => Number.isSafeInteger(n) && n > 0 && n <= max;
const managers = ["PM", "PD"];
// Delay is claimed by the managers, and the Project Manager records wages that
// we paid. They decide the other notes, so they make no other kind.
const theirs = { DELAY: managers, WAGES_ON_BEHALF: ["PM"] };
export const canMake = (g, kind) =>
  Object.hasOwn(theirs, kind)
    ? (kind !== "WAGES_ON_BEHALF" || paysWages(g)) &&
      role(g, ...theirs[kind]) &&
      can(g.actor, debitMake, { projectId: g.projectId })
    : can(
        {
          ...g.actor,
          roles: g.actor.roles.filter((r) => !managers.includes(r.code)),
        },
        debitMake,
        { projectId: g.projectId },
      );
const paysWages = (g) =>
  isEnabled(g.deps.db, labourFlag, g.deps.config.mode, g.s.c) &&
  ctrOption(g.s, g.projectId, wagesOption);
const penaltyUnits = { WORKER: "worker", DAY: "day", ITEM: "item" };
const terms = (o) => JSON.parse(o.order_detail || "{}");
export const hireRates = (o) =>
  (terms(o).machines ?? []).map((m, index) => ({
    index,
    name: m.name,
    unit: /hour|hr/i.test(m.unit) ? "hour" : "day",
    ratePaise: m.ratePaise,
  }));
// The penalties are written in the order's terms, one to a line: "No helmet =
// 500", in rupees.
export const penaltyTable = (o) =>
  (terms(o).terms?.penalties ?? "")
    .split(/\n|;/)
    .map((line) => line.match(/^\s*(.+?)\s*[=:]\s*₹?\s*([\d,]+(?:\.\d{1,2})?)\s*$/))
    .filter(Boolean)
    .map(([, name, amount]) => ({
      name,
      amountPaise: Math.round(Number(amount.replaceAll(",", "")) * 100),
    }));
export function penaltyOf(o, record) {
  const reason = (record.penalty_reason ?? "").trim().toLowerCase();
  const row = penaltyTable(o).find((p) => p.name.toLowerCase() === reason);
  return row
    ? { amountPaise: row.amountPaise, table: true }
    : { amountPaise: record.penalty_paise, table: false };
}
// The days that a machine worked, from its shift logs that were submitted.
export function machineDays(g, machineId, from, to) {
  const list = new Map();
  for (const e of g.s.all(
    `SELECT e.day,e.number,x.working_milli FROM plant_entries e
     JOIN plant_shift_details x ON x.id=e.id AND x.deleted_at IS NULL
     JOIN wf_instances w ON w.company_id=e.company_id AND w.doc_id=e.id AND w.doc_type='PLANT_LOG' AND w.status IN ('SUBMITTED','APPROVED') AND w.deleted_at IS NULL
     WHERE e.company_id=? AND e.project_id=? AND e.kind='logs' AND e.machine_id=? AND e.day BETWEEN ? AND ? AND e.deleted_at IS NULL AND x.working_milli>0
     ORDER BY e.day,e.number`,
    g.s.c,
    g.projectId,
    machineId,
    from,
    to,
  )) {
    const old = list.get(e.day) ?? { day: e.day, working: 0, logs: [] };
    old.working += e.working_milli;
    old.logs.push(e.number);
    list.set(e.day, old);
  }
  return [...list.values()];
}
const others = (g, kind) =>
  g.s
    .all(
      "SELECT * FROM ctr_debit_notes WHERE work_order_id=? AND kind=? AND id<>? AND state<>'CANCELLED' AND deleted_at IS NULL",
      g.o.id,
      kind,
      g.note?.id ?? "",
    )
    .map((n) => ({ ...n, detail: JSON.parse(n.detail || "{}") }));
// What the delay limit of the order leaves, after the notes that stand.
export const delayLeft = (g, capBp) =>
  capBp
    ? Math.round((g.o.amount_paise * capBp) / 10000) -
      others(g, "DELAY").reduce((n, x) => n + x.amount_paise, 0)
    : null;
const line = (name, quantityMilli, unit, ratePaise, more = {}) => ({
  name,
  quantityMilli,
  unit,
  ratePaise,
  amountPaise: Math.round((quantityMilli * ratePaise) / 1000),
  ...more,
});
const work = {
  OUR_MACHINE(g, b) {
    const { s, projectId, o } = g;
    const m = s.find("plant_machines", b.machineId || "");
    check(m?.project_id === projectId, 422, "Choose a machine of this project");
    check(
      date(b.from) && date(b.to) && b.from <= b.to && b.to <= today(g.deps),
      422,
      "Check the dates",
    );
    check(days(b.from, b.to) < 62, 422, "Choose two months at the most");
    const log = machineDays(g, m.id, b.from, b.to);
    check(log.length, 422, "No machine log for these days");
    const taken = others(g, "OUR_MACHINE").find(
      (n) =>
        n.detail.machineId === m.id &&
        n.detail.from <= b.to &&
        n.detail.to >= b.from,
    );
    check(!taken, 409, "These days are already on " + taken?.reference);
    const list = hireRates(o);
    let hire;
    if (list.length) {
      hire = list.find((r) => r.index === b.hire);
      check(hire, 422, "Choose the hire rate of the work order");
    } else {
      // An order placed before the ERP keeps its hire rate on paper.
      check(
        whole(b.ratePaise) && ["day", "hour"].includes(b.unit),
        422,
        "Enter the hire rate",
      );
      check(valid(b.rateReference), 422, "Name the paper that has the hire rate");
      hire = { unit: b.unit, ratePaise: b.ratePaise };
    }
    const logged =
      hire.unit === "day"
        ? log.length * 1000
        : log.reduce((n, d) => n + d.working, 0);
    const quantity = b.quantityMilli ?? logged;
    check(whole(quantity, logged), 422, "Not more than the machine log");
    return {
      detail: {
        machineId: m.id,
        from: b.from,
        to: b.to,
        quantityMilli: quantity,
        loggedMilli: logged,
        ...(list.length
          ? { hire: b.hire }
          : {
              unit: hire.unit,
              ratePaise: hire.ratePaise,
              rateReference: b.rateReference.trim(),
            }),
      },
      lines: [
        line(hire.name || m.name, quantity, hire.unit, hire.ratePaise, {
          about: [m.name, m.site_tag, ...log.flatMap((d) => d.logs)].join(" · "),
        }),
      ],
      evidence: log.map((d) => ({
        day: d.day,
        hoursMilli: d.working,
        reference: d.logs.join(", "),
      })),
    };
  },
  OUR_LABOUR(g, b) {
    check(valid(b.gang), 422, "Enter the gang");
    check(whole(b.people, 500), 422, "Check the number of people");
    check(whole(b.daysMilli, 62000), 422, "Check the days");
    check(whole(b.ratePaise), 422, "Enter the rate");
    return {
      detail: {
        gang: b.gang.trim(),
        people: b.people,
        daysMilli: b.daysMilli,
        ratePaise: b.ratePaise,
      },
      lines: [
        line(b.gang.trim(), b.people * b.daysMilli, "man-day", b.ratePaise, {
          people: b.people,
          daysMilli: b.daysMilli,
        }),
      ],
    };
  },
  MATERIAL_DAMAGE(g, b) {
    check(valid(b.item) && valid(b.unit), 422, "Enter the item and its unit");
    check(whole(b.quantityMilli), 422, "Enter the quantity");
    check(whole(b.ratePaise), 422, "Enter the rate");
    const detail = {
      item: b.item.trim(),
      unit: b.unit.trim(),
      quantityMilli: b.quantityMilli,
      ratePaise: b.ratePaise,
    };
    return {
      detail,
      lines: [
        line(detail.item, b.quantityMilli, detail.unit, detail.ratePaise),
      ],
    };
  },
  NCR_REWORK(g, b) {
    const n = g.s.find("qa_ncrs", b.ncrId || "");
    check(
      n?.project_id === g.projectId && ncrOrder(g, n)?.id === g.o.id,
      422,
      "Choose an NCR of this work order",
    );
    check(n.backcharge_status !== "POSTED", 409, "This NCR is already recovered");
    const cost = n.backcharge_paise || n.rectification_paise;
    // The amount of the NCR is not typed again.
    check(cost || whole(b.costPaise), 422, "Enter the repair cost");
    const amount = cost || b.costPaise;
    return {
      detail: { ncrId: n.id, ...(!cost && { costPaise: amount }) },
      source: ["NCR", n.id],
      lines: [
        line("Repair cost", 1000, "lump sum", amount, {
          about: n.reference + " · " + n.defect + " · " + n.location,
        }),
      ],
    };
  },
  SAFETY_PENALTY(g, b) {
    check(
      ctrOption(g.s, g.projectId, safetyOption),
      409,
      "Safety penalties are switched off",
    );
    const r = g.s.find("hse_observations", b.observationId || "");
    check(
      r?.project_id === g.projectId &&
        r.responsible_id === g.firm.partner_id,
      422,
      "Choose a safety record of this subcontractor",
    );
    check(
      r.recovery_status !== "POSTED",
      409,
      "This penalty is already recovered",
    );
    const { amountPaise, table } = penaltyOf(g.o, r);
    check(amountPaise > 0, 422, "The record has no penalty");
    // The working of Safety: 2 workers × the rate. A lower agreed amount is one sum.
    const w = JSON.parse(r.penalty_working_json || "{}"),
      counted = !table && w.count > 1 && w.count * w.unitPaise === amountPaise;
    return {
      detail: { observationId: r.id },
      source: ["SAFETY", r.id],
      lines: [
        line(r.penalty_reason || r.finding, counted ? w.count * 1000 : 1000, counted ? penaltyUnits[w.unit] : "lump sum", counted ? w.unitPaise : amountPaise, {
          about:
            r.reference +
            " · " +
            r.finding +
            (table ? " · Penalty table of the work order" : ""),
        }),
      ],
    };
  },
  CAMP_UTILITIES(g, b) {
    check(
      Object.hasOwn(campServices, b.service ?? ""),
      422,
      "Choose camp, mess, power or water",
    );
    check(valid(b.unit) && whole(b.quantityMilli), 422, "Enter the quantity");
    check(whole(b.ratePaise), 422, "Enter the rate");
    const detail = {
      service: b.service,
      unit: b.unit.trim(),
      quantityMilli: b.quantityMilli,
      ratePaise: b.ratePaise,
    };
    return {
      detail,
      lines: [
        line(
          campServices[b.service],
          b.quantityMilli,
          detail.unit,
          b.ratePaise,
        ),
      ],
    };
  },
  DELAY(g, b, day) {
    const { o } = g,
      [weekBp = 0, capBp = 0] = JSON.parse(o.ld_terms || "[]");
    check(weekBp > 0 && o.ends_on, 422, "The work order has no delay terms");
    const late = days(o.ends_on, day);
    check(late > 0, 422, "The work order has not passed its end date");
    check(whole(b.daysLate, late), 422, "Not more than the days gone by");
    // The hindrance that the days come from, when there is one.
    const h = b.hindranceId ? g.s.find("site_hindrances", b.hindranceId) : null;
    check(
      !b.hindranceId ||
        (h?.work_order_id === o.id && ["OPEN", "CLOSED"].includes(h.state)),
      422,
      "Choose an approved hindrance of this work order",
    );
    const cap = delayLeft(g, capBp) ?? Number.MAX_SAFE_INTEGER;
    check(cap > 0, 409, "The delay limit of the work order is reached");
    const full = Math.round((o.amount_paise * weekBp * b.daysLate) / 70000),
      amount = Math.min(full, cap);
    return {
      ...(h && { source: ["HINDRANCE", h.id] }),
      detail: {
        daysLate: b.daysLate,
        ...(h && { hindranceId: h.id, hindranceNo: h.reference }),
      },
      lines: [
        {
          name: "Delay after " + o.ends_on,
          quantityMilli: b.daysLate * 1000,
          unit: "day",
          ratePaise: Math.round((o.amount_paise * weekBp) / 70000),
          amountPaise: amount,
          about:
            weekBp / 100 +
            " % a week of the order value" +
            (capBp ? ", " + capBp / 100 + " % at the most" : ""),
        },
      ],
    };
  },
  // Wages that we paid straight to the workers of the subcontractor.
  WAGES_ON_BEHALF(g, b) {
    check(
      date(b.from) && date(b.to) && b.from <= b.to && b.to <= today(g.deps),
      422,
      "Check the dates",
    );
    check(
      Array.isArray(b.workers) &&
        b.workers.length > 0 &&
        b.workers.length <= 300 &&
        b.workers.every(
          (w) =>
            valid(w?.name) &&
            whole(w.daysMilli, (days(b.from, b.to) + 1) * 1000) &&
            whole(w.amountPaise),
        ),
      422,
      "Enter the name, days and amount of each worker",
    );
    const workers = b.workers.map((w) => ({
        name: w.name.trim(),
        daysMilli: w.daysMilli,
        amountPaise: w.amountPaise,
      })),
      total = (key) => workers.reduce((n, w) => n + w[key], 0);
    return {
      detail: { from: b.from, to: b.to, workers },
      lines: [
        {
          name: "Wages paid on behalf",
          quantityMilli: total("daysMilli"),
          unit: "man-day",
          ratePaise: null,
          amountPaise: total("amountPaise"),
          count: workers.length,
          from: b.from,
          to: b.to,
        },
      ],
    };
  },
  OTHER(g, b) {
    check(valid(b.reason), 422, "Give a reason");
    check(whole(b.amountPaise), 422, "Enter the amount");
    // The cost of an incident that the Project Manager agreed to charge back.
    const i = b.incidentId ? g.s.find("hse_incidents", String(b.incidentId)) : null;
    check(
      !b.incidentId ||
        (i?.project_id === g.projectId &&
          i.backcharge_state === "APPROVED" &&
          i.backcharge_paise === b.amountPaise &&
          i.subcontractor_id === g.o.subcontractor_id),
      422,
      "Choose a safety record of this subcontractor",
    );
    return {
      detail: { reason: b.reason.trim(), amountPaise: b.amountPaise, ...(i && { incidentId: i.id }) },
      ...(i && { source: ["INCIDENT", i.id] }),
      lines: [
        line(b.reason.trim(), 1000, "lump sum", b.amountPaise),
      ],
    };
  },
};
// The work order that an NCR belongs to: the one of its item, or the only live
// order of the subcontractor in the project.
export function ncrOrder(g, n) {
  const item =
    n.ctr_wo_item_id && g.s.find("ctr_work_order_items", n.ctr_wo_item_id);
  if (item) return g.s.find("ctr_work_orders", item.work_order_id);
  if (n.work_order_id) return g.s.find("ctr_work_orders", n.work_order_id);
  return n.responsible_type === "WORK_ORDER"
    ? g.s.find("ctr_work_orders", n.responsible_id)
    : partnerOrder(g, n.responsible_id);
}
export const partnerOrder = (g, partnerId) =>
  g.s.one(
    `SELECT o.* FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id
     WHERE o.company_id=? AND o.project_id=? AND f.partner_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL
     ORDER BY o.ordered_on DESC,o.reference DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    partnerId ?? "",
  );
export function workOut(g, kind, input = {}, day) {
  check(Object.hasOwn(work, kind), 422, "Choose the kind of debit note");
  check(
    input && typeof input === "object" && !Array.isArray(input),
    422,
    "Check the working",
  );
  const result = work[kind](g, input, day);
  const amount = result.lines.reduce((n, l) => n + l.amountPaise, 0);
  check(whole(amount), 422, "Check the amount");
  return {
    amount,
    source: result.source ?? [null, null],
    detail: {
      ...result.detail,
      lines: result.lines,
      ...(result.evidence && { evidence: result.evidence }),
    },
  };
}
// GST on a recovery is a setting of Finance: to be confirmed by the tax
// adviser. Off, a note has no tax.
// Wages are no supply: they carry no tax.
export const recoveryTax = (g, paise, kind = "") =>
  kind !== "WAGES_ON_BEHALF" &&
  settingOf(g.s, g.projectId, "ctr.tax.gst_on_recoveries")
    ? Math.round(
        (paise * settingOf(g.s, g.projectId, "ctr.tax.gst_rate_bp")) / 10000,
      )
    : 0;
export const kindLabel = (kind) => debitKinds[kind]?.label ?? "Other";
