import {seedPower} from "./rmc-energy.js";
import {seedMaterials} from "./rmc-materials.js";
import { provision } from "../../src/server/modules/iam/provision.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { withRmc } from "../../src/server/modules/rmc/index.js";
import { provisionRmc } from "../../src/server/modules/rmc/provision.js";
import { workflow } from "../../src/server/platform/workflow/service.js";

const day = "2026-12-18";
export function seedRmcRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withRmc({ db, config }),
    flow = workflow(deps);
  const s = store(deps, { companyId: "CLS" });
  return atomic(db, () => {
    for (const [projectId, name, login, pm] of [
      ["LVR-A", "Ravi T", "ravi.t", "ramesh.p"],
      ["NH44-B", "Kiran B", "kiran.b", "venkat.s"],
    ]) {
      const lake = projectId === "LVR-A";
      provision(db, {
        company: "CLS",
        name,
        login,
        role: "BPIC",
        mobile: null,
        projects: [projectId],
        password: config.password,
      });
      const maker = s.person("CLS:" + login),
        api = provisionRmc(deps, maker, projectId);
      const grade = lake ? "M30" : "M35";
      const docId = api.pour(
        lake
          ? {
              code: "SL-11B",
              title: "Slab 11, Tower B",
              grade,
              quantityMilli: 186000,
              pourTime: "06:00",
              day: "2026-12-19",
              ownerId: "CLS:ramesh.p",
            }
          : {
              code: "PC-P7",
              title: "Pile cap P7",
              grade,
              quantityMilli: 142000,
              delivered: 18,
              trucks: 26,
              day,
              ownerId: "CLS:prasad.n",
            },
      );
      if (docId)
        for (const signer of [pm, "mahesh.r"]) {
          const who = s.person("CLS:" + signer);
          const task = flow.protocol(who, { docType: "RMC_POUR", docId });
          flow.transition(
            who,
            task.taskId,
            "act",
            { action: "approve" },
            docId + "-" + signer,
          );
        }
      const pending = lake
        ? ["Columns, level 12", "Lift core, level 12"]
        : ["Pier P7", "Pile cap P8", "Pier P8"];
      pending.forEach((title, i) =>
        api.pour({
          code: "PR-" + (12 + i),
          title,
          grade: lake ? "M40" : "M35",
          day: "2026-12-" + (20 + i),
          quantityMilli: (24 + 4 * i) * 1000,
          ownerId: "CLS:" + pm,
        }),
      );
      // One batch per mixer load. The final load takes the remainder.
      let remaining = lake ? 186000 : 226000;
      for (let i = 0; remaining > 0; i++) {
        const quantityMilli = Math.min(7000, remaining);
        api.batch({
          day,
          code: "B-" + ((lake ? 2310 : 2291) + i),
          grade,
          quantityMilli,
          cementVarianceMilli: i === 0 ? 3400 : !lake && i === 1 ? 2300 : 800,
          limitMilli: 2000,
        });
        remaining -= quantityMilli;
      }
      for (let i = 0; i < (lake ? 3 : 4); i++) {
        const waiting = !lake && i === 0;
        api.ticket({
          code: "DT-" + String((lake ? 412 : 398) + i).padStart(4, "0"),
          mixer: "TM-" + ((lake ? 3 : 6) + i),
          grade,
          quantityMilli: 7000,
          day,
          atSiteMinutes: waiting ? 52 : null,
          ownerId: waiting ? "CLS:srinu.m" : maker.userId,
        });
      }
      const tracked = lake
        ? [
            ["waiting", "SL-11B"],
            ["mixers", "DT-0412"],
            ["waiting", "PR-12"],
          ]
        : [
            ["waiting", "PC-P7"],
            ["concrete", "B-2291"],
            ["mixers", "DT-0398"],
          ];
      for (const [kind, code] of tracked) api.track(kind, code);
      operations(deps, maker, projectId, grade, pm);
      seedMaterials(deps,maker,projectId,day);
      seedPower(deps,maker,projectId);
    }
  });
}

