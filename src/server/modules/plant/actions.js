import { savePlan } from "./maintenance.js";
import { saveRules, calculateBill, checkBill, datedRates } from "./rent.js";
import { taxBook } from "../mdm/tax.js";
import { needsWork, workOf } from "./works.js";
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store } from "../updates/store.js";
import { fleetPage } from "../../../shared/fleet.js";
import { plantEnabled } from "./service.js";
import { field, milli, partEnabled } from "./entries.js";

defineEvent("plant.hire.approved", {
  module: "plant",
  money: true,
  fields: [
    "docId",
    "docType",
    "docNo",
    "projectId",
    "amountPaise",
    "postingDate",
  ],
});
export const money = (n) =>
  "₹" +
  (n / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const countDays = (day, end) =>
  1 + (Date.parse(end) - Date.parse(day)) / 86400000;
export const hourly = (r) =>
  Number(
    (BigInt(r.amount_paise) * 1000n + BigInt(Math.floor(r.hours_milli / 2))) /
      BigInt(r.hours_milli),
  );
export function actions(s, p) {
  return s.all(
    `SELECT a.*,m.site_tag AS tag,m.name AS machine,m.hired,u.name AS maker,
 COALESCE(w.status,'DRAFT') AS state,w.id AS instance
 FROM plant_actions a JOIN plant_machines m ON a.machine_id=m.id AND a.company_id=m.company_id AND m.deleted_at IS NULL
 LEFT JOIN iam_users u ON u.company_id=a.company_id AND u.id=a.created_by
 LEFT JOIN wf_instances w ON w.company_id=a.company_id AND w.project_id=a.project_id AND w.doc_type='PLANT_ACTION' AND w.doc_id=a.id AND w.deleted_at IS NULL
 WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL ORDER BY a.day DESC,a.number`,
    s.c,
    p,
  );
}
export function paise(b, k) {
  field(
    typeof b[k] === "string" && /^\d{1,9}(?:\.\d{1,2})?$/.test(b[k]),
    k,
    "Enter rupees with up to two decimals",
  );
  return Math.round(Number(b[k]) * 100);
}
function validate(s, r) {
  const m = s.find("plant_machines", r.machine_id);
  field(
    m?.project_id === r.project_id,
    "machineId",
    "Choose a machine on this project",
  );
  const active = actions(s, r.project_id).filter(
    (e) =>
      e.machine_id === m.id &&
      e.id !== r.id &&
      ["APPROVED", "SUBMITTED"].includes(e.state),
  );
  if (["hire-agreements", "hire-bill"].includes(r.kind)) {
    field(!!m.hired, "machineId", "Select hired equipment");
    field(
      !active.some(
        (e) =>
          e.kind === r.kind && r.day <= e.through_on && r.through_on >= e.day,
      ),
      "day",
      "Hire dates already in use",
    );
    if (r.kind === "hire-bill") {
      const agreement = active.find(
        (e) =>
          e.id === r.agreement_id &&
          e.kind === "hire-agreements" &&
          e.state === "APPROVED",
      );
      field(
        agreement &&
          r.day >= agreement.day &&
          r.through_on <= agreement.through_on,
        "agreementId",
        "Select an approved agreement covering the period",
      );
      field(
        r.day.slice(0, 7) === r.through_on.slice(0, 7),
        "through",
        "Use one calendar month per bill",
      );
    }
  }
  if (r.kind === "owning-cost") {
    field(!m.hired, "machineId", "Choose owned equipment");
    field(
      !active.some(
        (e) => e.kind === r.kind && e.day.slice(0, 7) === r.day.slice(0, 7),
      ),
      "day",
      "Monthly cost already recorded",
    );
  }
}
function mapping(s, b) {
  const current = s.find("plant_machine_units", b.machineId);
  field(
    !b.machineClass || valid(b.machineClass),
    "machineClass",
    "Check the class item code",
  );
  const item = b.machineClass
    ? s.one(
        "SELECT id FROM mdm_items WHERE company_id=? AND project_id=? AND code=? AND in_use=1 AND deleted_at IS NULL",
        s.c,
        b.projectId,
        b.machineClass,
      )
    : null;
  field(
    !b.machineClass || item,
    "machineClass",
    "Choose an active class item code in this project",
  );
  const meter = b.meter || current?.meter || "HOUR";
  field(
    ["HOUR", "KM"].includes(meter) &&
      (!current?.meter || meter === current.meter),
    "meter",
    "Keep the established meter unit",
  );
  field(
    !current?.class_item_id || !item || current.class_item_id === item.id,
    "machineClass",
    "Keep the established machine class",
  );
  return { meter, class_item_id: item?.id ?? current?.class_item_id ?? null };
}
function parse(s, kind, b, id) {
  field(valid(b.machineId), "machineId", "Choose a machine on this project");
  field(date(b.day), "day", "Choose a valid date");
  field(valid(b.note), "note", "Enter up to 200 characters");
  const r = {
    kind,
    project_id: b.projectId,
    machine_id: b.machineId,
    day: b.day,
    note: b.note.trim(),
  };
  if (["hire-agreements", "hire-bill", "resource-plans"].includes(kind)) {
    field(
      date(b.through) && b.through >= b.day,
      "through",
      "End date precedes start",
    );
    r.through_on = b.through;
  }
  if (kind === "hire-agreements") {
    r.rate_paise = paise(b, "rate");
    field(r.rate_paise > 0, "rate", "Enter a positive daily rate");
  }
  if (kind === "hire-bill") r.agreement_id = b.agreementId;
  if (kind === "owning-cost") {
    r.owning_paise = paise(b, "owning");
    r.operating_paise = paise(b, "operating");
    r.amount_paise = r.owning_paise + r.operating_paise;
    r.hours_milli = milli(b, "hours");
    const month = new Date(Date.UTC(+b.day.slice(0, 4), +b.day.slice(5, 7), 0));
    field(
      mapping(s, b).meter === "KM" ||
        r.hours_milli <= month.getUTCDate() * 24000,
      "hours",
      "Check monthly hours",
    );
  }
  if (kind === "resource-plans") {
    field(
      typeof b.units === "string" && /^[1-9]\d{0,3}$/.test(b.units),
      "units",
      "Enter a whole number of machines",
    );
    r.required_units = Number(b.units);
  }
  validate(s, Object.assign(r, { id }));
  delete r.id;
  return r;
}
export function writeAction(deps, a, s, kind, b, action, key) {
  const p = b.projectId;
  const old =
    action === "create"
      ? null
      : actions(s, p).find((e) => e.id === b.id && e.kind === kind);
  if (action !== "create") {
    check(old, 404, "Entry not found");
    check(old.created_by === s.me, 403, "Only the maker can edit");
    check(
      ["DRAFT", "RETURNED"].includes(old.state) && old.version === b.version,
      409,
      "Entry changed or locked",
    );
  }
  if (action === "submit") {
    validate(s, old);
    if (kind === "hire-bill") {
      checkBill(s, old);
      // The books take the cost by the work where the machine worked.
      field(
        !needsWork(s, old),
        "wbsCode",
        "Name the work (WBS) for the shifts that name none",
      );
    }
    const flow = workflow(deps);
    if (old.instance) flow.transition(a, old.instance, "resubmit", {}, key);
    else
      flow.submit(
        a,
        {
          projectId: p,
          docType: "PLANT_ACTION",
          docNo: old.number,
          docId: old.id,
          amount: kind === "hire-bill" ? old.amount_paise : 0,
        },
        key,
      );
    return { id: old.id, number: old.number, state: "SUBMITTED" };
  }
  const calculation = kind === "hire-bill" ? calculateBill(s, b, old) : null;
  if (calculation)
    b = {
      ...b,
      machineId: calculation.machineId,
      day: calculation.day,
      through: calculation.through,
      note: b.note || calculation.supplier,
    };
  const id = old?.id || randomUUID(),
    r = parse(s, kind, b, id);
  if (calculation)
    Object.assign(r, {
      amount_paise: calculation.totalPaise,
      rate_paise: calculation.ratePaise,
      wbs_code:
        b.wbsCode === undefined && old
          ? old.wbs_code
          : workOf(s, p, b.wbsCode),
    });
  if (!old) {
    const series = fleetPage(kind).series;
    ensureSeries(deps.db, {
      series,
      companyId: s.c,
      createPermission: "plant.machine.create",
      userId: s.me,
    });
    r.number = issueNumber(deps.db, {
      companyId: s.c,
      series,
      actor: a,
      projectId: p,
      requestKey: id,
    });
  }
  s.save("plant_actions", r, old ? s.find("plant_actions", id) : null, id);
  if (kind === "pm-schedule" && (b.unit || s.find("plant_pm_plans", id)))
    savePlan(s, id, b);
  if (calculation)
    s.save(
      "plant_rent_drafts",
      {
        agreement_id: r.agreement_id,
        period: calculation.month,
        calculation: JSON.stringify(calculation),
      },
      s.find("plant_rent_drafts", id),
      id,
    );
  if (kind === "owning-cost") {
    const hasSplit = [
      "machineClass",
      "meter",
      "operator",
      "repairs",
      "dieselCost",
    ].some((k) => b[k] != null && b[k] !== "");
    const prior = s.find("plant_cost_splits", id);
    if (hasSplit || prior) {
      const split = {
        ...mapping(s, b),
        operator_paise: paise(b, "operator"),
        repairs_paise: paise(b, "repairs"),
        diesel_paise: paise(b, "dieselCost"),
        idle_milli: b.idleHours ? milli(b, "idleHours", true) : 0,
      };
      field(
        split.operator_paise + split.repairs_paise + split.diesel_paise ===
          r.operating_paise,
        "operating",
        "Operating must equal operator, repairs and diesel",
      );
      s.save("plant_cost_splits", split, prior, id);
    }
  }
  if (kind === "hire-agreements") {
    saveRules(s, r, id, b);
    const basis = b.basis || "DAY";
    field(
      ["HOUR", "DAY", "MONTH"].includes(basis),
      "basis",
      "Choose a hire basis",
    );
    for (const key of ["operatorIncluded", "fuelIncluded"])
      field(!b[key] || ["Yes", "No"].includes(b[key]), key, "Choose Yes or No");
    const gst = b.gstCode && taxBook(s, p, r.day).current.get(b.gstCode);
    field(
      !b.gstCode || (valid(b.gstCode) && gst && !gst.closed),
      "gstCode",
      "Choose a live GST code",
    );
    s.save(
      "plant_hire_terms",
      {
        ...mapping(s, b),
        basis,
        operator_included: +(b.operatorIncluded === "Yes"),
        fuel_included: +(b.fuelIncluded === "Yes"),
        gst_code: b.gstCode || null,
      },
      s.find("plant_hire_terms", id),
      id,
    );
  }
  return {
    id,
    state: old?.state || "DRAFT",
    number: old?.number || r.number,
    version: (old?.version || 0) + 1,
    amountPaise: r.amount_paise,
  };
}
export function actionResolver(deps) {
  return {
    chain: (input) =>
      input.amount ? "STANDARD_PROJECT" : "STANDARD_PROJECT_NO_MONEY",
    canView(a, id, projectId) {
      const r = store(deps, a).find("plant_actions", id);
      if (!r || r.project_id !== projectId || !plantEnabled(deps, a))
        return false;
      const page = fleetPage(r.kind);
      return (
        partEnabled(deps, a, page) && can(a, page.permission, { projectId })
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find("plant_actions", d.doc_id);
      const m = s.find("plant_machines", r.machine_id);
      const extra = s.find(
        r.kind === "hire-agreements" ? "plant_hire_terms" : "plant_cost_splits",
        r.id,
      );
      const item =
        extra?.class_item_id && s.find("mdm_items", extra.class_item_id);
      const quote =
        r.kind === "hire-bill"
          ? JSON.parse(s.find("plant_rent_drafts", r.id)?.calculation ?? "null")
          : null;
      const policy =
        r.kind === "hire-agreements" && s.find("plant_rent_rules", r.id);
      return {
        plant: [
          ...(policy
            ? [
                ...datedRates(s, r).map(
                  (v) => v.effective_from + " · " + money(v.rate_paise),
                ),
                "Minimum " +
                  policy.minimum_milli / 1000 +
                  " · Mobilisation " +
                  money(policy.mobilisation_paise) +
                  " · Deductions " +
                  money(policy.deductions_paise),
                "Idle " +
                  (policy.paid_idle ? "paid" : "unpaid") +
                  " · Breakdown " +
                  (policy.paid_breakdown ? "paid" : "unpaid"),
              ]
            : []),
          ...(quote
            ? [
                quote.days +
                  " certified days · " +
                  quote.hoursMilli / 1000 +
                  " h · " +
                  quote.excluded.length +
                  " excluded",
                "Rent " +
                  money(quote.rentPaise) +
                  " · Mobilisation " +
                  money(quote.mobilisationPaise) +
                  " · Deductions " +
                  money(quote.deductionsPaise) +
                  " · GST " +
                  money(quote.gstPaise),
              ]
            : []),
          fleetPage(r.kind).label,
          ...(r.kind === "pm-schedule"
            ? [s.find("plant_pm_plans", r.id)]
                .filter(Boolean)
                .map((plan) =>
                  [
                    plan.class_id ? "Class" : "Machine",
                    plan.interval_count,
                    plan.unit,
                    plan.last_day ?? plan.last_milli / 1000,
                    plan.critical ? "Critical" : "",
                    plan.checklist,
                  ].join(" "),
                )
            : []),
          m.name,
          m.site_tag,
          r.day,
          r.through_on,
          r.note,
          r.required_units,
          item?.code,
          extra?.meter,
          extra?.basis &&
            "Fuel " +
              (extra.fuel_included ? "included" : "excluded") +
              " · Operator " +
              (extra.operator_included ? "included" : "excluded"),
          extra?.gst_code,
          extra?.operator_paise != null &&
            "Operator " +
              money(extra.operator_paise) +
              " · Repairs " +
              money(extra.repairs_paise) +
              " · Diesel " +
              money(extra.diesel_paise),
          r.rate_paise &&
            money(r.rate_paise) +
              "/" +
              (
                quote?.basis ??
                s.find("plant_hire_terms", r.id)?.basis ??
                "DAY"
              ).toLowerCase(),
          r.amount_paise != null && money(r.amount_paise),
        ].filter(Boolean),
      };
    },
    resubmitAmount(a, d) {
      const s = store(deps, a),
        r = s.find("plant_actions", d.doc_id);
      if (r?.kind !== "hire-bill") return;
      check(
        r.created_by === s.me && r.project_id === d.project_id,
        403,
        "Only the rent maker can resubmit",
      );
      checkBill(s, r);
      return r.amount_paise;
    },
    onDecision(a, d) {
      if (!["SUBMITTED", "APPROVED"].includes(d.status)) return;
      const s = store(deps, a),
        r = s.find("plant_actions", d.doc_id);
      validate(s, r);
      if (r.kind === "hire-bill") {
        check(
          d.submitted_by === r.created_by &&
            d.doc_no === r.number &&
            d.project_id === r.project_id,
          403,
          "Only the maker can submit this rent draft",
        );
        if (d.status === "SUBMITTED" && a.userId === r.created_by)
          check(
            can(a, "plant.hire_bill.create", { projectId: r.project_id }),
            403,
            "Rent submission denied",
          );
        checkBill(s, r);
      }
      if (
        d.status === "APPROVED" &&
        ["owning-cost", "hire-agreements"].includes(r.kind)
      ) {
        const proposed = s.find(
          r.kind === "owning-cost" ? "plant_cost_splits" : "plant_hire_terms",
          r.id,
        );
        if (proposed?.class_item_id) {
          const item = s.find("mdm_items", proposed.class_item_id);
          check(
            item?.project_id === r.project_id && item.in_use,
            422,
            "Class item unavailable",
          );
          const old = s.find("plant_machine_units", r.machine_id);
          const next = mapping(s, {
            machineId: r.machine_id,
            projectId: r.project_id,
            machineClass: item.code,
            meter: proposed.meter,
          });
          if (!old?.class_item_id)
            s.save("plant_machine_units", next, old, r.machine_id);
        }
      }
      if (r.kind === "hire-bill") {
        check(
          r.amount_paise === d.amount,
          409,
          "The bill amount changed. Return it for review.",
        );
        if (d.status === "APPROVED")
          emit(deps, a, "plant.hire.approved", {
            docType: d.doc_type,
            docId: r.id,
            docNo: r.number,
            projectId: r.project_id,
            amountPaise: r.amount_paise,
            postingDate: r.through_on,
          });
      }
    },
  };
}
