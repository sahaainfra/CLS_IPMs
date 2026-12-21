import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { store } from "../updates/store.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { plantEnabled, plantView, projectRegister } from "./service.js";
const kinds = {
  repair: ["MNT", "Checked"],
  shift: ["LOG", "Checked"],
  insurance: ["MNT", "Reported"],
  fitness: ["MNT", "Reported"],
  fuel: ["FUEL", "Checked"],
  rent: ["LOG", "Certified"],
};

// Internal fleet import. The caller owns one transaction including number allocation and approval.
export function provisionFleet(deps, actor, projectId) {
  const { db } = deps,
    s = store(deps, actor);
  check(db.isTransaction, 409, "Fleet import requires a transaction");
  check(plantEnabled(deps, actor), 404, "Machinery unavailable");
  check(
    can(actor, "plant.machine.create", { projectId }) &&
      can(actor, "plant.log.create", { projectId }),
    403,
    "Fleet import denied",
  );
  const companyId = actor.companyId;
  ensureSeries(db, {
    companyId,
    series: "machine:EQ",
    createPermission: "plant.machine.create",
    userId: actor.userId,
  });
  const issue = (series, requestKey) =>
    issueNumber(db, { companyId, projectId, actor, series, requestKey });
  function machine({ tag, name, prefix = "EQ", hired = false, working }) {
    check(
      valid(tag) &&
        valid(name) &&
        typeof hired === "boolean" &&
        typeof working === "boolean",
      422,
      "Invalid machine",
    );
    const id = [companyId, projectId, "machine", tag].join(":");
    if (!s.find("plant_machines", id))
      s.save(
        "plant_machines",
        {
          project_id: projectId,
          site_tag: tag,
          fleet_no: tag,
          name,
          hired: +hired,
          working: +working,
          on_site: 1,
          code: issue("machine:" + prefix, id),
        },
        null,
        id,
      );
    return id;
  }
  function record(
    machineId,
    {
      kind,
      due,
      ownerId,
      fault,
      meterMilli,
      litresMilli,
      limitMilli,
      rentalDays,
    },
  ) {
    const asset = s.find("plant_machines", machineId);
    check(
      asset?.project_id === projectId &&
        Object.hasOwn(kinds, kind) &&
        date(due),
      422,
      "Check machine, record type and due date",
    );
    const id = [machineId, kind, due].join(":");
    if (s.find("plant_records", id)) return;
    const [series, step] = kinds[kind];
    if (ownerId)
      check(
        can(s.person(ownerId), plantView, { projectId }),
        422,
        "Invalid machinery owner",
      );
    const fields = {
      project_id: projectId,
      machine_id: machineId,
      kind,
      due_on: due,
      owner_id: ownerId ?? null,
      step: ownerId ? step : null,
    };
    if (kind === "repair") {
      check(
        valid(fault) && !asset.working,
        422,
        "Check fault and operating status",
      );
      fields.fault = fault;
    } else if (kind === "shift") {
      check(
        Number.isSafeInteger(meterMilli) && meterMilli >= 0,
        422,
        "Invalid meter reading",
      );
      fields.meter_milli = meterMilli;
    } else if (kind === "fuel") {
      check(
        Number.isSafeInteger(litresMilli) &&
          Number.isSafeInteger(limitMilli) &&
          limitMilli > 0 &&
          litresMilli >= 0 &&
          (!ownerId || litresMilli > limitMilli),
        422,
        "Check consumption and limit",
      );
      fields.litres_per_hour_milli = litresMilli;
      fields.limit_milli = limitMilli;
    } else if (kind === "rent") {
      check(
        asset.hired &&
          Number.isInteger(rentalDays) &&
          rentalDays > 0 &&
          rentalDays <= new Date(due).getUTCDate(),
        422,
        "Check hire and days",
      );
      fields.rental_days = rentalDays;
    }
    const number = issue(series, id);
    s.save("plant_records", { ...fields, number }, null, id);
    if (ownerId)
      workflow(deps).submit(
        actor,
        {
          docType: "PLANT_RECORD",
          docId: id,
          projectId,
          docNo: number,
          amount: 0,
        },
        id,
      );
  }
  return { machine, record };
}

// Replaying a fleet import also upgrades existing 073 installations.
export function publishFleet(deps, actor, projectId, throughOn, totals) {
  const s = store(deps, actor);
  check(
    deps.db.isTransaction && can(actor, "plant.log.create", { projectId }),
    403,
    "Log import denied",
  );
  check(date(throughOn), 422, "Invalid week");
  for (const [category, running, available] of totals) {
    check(
      valid(category) &&
        Number.isSafeInteger(running) &&
        Number.isSafeInteger(available) &&
        running >= 0 &&
        running <= available &&
        available > 0,
      422,
      "Invalid machine use",
    );
    const id = [s.c, projectId, throughOn, category].join(":");
    if (!s.find("plant_weekly_use", id))
      s.save(
        "plant_weekly_use",
        {
          project_id: projectId,
          through_on: throughOn,
          category,
          running_minutes: running,
          available_minutes: available,
        },
        null,
        id,
      );
  }
  const { rows } = projectRegister(deps, s, { code: projectId });
  for (const job of rows) {
    if (["APPROVED", "REJECTED", "WITHDRAWN"].includes(job.approval)) continue;
    const { owner_id } = s.find("plant_records", job.id);
    s.assign(
      job.id,
      owner_id,
      projectId,
      "plant",
      job.title,
      job.reference,
      job.due,
      job.link,
      plantView,
    );
  }
}