import {
  access,
  documents,
  save,
  needs,
} from "../../src/server/modules/rmc/operations.js";
import { assignMachines, fleet } from "../../src/server/modules/rmc/plan.js";
import { logEvent } from "../../src/server/modules/rmc/delivery.js";

function operations(deps, maker, p, grade, pm) {
  const lake = p === "LVR-A",
    s = store(deps, maker),
    flow = workflow(deps),
    prefix = s.c + ":" + p + ":rmc:";
  if (s.find("rmc_plants", prefix + "plants")) return;
  provision(deps.db, {
    company: s.c,
    name: "Deepa S",
    login: "deepa.s",
    mobile: null,
    role: "QCE",
    projects: [p],
    password: deps.config.password,
  });
  function approved(key, fields, suffix = "") {
    const request = key === "requisitions",
      id = prefix + key + suffix;
    const actor = request
      ? s.person(lake ? "CLS:kiran.j" : "CLS:gopal.k")
      : maker;
    save(
      access(deps, actor, key, p, documents[key][2]),
      { ...fields, submit: true },
      id,
    );
    for (const signer of request
      ? ["deepa.s", pm, "gopal.r"]
      : [pm, "mahesh.r"]) {
      const user = s.person("CLS:" + signer),
        task = flow.protocol(user, { docType: documents[key][1], docId: id });
      flow.transition(
        user,
        task.taskId,
        "act",
        { action: "approve" },
        id + "-" + signer,
      );
    }
    return id;
  }
  const plantId = approved("plants", {
    name: lake ? "Lakeview · Yard 1" : "NH-44 · East yard",
    mixer: "7",
    output: lake ? "60" : "90",
  });
  const mix = {};
  for (const m of lake ? ["M30", "M40"] : ["M35", "M30"]) {
    mix[m] = approved(
      "mix-designs",
      {
        grade: m,
        cement: m === "M30" ? "350" : m === "M35" ? "380" : "420",
        stone20: "680",
        stone10: "420",
        sand: "760",
        admixture: "3.5",
      },
      m,
    );
    approved(
      "transfer-rates",
      { day: "2026-12-01", grade: m, rate: m === "M30" ? "4800" : "5250" },
      m,
    );
  }
  if (lake) {
    const pump = s.find("plant_profiles", s.c + ":" + p + ":machine:CP-1");
    s.save("plant_profiles", { capacity: "60 m³/h" }, pump);
  }
  const mixerTags = lake
    ? ["04", "10", "11", "12"]
    : ["05", "10", "11", "12", "13"];
  for (const [i, tag] of [...mixerTags, ...(lake ? [] : ["14"])].entries()) {
    const m = s.one(
      "SELECT * FROM plant_machines WHERE company_id=? AND project_id=? AND site_tag=?",
      s.c,
      p,
      "EQ-" + tag,
    );
    const pump = i === mixerTags.length,
      name = pump ? "Concrete pump" : "Transit mixer";
    s.save(
      "plant_machines",
      {
        name,
        fleet_no: pump
          ? "CP-2"
          : "TM-" +
            (i === mixerTags.length - 1
              ? lake
                ? 10
                : 11
              : (lake ? 3 : 6) + i),
      },
      m,
    );
    s.save(
      "plant_machine_units",
      { class_item_id: s.c + ":ITM-0" + (lake ? 3505 : pump ? 5986 : 5985) },
      s.find("plant_machine_units", m.id),
    );
    s.save(
      "plant_profiles",
      { category: name, capacity: pump ? "60 m³/h" : "7 m³" },
      s.find("plant_profiles", m.id),
    );
  }
  const g = access(deps, maker, "requisitions", p);
  const siteId = s.one(
    "SELECT id FROM proj_sites WHERE company_id=? AND project_id=?",
    s.c,
    p,
  ).id;
  const rows = (table) =>
    s.all(
      "SELECT * FROM " +
        table +
        " WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY source_code",
      s.c,
      p,
    );
  const connect = {
    plant_id: plantId,
    site_id: siteId,
    placement: "Pump",
    slump_milli: 110000,
  };
  const ids = fleet(g, { project_id: p, day, id: "new" }).map((m) => m.id);
  const pick = (r) => assignMachines(g, r, ids);
  for (const r of rows("rmc_pours")) {
    const active = r.source_code === "PC-P7";
    s.save(
      "rmc_pours",
      {
        ...connect,
        mix_id: mix[r.grade],
        pour_time: r.pour_time || "09:30",
        production_state: active ? "IN_PROGRESS" : "PENDING",
        equipment_id: active ? pick(r) : null,
        slot: active ? "08:30" : null,
      },
      r,
    );
  }
  const request = {
    plantId,
    siteId,
    placement: "Pump",
    slump: "110",
    time: "08:00",
    quantity: "36",
    day: "2026-12-30",
    location: lake ? "Podium · East ramp" : "Approach slab · East",
    mixId: mix.M30,
  };
  const planned = approved("requisitions", request);
  const next = s.find("rmc_pours", planned);
  s.save("rmc_pours", { equipment_id: pick(next) }, next);
  const pourId = lake
    ? approved(
        "requisitions",
        { ...request, day, quantity: "186", location: "Raft · Block A" },
        "raft",
      )
    : rows("rmc_pours").find((r) => r.source_code === "PC-P7").id;
  if (lake) {
    const r = s.find("rmc_pours", pourId);
    s.save(
      "rmc_pours",
      { equipment_id: pick(r), production_state: "IN_PROGRESS", slot: "08:00" },
      r,
    );
  }
  const batches = rows("rmc_batches");
  for (const [i, r] of batches.entries()) {
    const actual = needs(
      s.find("rmc_mix_designs", mix[r.grade]),
      r.quantity_milli,
    );
    actual.cement += Math.round(
      (actual.cement * r.cement_variance_milli) / 100000,
    );
    s.save(
      "rmc_batches",
      {
        plant_id: plantId,
        pour_id: pourId,
        mix_id: mix[r.grade],
        actual_json: JSON.stringify(actual),
        material_milli: Object.values(actual).reduce((n, v) => n + v, 0),
        cost_paise:
          i === batches.length - 1
            ? null
            : Math.round(((lake ? 412000 : 445000) * r.quantity_milli) / 1000),
      },
      r,
    );
  }
  const machines = fleet(g, s.find("rmc_pours", pourId));
  for (const [i, r] of rows("rmc_tickets").entries()) {
    const m = machines.find((m) => m.truckNo === r.mixer);
    const onSite = !lake && i === 0,
      pouring = i === 1,
      left = i !== 2;
    const at = (time) => day + "T" + time + ":00.000Z";
    const times = {
      DISPATCHED: at("04:50"),
      DEPARTED: left ? at("05:00") : null,
      ARRIVED: onSite ? at("05:38") : pouring ? at("06:05") : null,
      UNLOAD_START: pouring ? at("06:20") : null,
    };
    for (const [k, t] of Object.entries(times)) if (t) logEvent(s, r, k, t);
    s.save(
      "rmc_tickets",
      {
        plant_id: plantId,
        pour_id: pourId,
        batch_id: batches[i].id,
        equipment_id: m.id,
        truck_no: m.truckNo,
        driver: m.driver,
        state: times.ARRIVED ? "ARRIVED" : "DISPATCHED",
        departed_at: times.DEPARTED,
        arrived_at: times.ARRIVED,
        unload_start: times.UNLOAD_START,
        at_site_minutes: pouring ? 25 : r.at_site_minutes,
      },
      r,
    );
  }
}
