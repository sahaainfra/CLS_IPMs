import { needs, tolerance } from "./weights.js";
export { needs };
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { pageFor, materials } from "../../../shared/rmcPages.js";
import { instant, store } from "../updates/store.js";
import { date } from "../hr/validators.js";
import { check, valid } from "../eng/validators.js";
import { field } from "../plant/entries.js";
import { isEnabled } from "../core/flags.js";
import { pourGate } from "../core/pourGate.js";
import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { context, homeEnabled } from "./scope.js";

export const documents = {
  plants: ["rmc_plants", "RMC_PLANT", "rmc.batch.create"],
  "mix-designs": ["rmc_mix_designs", "RMC_MIX", "rmc.batch.create", "MIX"],
  requisitions: [
    "rmc_pours",
    "RMC_REQUISITION",
    "rmc.requisition.create",
    "CRQ",
  ],
  batches: ["rmc_batches", "RMC_BATCH", "rmc.batch.create", "BAT"],
  "transfer-rates": ["rmc_rates", "RMC_RATE", "rmc.cost.create"],
  "delivery-tickets": ["rmc_tickets", "RMC_TICKET", "rmc.batch.create", "DC"],
};
export const enabled = (d, c, key) =>
  homeEnabled(d, c) && isEnabled(d.db, pageFor(key).flag, d.config.mode, c);
