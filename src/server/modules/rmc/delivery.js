import { randomUUID } from "node:crypto";
import { files } from "../core/files/service.js";
import { pourGate } from "../core/pourGate.js";
import { check, valid } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { field } from "../plant/entries.js";
import { date } from "../hr/validators.js";
import {
  amount,
  numberFor,
  recordFor,
  released,
  submit,
  ticketFile,
  instance,
} from "./operations.js";
import { fleet } from "./plan.js";

export const lanes = [
  "Dispatched",
  "On the way",
  "At site",
  "Pouring",
  "Received",
  "Rejected",
];
export function lane(t) {
  if (t.state === "REJECTED") return lanes[5];
  if (t.state === "RECEIVED") return lanes[4];
  if (t.state === "ARRIVED")
    return lanes[t.unload_start && !t.unload_end ? 3 : 2];
  return lanes[t.departed_at ? 1 : 0];
}
const minutes = (start, end) =>
  Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60000));
export function trips(rows, from, to) {
  check(date(from) && date(to) && from <= to, 422, "Check trip dates");
  const groups = new Map();
  for (const t of rows
    .filter((t) => t.departed_at)
    .sort((a, b) => a.departed_at.localeCompare(b.departed_at))) {
    const key = t.equipment_id || t.truck_no;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  return [...groups.values()].flatMap((list) => {
    const turns = [],
      loads = list.filter((t, i) => {
        if (t.day < from || t.day > to) return false;
        const back = t.returned_at || list[i + 1]?.departed_at;
        if (back) turns.push(minutes(t.departed_at, back));
        return true;
      });
    if (!loads.length) return [];
    const r = loads[0];
    return [
      {
        projectId: r.project_id,
        truckNo: r.truck_no,
        equipmentId: r.equipment_id,
        trips: loads.length,
        averageTurnMinutes: turns.length
          ? Math.round(turns.reduce((a, b) => a + b) / turns.length)
          : null,
        loadMilli: Math.round(
          loads.reduce((n, t) => n + t.quantity_milli, 0) / loads.length,
        ),
        rejected: loads.filter((t) => t.state === "REJECTED").length,
      },
    ];
  });
}
export function logEvent(s, r, kind, event_at) {
  s.save("rmc_ticket_events", {
    project_id: r.project_id,
    ticket_id: r.id,
    kind,
    event_at,
  });
}
export function makeTicket(g, b) {
  const { s, p } = g,
    r = released(g, b.pourId),
    id = randomUUID();
  const truck = fleet(g, r).find(
    (m) => m.type === "TMX" && m.picked && m.id === b.equipmentId,
  );
  field(
    truck && truck.truckNo === b.truckNo,
    "equipmentId",
    "Pick a mixer assigned to this pour",
  );
  check(
    !s.one(
      "SELECT id FROM rmc_tickets WHERE company_id=? AND (equipment_id=? OR COALESCE(truck_no,mixer)=?) AND (state IN ('DISPATCHED','ARRIVED') OR (state IS NULL AND returned_at IS NULL)) AND deleted_at IS NULL",
      s.c,
      truck.id,
      truck.truckNo,
    ),
    409,
    "Truck already has an open ticket",
  );
  const batch = recordFor(g, "rmc_batches", b.batchId);
  check(
    batch.pour_id === r.id &&
      (!batch.approval || batch.approval === "APPROVED"),
    422,
    "Choose an approved batch from this pour",
  );
  const quantity_milli = amount(b, "quantity");
  field(
    quantity_milli <= recordFor(g, "rmc_plants", r.plant_id).mixer_milli,
    "quantity",
    "Exceeds the plant mixer size",
  );
  const assigned = (column) =>
    s.one(
      "SELECT SUM(COALESCE(accepted_milli,quantity_milli)) AS n FROM rmc_tickets WHERE company_id=? AND " +
        column +
        "=? AND state<>'REJECTED' AND deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM wf_instances w WHERE w.company_id=rmc_tickets.company_id AND w.doc_type='RMC_TICKET' AND w.doc_id=rmc_tickets.id AND w.status IN ('REJECTED','WITHDRAWN') AND w.deleted_at IS NULL)",
      s.c,
      column === "batch_id" ? batch.id : r.id,
    ).n ?? 0;
  field(
    quantity_milli + assigned("batch_id") <= batch.quantity_milli &&
      quantity_milli + assigned("pour_id") <= r.quantity_milli,
    "quantity",
    "Exceeds remaining volume",
  );
  const number = numberFor(g, "DC", id),
    day = b.day ?? batch.day;
  check(date(day), 422, "Choose a dispatch day");
  const row = {
    project_id: p,
    number,
    source_code: number,
    day,
    owner_id: s.me,
    mixer: truck.truckNo,
    truck_no: truck.truckNo,
    equipment_id: truck.id,
    driver: truck.driver || null,
    plant_id: r.plant_id,
    pour_id: r.id,
    batch_id: batch.id,
    grade: r.grade,
    quantity_milli,
    state: "DISPATCHED",
  };
  s.save("rmc_tickets", row, null, id);
  logEvent(s, { ...row, id }, "DISPATCHED", instant(g.deps));
  s.save("rmc_pours", { production_state: "IN_PROGRESS" }, r);
  return submit(g, id);
}
// A load outside the slump that was asked for, or too late from the plant, is not
// received: it goes back with a reason and a photo.
function fit(g, r, b, at) {
  const pour = r.pour_id && g.s.find("rmc_pours", r.pour_id);
  if (!pour) return;
  const { least, most, minutes: longest } = pourGate.limits(g, pour),
    slump = amount(b, "slump", true),
    made = g.s.one(
      "SELECT min(event_at) at FROM rmc_ticket_events WHERE company_id=? AND ticket_id=? AND kind='DISPATCHED' AND deleted_at IS NULL",
      g.s.c,
      r.id,
    ).at ?? r.departed_at,
    taken = minutes(made, r.unload_start ?? at);
  check(
    least === null || (slump >= least && slump <= most),
    422,
    `The slump is outside ${least / 1000} to ${most / 1000} mm. Reject this load`,
  );
  check(
    !longest || taken <= longest,
    422,
    `${taken} minutes from the plant, ${longest} are allowed. Reject this load`,
  );
}
function receipt(g, r, b, reject) {
  const { actor: a, deps } = g;
  if (reject) field(valid(b.reason), "reason", "Give a reason for rejection");
  const cubes = Number(b.cubes);
  field(/^\d{1,3}$/.test(String(b.cubes)), "cubes", "Enter cubes cast");
  const accepted_milli = reject ? 0 : amount(b, "accepted"),
    rejected_milli = r.quantity_milli - accepted_milli;
  const returned_milli = amount(b, "returned", true),
    wasted_milli = amount(b, "wasted", true);
  field(
    rejected_milli >= 0 && returned_milli + wasted_milli <= rejected_milli,
    "accepted",
    "Check the received, wasted and returned quantities",
  );
  const proof = files({
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      rmc_ticket: (a, id) => ticketFile({ ...deps, receiving: r.id }, a, id),
    },
  });
  check(
    valid(b.ticketPhoto) && valid(b.pourPhoto) && b.ticketPhoto !== b.pourPhoto,
    422,
    "Add both delivery photos",
  );
  for (const [kind, fileId] of [
    ["TICKET", b.ticketPhoto],
    ["POUR", b.pourPhoto],
  ]) {
    const f = proof.get(a, fileId);
    check(
      f.meta.purpose === "DELIVERY" && f.mime.startsWith("image/"),
      422,
      "Choose a delivery photo",
    );
    proof.attach(
      a,
      {
        entityType: "rmc_ticket",
        entityId: r.id,
        fileId,
        kind,
        purpose: "DELIVERY",
      },
      randomUUID(),
    );
  }
  return {
    reason: reject ? b.reason.trim() : null,
    accepted_milli,
    rejected_milli,
    returned_milli,
    wasted_milli,
    cubes,
    slump_milli: amount(b, "slump", true),
    temperature_milli: b.temperature ? amount(b, "temperature", true) : null,
    site_file_id: b.ticketPhoto,
    pour_file_id: b.pourPhoto,
  };
}
const times = {
  DEPARTED: "departed_at",
  ARRIVED: "arrived_at",
  UNLOAD_START: "unload_start",
  UNLOAD_END: "unload_end",
  RECEIVED: "received_at",
  REJECTED: "rejected_at",
  BACK: "returned_at",
};
export function event(g, id, b, kind) {
  const { s, deps } = g,
    r = recordFor(g, "rmc_tickets", id);
  check(Object.hasOwn(times, kind), 422, "Unknown ticket event");
  check(b.version === r.version, 409, "Ticket changed. Compare both versions.");
  const at = b.at ?? instant(deps);
  check(
    typeof at === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(at) &&
      Number.isFinite(Date.parse(at)),
    422,
    "Invalid event time",
  );
  check(
    Date.parse(at) <= Date.parse(instant(deps)) + 300000,
    422,
    "Event time is in the future",
  );
  const prev = s.one(
    "SELECT MAX(event_at) AS at FROM rmc_ticket_events WHERE company_id=? AND ticket_id=? AND deleted_at IS NULL",
    s.c,
    id,
  );
  check(
    !prev.at || Date.parse(at) >= Date.parse(prev.at),
    422,
    "Event precedes the previous step",
  );
  const changes = {};
  function step(key) {
    logEvent(s, r, key, at);
    changes[times[key]] = at;
  }
  const closed = ["RECEIVED", "REJECTED"].includes(r.state);
  check(
    !r[times[kind]] && closed === (kind === "BACK"),
    409,
    "Ticket step already completed or unavailable",
  );
  if (kind === "DEPARTED") {
    check(r.state === "DISPATCHED", 409, "Already departed");
    const w = instance(s, r, "RMC_TICKET");
    check(
      !w || w.status === "APPROVED",
      409,
      "Approve this ticket before departure",
    );
  } else if (kind === "ARRIVED") {
    check(
      r.departed_at && r.state === "DISPATCHED",
      409,
      "Record departure first",
    );
    Object.assign(changes, { state: "ARRIVED", at_site_minutes: 0 });
  } else if (kind === "UNLOAD_START" || kind === "UNLOAD_END") {
    check(
      r.state === "ARRIVED" && (kind !== "UNLOAD_END" || r.unload_start),
      409,
      "Check arrival and unload times",
    );
  } else if (kind !== "BACK") {
    check(r.departed_at, 409, "Record departure first");
    if (kind === "RECEIVED") fit(g, r, b, at);
    if (!r.arrived_at) step("ARRIVED");
    if (kind === "RECEIVED" && !r.unload_start) step("UNLOAD_START");
    if (!r.unload_end && (kind === "RECEIVED" || r.unload_start))
      step("UNLOAD_END");
    Object.assign(changes, receipt(g, r, b, kind === "REJECTED"), {
      state: kind,
      at_site_minutes: minutes(r.arrived_at || at, at),
    });
    s.finish(id);
  }
  step(kind);
  s.save("rmc_tickets", changes, r);
  if (kind === "REJECTED") pourGate.refused(g, s.find("rmc_tickets", id));
  if (kind === "RECEIVED" && r.pour_id) {
    const pour = recordFor(g, "rmc_pours", r.pour_id);
    const total = s.one(
      "SELECT SUM(accepted_milli) AS n FROM rmc_tickets WHERE company_id=? AND pour_id=? AND deleted_at IS NULL",
      s.c,
      r.pour_id,
    ).n;
    s.save(
      "rmc_pours",
      {
        delivered: Math.min(
          (pour.delivered ?? 0) + 1,
          pour.trucks ?? Number.MAX_SAFE_INTEGER,
        ),
        production_state:
          total >= pour.quantity_milli ? "FULFILLED" : "IN_PROGRESS",
      },
      pour,
    );
  }
  return { id, state: changes.state || r.state, version: r.version + 1 };
}