export function access(deps, actor, key, p = "all", write) {
  const g = context(deps, actor, p, pageFor(key).permission);
  check(enabled(deps, actor.companyId, key), 404, "Page unavailable");
  if (write) {
    check(
      can(actor, write, { projectId: p === "all" ? undefined : p }),
      403,
      "Action not allowed",
    );
    check(p !== "all", 422, "Select one project");
    if (key === "batches")
      check(
        enabled(deps, actor.companyId, "costing"),
        404,
        "Batch costing disabled",
      );
  }
  return { ...g, key, p };
}
export function ticketFile(d, a, id) {
  const r = store(d, a).find("rmc_tickets", id);
  if (!r || !enabled(d, a.companyId, "receipt")) return null;
  const projectId = r.project_id;
  return {
    projectId,
    name: r.source_code,
    link: "/rmc/receipt?" + new URLSearchParams({ project: projectId, id }),
    canView: can(a, "rmc.ticket.view", { projectId }),
    canAttach:
      d.receiving === id && can(a, "rmc.ticket.receive", { projectId }),
    canRemove: false,
    purpose: "DELIVERY",
    attachmentKinds: ["TICKET", "POUR"],
  };
}
defineEvent("rmc.batch.approved", {
  module: "rmc",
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
export function resolvers(deps) {
  return Object.fromEntries(
    Object.entries(documents).map(([key, [table, type, create]]) => {
      const request = key === "requisitions",
        batch = key === "batches";
      return [
        type,
        {
          chain: request
            ? type
            : batch
              ? "STANDARD_PROJECT"
              : "STANDARD_PROJECT_NO_MONEY",
          canPreview: (a, p) => request && !!access(deps, a, key, p, create),
          resubmitAmount: (a, d) =>
            batch ? store(deps, a).find(table, d.doc_id).cost_paise : undefined,
          canView(a, id, projectId) {
            const view = batch
              ? "rmc.cost.view"
              : key === "delivery-tickets"
                ? "rmc.ticket.view"
                : pageFor(key).permission;
            return (
              enabled(deps, a.companyId, key) &&
              (!batch || enabled(deps, a.companyId, "costing")) &&
              can(a, view, { projectId }) &&
              store(deps, a).find(table, id)?.project_id === projectId
            );
          },
          details(d) {
            const r = store(deps, { companyId: d.company_id }).find(
              table,
              d.doc_id,
            );
            return {
              plant: [
                r.title || r.name || r.truck_no || r.grade,
                r.day,
                r.quantity_milli &&
                  r.grade + " · " + r.quantity_milli / 1000 + " m³",
                r.placement,
                r.pour_time,
                r.rate_paise && "₹" + r.rate_paise / 100 + "/m³",
                r.output_milli && r.output_milli / 1000 + " m³/h",
                ...Object.keys(materials)
                  .filter((k) => r[k] != null)
                  .map((k) => materials[k] + " " + r[k] / 1000 + " kg"),
              ].filter(Boolean),
            };
          },
          onDecision(a, d) {
            if (
              type === "RMC_TICKET" &&
              ["WITHDRAWN", "REJECTED"].includes(d.status)
            ) {
              const s = store(deps, a),
                r = s.find(table, d.doc_id);
              if (!r.departed_at)
                s.save(table, { state: "CANCELLED", reason: d.status }, r);
            }
            if (!batch) return;
            const s = store(deps, a),
              r = s.find(table, d.doc_id);
            if (r.approval === d.status) return;
            s.save(table, { approval: d.status }, r);
            if (d.status === "APPROVED" && r.cost_paise)
              emit(deps, a, "rmc.batch.approved", {
                docType: type,
                docId: r.id,
                docNo: r.number,
                amountPaise: r.cost_paise,
                projectId: r.project_id,
                postingDate: r.day,
              });
          },
        },
      ];
    }),
  );
}
export function recordFor(g, table, id) {
  check(valid(id), 422, "Choose a record");
  const r = g.s.find(table, id);
  check(r, 404, "Record not found");
  check(
    g.projects.some((p) => p.code === r.project_id),
    403,
    "Record outside this project",
  );
  return r;
}
export function instance(s, r, type) {
  return s.one(
    "SELECT id,status,doc_type FROM wf_instances WHERE company_id=? AND project_id=? AND doc_id=? AND doc_type IN (?,?) AND deleted_at IS NULL",
    s.c,
    r.project_id,
    r.id,
    type,
    type === "RMC_REQUISITION" ? "RMC_POUR" : type,
  );
}
export function approved(g, key, id) {
  const [table, type] = documents[key],
    r = recordFor(g, table, id);
  check(
    instance(g.s, r, type)?.status === "APPROVED",
    409,
    "Approval required",
  );
  return r;
}
export function released(g, id) {
  const r = approved(g, "requisitions", id);
  check(
    ["SCHEDULED", "IN_PROGRESS"].includes(r.production_state),
    409,
    "Choose a released request",
  );
  // An inspection that was opened again locks what was released before.
  const { stop } = pourGate.gate(g, r, { started: true });
  check(!stop, 409, stop);
  return r;
}
export function numberFor({ actor, s, p, deps }, series, id) {
  if (series === "CRQ")
    ensureSeries(deps.db, {
      series,
      companyId: s.c,
      createPermission: "rmc.requisition.create",
      userId: s.me,
    });
  return issueNumber(deps.db, {
    companyId: s.c,
    projectId: p,
    actor,
    series,
    requestKey: id,
  });
}
export function submit(g, id) {
  const { s, key, actor, deps } = g,
    [table, docType] = documents[key],
    r = recordFor(g, table, id);
  check(r.created_by === s.me, 403, "Only the maker can submit");
  const flow = workflow(deps),
    w = instance(s, r, docType);
  if (key === "batches") released(g, r.pour_id);
  // The draft of the work desk has only its elements at first.
  check(
    key !== "requisitions" ||
      (r.plant_id && r.mix_id && r.site_id && r.placement && r.pour_time),
    422,
    "Choose the plant, the mix, the place and the time first",
  );
  check(!w || w.status === "RETURNED", 409, "Already submitted");
  if (w) flow.transition(actor, w.id, "resubmit", {}, randomUUID());
  else
    flow.submit(
      actor,
      {
        projectId: r.project_id,
        docType,
        docId: id,
        docNo: r.number || r.name || r.grade + " · " + r.day,
        amount: r.cost_paise ?? 0,
      },
      randomUUID(),
    );
  return { id };
}
// The elements of a draft that is given up may be asked for again.
export function discard(g, id) {
  const { s, key } = g,
    [table, type] = documents[key],
    r = recordFor(g, table, id),
    w = instance(s, r, type);
  check(r.created_by === s.me, 403, "Only the maker can edit");
  check(!w, 409, "Already submitted");
  pourGate.unlink(g, r);
  s.save(table, { deleted_at: instant(g.deps) }, r);
  return { id };
}
export function amount(b, k, zero = false, scale = 1000) {
  const value = b[k],
    n = typeof value === "string" ? Math.round(Number(value) * scale) : NaN;
  field(
    typeof value === "string" &&
      (scale === 100 ? /^\d{1,10}(\.\d{1,2})?$/ : /^\d{1,6}(\.\d{1,3})?$/).test(
        value,
      ) &&
      (zero || n > 0),
    k,
    "Check " + k + " and its decimal places",
  );
  return n;
}
export const recipe = (b) =>
  Object.fromEntries(
    Object.keys(materials)
      .filter((k) => k !== "water" || (b.water != null && b.water !== ""))
      .map((k) => [k, amount(b, k, k === "admixture" || k === "water")]),
  );
export const validTime = (v) =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function duplicate(g, table, test, params, id) {
  check(
    !g.s.one(
      "SELECT id FROM " +
        table +
        " WHERE company_id=? AND project_id=? AND id<>? AND " +
        test,
      g.s.c,
      g.p,
      id,
      ...params,
    ),
    409,
    "This entry already exists",
  );
}
function parse(g, b, id) {
  const { s, key } = g;
  if (key === "plants") {
    field(valid(b.name), "name", "Enter a plant name");
    duplicate(g, "rmc_plants", "lower(name)=lower(?)", [b.name.trim()], id);
    return {
      name: b.name.trim(),
      output_milli: amount(b, "output"),
      mixer_milli: amount(b, "mixer"),
    };
  }
  if (["mix-designs", "transfer-rates"].includes(key))
    field(
      valid(b.grade) && /^M[1-9]\d{0,2}$/.test(b.grade),
      "grade",
      "Enter grade, e.g. M30",
    );
  if (key === "mix-designs")
    return { grade: b.grade, water: null, ...recipe(b) };
  field(date(b.day), "day", "Choose a date");
  if (key === "transfer-rates") {
    duplicate(g, "rmc_rates", "grade=? AND day=?", [b.grade, b.day], id);
    return {
      grade: b.grade,
      day: b.day,
      rate_paise: amount(b, "rate", false, 100),
    };
  }
  const quantity_milli = amount(b, "quantity");
  if (key === "requisitions") {
    const plant = approved(g, "plants", b.plantId),
      mix = approved(g, "mix-designs", b.mixId),
      site = recordFor(g, "proj_sites", b.siteId);
    field(valid(b.location), "location", "Enter the pour location");
    field(validTime(b.time), "time", "Enter the pour time");
    field(
      ["Pump", "Bucket", "Chute"].includes(b.placement),
      "placement",
      "Choose how to pour",
    );
    return {
      plant_id: plant.id,
      mix_id: mix.id,
      site_id: site.id,
      placement: b.placement,
      slump_milli: amount(b, "slump", true),
      title: b.location.trim(),
      grade: mix.grade,
      quantity_milli,
      day: b.day,
      pour_time: b.time,
      production_state: "PENDING",
      trucks: Math.ceil(quantity_milli / plant.mixer_milli),
      delivered: 0,
    };
  }
  const pour = released(g, b.pourId),
    mix = approved(g, "mix-designs", pour.mix_id);
  const actual = recipe(b),
    target = needs(mix, quantity_milli).cement;
  field(
    target > 0 && quantity_milli <= pour.quantity_milli,
    "quantity",
    "Check batch volume",
  );
  return {
    day: b.day,
    grade: mix.grade,
    pour_id: pour.id,
    plant_id: pour.plant_id,
    mix_id: mix.id,
    quantity_milli,
    material_milli: Object.values(actual).reduce((x, y) => x + y, 0),
    actual_json: JSON.stringify(actual),
    cost_paise: amount(b, "cost", false, 100),
    cement_variance_milli: Math.round(
      ((actual.cement - target) * 100000) / target,
    ),
    limit_milli: Math.round(tolerance(s, g.p) * 1000),
    approval: "DRAFT",
  };
}
// A request of the work desk is for its elements: their grade and their quantity stay.
const sameNeed = (old, now) =>
  check(
    old.grade === now.grade && old.quantity_milli === now.quantity_milli,
    422,
    "The grade and the quantity come from the elements",
  );
export function save(g, b, id = randomUUID(), editing = false) {
  const { s, p, key } = g,
    [table, type, , series] = documents[key];
  const old = editing ? recordFor(g, table, id) : null;
  if (old) {
    check(old.created_by === s.me, 403, "Only the maker can edit");
    const w = instance(s, old, type);
    check(
      old.version === b.version &&
        (!w || (w.status === "RETURNED" && w.doc_type === type)),
      409,
      "Changed or locked. Reload the record.",
    );
  }
  const fields = parse(g, b, id);
  if (!old && series) {
    fields.number = numberFor(g, series, id);
    if (key !== "mix-designs")
      Object.assign(fields, { source_code: fields.number, owner_id: s.me });
  }
  if (old?.source_work_item_id) sameNeed(old, fields);
  s.save(table, { project_id: p, ...fields }, old, id);
  if (key === "requisitions" && b.pourCardId) pourGate.link(g, s.find(table, id), b.pourCardId);
  return b.submit === true ? submit(g, id) : { id };
}
