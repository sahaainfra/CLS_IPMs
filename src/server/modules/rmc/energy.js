import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { isEnabled } from "../core/flags.js";
import { date } from "../hr/validators.js";
import { check, valid } from "../eng/validators.js";
import { store, instant, today } from "../updates/store.js";
import { enabled, approved, amount, access } from "./operations.js";
import { libraryEnabled, publishRate } from "../est/library.js";

export const powerFlag = (d, c) =>
  isEnabled(d.db, "ff.hse.p1905", d.config.mode, c) && enabled(d, c, "plants");
export const sum = (a, key) => a.reduce((n, r) => n + (r[key] ?? 0), 0);
export const unitCost = (paise, volume) =>
  volume ? Math.round((paise * 1000) / volume) : null;
export const monthOK = (m) => typeof m === "string" && date(m + "-01");
export function range(month) {
  check(monthOK(month), 422, "Choose a month");
  return {
    from: month + "-01",
    to: new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
      .toISOString()
      .slice(0, 10),
  };
}
export function plants(g, id) {
  if (id != null) approved(g, "plants", id);
  return g.projects
    .flatMap(({ code }) =>
      g.s.all(
        `SELECT p.id,p.name,p.project_id AS projectId,x.code,x.region,x.site_id AS siteId,x.dg_id AS dgId,x.dg_kva_milli AS kva,x.load_pct_milli AS load
 FROM rmc_plants p JOIN wf_instances w ON w.company_id=p.company_id AND w.project_id=p.project_id AND w.doc_id=p.id AND w.doc_type='RMC_PLANT' AND w.status='APPROVED' AND w.deleted_at IS NULL
 LEFT JOIN rmc_plant_settings x ON x.company_id=p.company_id AND x.plant_id=p.id AND x.deleted_at IS NULL
 WHERE p.company_id=? AND p.project_id=? AND p.deleted_at IS NULL ORDER BY p.name`,
        g.s.c,
        code,
      ),
    )
    .filter((p) => !id || p.id === id)
    .map((p) => ({ ...p, code: p.code || p.name }));
}
export function chosen(g, id) {
  check(valid(id), 422, "Choose a plant");
  const p = plants(g, id)[0];
  check(p, 404, "Plant unavailable");
  return p;
}
export function meterRule(deps, actor, id) {
  const s = store(deps, actor),
    r = s.find("hse_esg_readings", id);
  if (!r || !powerFlag(deps, s.c) || !enabled(deps, s.c, "cost-report"))
    return null;
  const projectId = r.project_id;
  return {
    projectId,
    purpose: "METER",
    name: r.meter_kind + " · " + r.day,
    link: "/rmc/power-staff?project=" + projectId,
    canView: can(actor, "rmc.cost.view", { projectId }),
    canAttach: deps.attachingMeter === id && r.created_by === s.me,
    canRemove: false,
    attachmentKinds: ["PROOF"],
  };
}
export function saveReading(g, b, key) {
  const { s, deps, actor } = g,
    p = chosen(g, b.plantId);
  check(powerFlag(deps, s.c), 404, "Meter disabled");
  const { day, meterKind, fileId, reason } = b;
  check(
    ["GRID", "DG"].includes(meterKind) &&
      date(day) &&
      valid(fileId) &&
      (!b.metric || b.metric === "ELECTRICITY"),
    422,
    "Check the meter, date and photo",
  );
  const meter = amount(
      {
        ...b,
        meterValue:
          typeof b.meterValue === "number"
            ? String(b.meterValue)
            : b.meterValue,
      },
      "meterValue",
      true,
    ),
    changed = b.changed === true;
  check(
    (b.changed === undefined || typeof b.changed === "boolean") &&
      (!b.siteId || !p.siteId || p.siteId === b.siteId),
    422,
    "Check the site and meter change",
  );
  check(!changed || valid(reason), 422, "Give a reason for changing the meter");
  const old = s.one(
    "SELECT * FROM hse_esg_readings WHERE company_id=? AND project_id=? AND plant_id=? AND meter_kind=? AND deleted_at IS NULL ORDER BY day DESC,created_at DESC,version DESC LIMIT 1",
    s.c,
    p.projectId,
    p.id,
    meterKind,
  );
  check(!old || day >= old.day, 422, "Reading predates the last reading");
  check(
    !s.one(
      "SELECT id FROM rmc_cost_periods WHERE company_id=? AND plant_id=? AND month=? AND state='CLOSED'",
      s.c,
      p.id,
      day.slice(0, 7),
    ),
    409,
    "Cost period closed",
  );
  check(
    !old || changed || meter >= old.meter_value,
    422,
    "Reading is lower than the previous reading",
  );
  const site = p.siteId || b.siteId;
  check(
    site && s.find("proj_sites", site)?.project_id === p.projectId,
    422,
    "Choose the plant site",
  );
  const f = files(deps).get(actor, fileId);
  check(
    f.meta.purpose === "METER" &&
      f.mime.startsWith("image/") &&
      s.find("core_files", fileId)?.project_id === p.projectId,
    422,
    "Choose this project's meter photo",
  );
  check(
    !s.one("SELECT id FROM hse_esg_readings WHERE file_id=?", fileId),
    409,
    "Photo already used",
  );
  const kwhMilli = old && !changed ? meter - old.meter_value : 0;
  const id = s.save("hse_esg_readings", {
    project_id: p.projectId,
    plant_id: p.id,
    site_id: site,
    day,
    meter_kind: meterKind,
    metric: "ELECTRICITY",
    meter_value: meter,
    file_id: fileId,
    kwh_milli: kwhMilli,
    changed: +changed,
    reason: changed ? reason.trim() : null,
  });
  const attach = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      rmc_meter: (a, id) => meterRule({ ...deps, attachingMeter: id }, a, id),
    },
  };
  files(attach).attach(
    actor,
    {
      entityType: "rmc_meter",
      entityId: id,
      fileId,
      kind: "PROOF",
      purpose: "METER",
    },
    key,
  );
  return {
    id,
    kwhMilli,
    kwh: kwhMilli / 1000,
    meterValue: meter / 1000,
    day,
    fileId,
  };
}
export function parameter(s, p, code, fallback) {
  const v = s.one(
    "SELECT setting_value AS v FROM core_parameters WHERE company_id=? AND project_id=? AND code=? AND state='Live' AND deleted_at IS NULL",
    s.c,
    p.projectId,
    code,
  )?.v;
  return v != null && Number.isFinite(+v) && +v >= 0 ? +v : fallback;
}
export function loads(s, p, from, to) {
  return s.all(
    "SELECT * FROM rmc_batches WHERE company_id=? AND project_id=? AND plant_id=? AND day BETWEEN ? AND ? AND COALESCE(approval,'APPROVED')='APPROVED' AND deleted_at IS NULL ORDER BY day,source_code",
    s.c,
    p.projectId,
    p.id,
    from,
    to,
  );
}
export function power(g, p, from, to, volume) {
  const { s } = g;
  check(powerFlag(g.deps, s.c), 404, "Meter disabled");
  const rows = s.all(
    "SELECT id,day,meter_kind AS kind,meter_value AS meterMilli,kwh_milli AS kwhMilli,file_id AS fileId,changed,reason FROM hse_esg_readings WHERE company_id=? AND plant_id=? AND project_id=? AND day BETWEEN ? AND ? AND deleted_at IS NULL ORDER BY day DESC,created_at DESC",
    s.c,
    p.id,
    p.projectId,
    from,
    to,
  );
  const gridMilli = sum(
      rows.filter((r) => r.kind === "GRID"),
      "kwhMilli",
    ),
    dg = rows.filter((r) => r.kind === "DG");
  // Prefer approved fleet logs. Imported hours cover days without a fleet log.
  const hours = p.dgId
    ? s.one(
        `WITH logged AS (
 SELECT e.day,SUM(e.closing_milli-e.opening_milli) AS duration FROM plant_entries e
 JOIN wf_instances w ON w.company_id=e.company_id AND w.project_id=e.project_id AND w.doc_id=e.id AND w.doc_type IN ('PLANT_LOG','PLANT_ENTRY') AND w.status='APPROVED' AND w.deleted_at IS NULL
 WHERE e.company_id=? AND e.project_id=? AND e.machine_id=? AND e.kind='logs' AND e.day BETWEEN ? AND ? AND e.deleted_at IS NULL GROUP BY e.day
 ) SELECT SUM(duration) AS hours FROM (
 SELECT duration FROM logged UNION ALL
 SELECT hours_milli FROM rmc_machine_hours WHERE company_id=? AND project_id=? AND plant_id=? AND machine_id=? AND kind='DGS' AND day BETWEEN ? AND ? AND day NOT IN (SELECT day FROM logged) AND deleted_at IS NULL
 ) AS readings`,
        s.c,
        p.projectId,
        p.dgId,
        from,
        to,
        s.c,
        p.projectId,
        p.id,
        p.dgId,
        from,
        to,
      ).hours
    : 0;
  const estimated = !!hours && !dg.length;
  const dgMilli = estimated
    ? Math.round((hours * p.kva * p.load) / 100000000)
    : sum(dg, "kwhMilli");
  const kwhMilli = gridMilli + dgMilli;
  const ratePaise = parameter(s, p, "rmc.cost.power_rate_paise", null),
    share = parameter(s, p, "rmc.cost.power_share_pct", 100);
  return {
    rows,
    gridMilli,
    dgMilli,
    estimated,
    kwhMilli,
    kwh: kwhMilli / 1000,
    volumeMilli: volume,
    perM3: volume ? Math.round((kwhMilli * 1000) / volume) / 1000 : null,
    ratePaise,
    share,
    amountPaise:
      ratePaise == null
        ? null
        : Math.round((kwhMilli * ratePaise * share) / 100000),
  };
}
export function staff(g, p, month) {
  return visibleStaff(g, p, staffCosts(g, p, month));
}
function visibleStaff(g, p, people) {
  if (can(g.actor, "pay.salary.view", { projectId: p.projectId }))
    return people;
  return {
    month: people.month,
    rows: people.rows.map(({ id, name, role, source }) => ({
      id,
      name,
      role,
      source,
    })),
  };
}
// Keep calculation and frozen snapshots complete. Project the result only on reads.
export function visibleCost(g, data) {
  const p = data.plant;
  if (can(g.actor, "pay.salary.view", { projectId: p.projectId })) return data;
  function combine(values) {
    const { staff, ...rest } = values;
    return { ...rest, other: rest.other + staff };
  }
  const result = {
    ...data,
    people: visibleStaff(g, p, data.people),
    lines: data.lines.filter((l) => l.kind !== "LABOUR"),
    rows: data.rows.map((r) => ({
      ...r,
      split: combine(r.split),
      perM3: combine(r.perM3),
    })),
  };
  delete result.staffPerM3;
  return result;
}
function staffCosts(g, p, month) {
  const { from, to } = range(month),
    { s } = g;
  const rows = s
    .all(
      `SELECT h.id,h.name,e.role,e.from_day AS starts,e.to_day AS ends FROM hr_employee_plants e JOIN hr_people h ON h.id=e.employee_id AND h.company_id=e.company_id AND h.deleted_at IS NULL WHERE e.company_id=? AND e.project_id=? AND e.plant_id=? AND e.from_day<=? AND (e.to_day IS NULL OR e.to_day>=?) AND e.deleted_at IS NULL ORDER BY e.role,h.name`,
      s.c,
      p.projectId,
      p.id,
      to,
      from,
    )
    .map((r) => {
      const pay = s.one(
        `SELECT SUM(l.gross+l.employer_pf+l.employer_esi+l.employer_other) AS amount FROM pay_lines l JOIN pay_runs u ON u.id=l.run_id AND u.company_id=l.company_id WHERE u.company_id=? AND u.project_id=? AND l.person_id=? AND u.period=? AND u.deleted_at IS NULL AND l.deleted_at IS NULL`,
        s.c,
        p.projectId,
        r.id,
        month,
      ).amount;
      const fallback = s.one(
        "SELECT SUM(l.amount_paise) AS amount FROM rmc_cost_lines l JOIN rmc_cost_periods c ON c.id=l.period_id WHERE c.company_id=? AND c.plant_id=? AND c.month=? AND l.kind='LABOUR' AND l.employee_id=? AND l.deleted_at IS NULL AND c.deleted_at IS NULL",
        s.c,
        p.id,
        month,
        r.id,
      ).amount;
      return {
        ...r,
        amountPaise: pay ?? fallback,
        source:
          pay != null ? "Payroll" : fallback != null ? "LABOUR" : "Pending",
      };
    });
  return { rows, amountPaise: sum(rows, "amountPaise"), month };
}

export function periodRow(s, p, month) {
  return s.one(
    "SELECT * FROM rmc_cost_periods WHERE company_id=? AND plant_id=? AND project_id=? AND month=? AND deleted_at IS NULL",
    s.c,
    p.id,
    p.projectId,
    month,
  );
}
function allocations(total, grades, volume) {
  let used = 0,
    done = 0;
  return grades.map((r) => {
    used += r.volumeMilli;
    const end = Math.round((total * used) / volume),
      amount = end - done;
    done = end;
    return amount;
  });
}
export function costing(g, p, month) {
  const { from, to } = range(month),
    { s } = g;
  const period = periodRow(s, p, month);
  if (period?.state === "CLOSED")
    return {
      ...JSON.parse(period.snapshot),
      state: "CLOSED",
      version: period.version,
      closedAt: period.closed_at,
    };
  const lines = period
    ? s.all(
        "SELECT * FROM rmc_cost_lines WHERE company_id=? AND period_id=? AND deleted_at IS NULL ORDER BY id",
        s.c,
        period.id,
      )
    : [];
  const materials = loads(s, p, from, to).map((b) => ({
    grade: b.grade,
    volume_milli: b.quantity_milli,
    amount_paise: b.cost_paise,
  }));
  if (!materials.length)
    materials.push(...lines.filter((l) => l.kind === "MATERIAL"));
  const grades = [...new Set(materials.map((l) => l.grade))]
    .sort()
    .map((grade) => {
      const group = materials.filter((l) => l.grade === grade);
      return {
        grade,
        volumeMilli: sum(group, "volume_milli"),
        material: sum(group, "amount_paise"),
        missing: group.filter((l) => l.amount_paise == null).length,
      };
    });
  const volumeMilli = sum(grades, "volumeMilli");
  const energy = power(g, p, from, to, volumeMilli),
    people = staffCosts(g, p, month);
  const subtotal = (...kinds) =>
    sum(
      lines.filter((l) => kinds.includes(l.kind)),
      "amount_paise",
    );
  const shared = {
    power:
      energy.rows.length || energy.estimated
        ? (energy.amountPaise ?? subtotal("POWER"))
        : subtotal("POWER"),
    staff: people.rows.length ? people.amountPaise : subtotal("LABOUR"),
    machines: subtotal("FUEL", "MAINTENANCE", "DEPRECIATION"),
    other: subtotal("OVERHEAD"),
  };
  const parts = Object.fromEntries(
    Object.entries(shared).map(([k, v]) => [
      k,
      allocations(v, grades, volumeMilli),
    ]),
  );
  const incomplete =
    (!people.rows.length && !lines.some((l) => l.kind === "LABOUR")) ||
    (!energy.rows.length &&
      !energy.estimated &&
      !lines.some((l) => l.kind === "POWER")) ||
    people.rows.some((r) => r.amountPaise == null) ||
    (energy.amountPaise == null && !lines.some((l) => l.kind === "POWER"));
  const rows = grades.map((r, i) => {
    const split = {
      material: r.material,
      ...Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v[i]])),
    };
    const amountPaise = Object.values(split).reduce((n, v) => n + v, 0);
    const ratePaise = unitCost(amountPaise, r.volumeMilli);
    const perM3 = Object.fromEntries(
      Object.entries(split).map(([k, v]) => [k, unitCost(v, r.volumeMilli)]),
    );
    perM3.other += ratePaise - Object.values(perM3).reduce((n, v) => n + v, 0);
    return {
      ...r,
      projectId: p.projectId,
      plantId: p.id,
      month,
      amountPaise,
      split,
      ratePaise,
      perM3,
      provisional: !!r.missing || incomplete,
    };
  });
  return {
    plant: p,
    month,
    volumeMilli,
    rows,
    energy,
    people,
    lines,
    staffPerM3: unitCost(shared.staff, volumeMilli),
    state: "OPEN",
    version: period?.version || 0,
    amountPaise: sum(rows, "amountPaise"),
  };
}
export function periodAction(g, b, action) {
  const p = chosen(g, b.plantId),
    { s } = g;
  range(b.month);
  const old = periodRow(s, p, b.month);
  const base = { plant_id: p.id, project_id: p.projectId, month: b.month };
  if (action === "collect") {
    if (!old) s.save("rmc_cost_periods", { ...base, state: "OPEN" });
  } else {
    check(old && old.version === b.version, 409, "Refresh the cost period");
    if (action === "lines") {
      check(old.state === "OPEN", 409, "Period closed");
      const { kind, source, employeeId } = b;
      check(
        [
          "LABOUR",
          "MAINTENANCE",
          "FUEL",
          "OVERHEAD",
          "DEPRECIATION",
          "POWER",
          "MATERIAL",
        ].includes(kind) && valid(source),
        422,
        "Choose a cost category and source",
      );
      const line = {
        project_id: p.projectId,
        period_id: old.id,
        kind,
        source: source.trim(),
        amount_paise: amount(b, "amount", true, 100),
      };
      if (kind === "LABOUR") {
        const people = staffCosts(g, p, b.month).rows;
        if (people.length || employeeId) {
          const person = people.find((r) => r.id === employeeId);
          check(
            person && person.source !== "Payroll",
            422,
            "Use a linked employee without a payroll line",
          );
          line.employee_id = person.id;
        }
      }
      if (kind === "MATERIAL") {
        const { from, to } = range(b.month);
        check(
          !loads(s, p, from, to).length && /^M[1-9][0-9]$/.test(b.grade),
          422,
          "Use batch costs when production exists",
        );
        line.grade = b.grade;
        line.volume_milli = amount(b, "quantity");
      }
      if (kind === "POWER") {
        const { from, to } = range(b.month),
          e = power(g, p, from, to, 0);
        check(
          e.amountPaise == null || (!e.rows.length && !e.estimated),
          422,
          "Power already collected from meters",
        );
      }
      s.save("rmc_cost_lines", line);
      s.save("rmc_cost_periods", { state: "OPEN" }, old);
    } else if (action === "reopen") {
      check(
        old.state === "CLOSED" && valid(b.reason),
        422,
        "Explain why the period is being reopened",
      );
      s.save(
        "rmc_cost_periods",
        { state: "OPEN", reason: b.reason, snapshot: null, closed_at: null },
        old,
      );
    } else {
      check(old.state === "OPEN", 409, "Period closed");
      const data = costing(g, p, b.month);
      check(
        data.rows.length &&
          data.rows.every((r) => !r.provisional && r.ratePaise > 0),
        422,
        "Complete the batch and cost lines first",
      );
      s.save(
        "rmc_cost_periods",
        {
          state: "CLOSED",
          snapshot: JSON.stringify(data),
          closed_at: instant(g.deps),
        },
        old,
      );
    }
  }
  return visibleCost(g, costing(g, p, b.month));
}
function publish(s, data) {
  const { plant: p, month } = data;
  check(
    data.state === "CLOSED",
    409,
    "Close the cost period before sending rates",
  );
  const rows = data.rows.filter((r) => ["M30", "M35", "M40"].includes(r.grade));
  check(
    rows.length && rows.every((r) => !r.provisional && r.ratePaise > 0),
    422,
    "No complete concrete rates",
  );
  return {
    rows: rows.map((r) => ({
      ...r,
      id: publishRate(s, p.projectId, {
        code: p.code + "-" + r.grade,
        name: "Concrete " + r.grade + " from own plant " + p.code,
        month,
        grade: r.grade,
        unit: "m³",
        plantId: p.id,
        region: p.region || p.projectId,
        sourceKind: "PLANT",
        source:
          "Plant cost period " +
          new Date(month + "-01").toLocaleDateString("en-GB", {
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }),
        ratePaise: r.ratePaise,
      }),
    })),
  };
}
export function sendPlant(g, b) {
  check(
    libraryEnabled(g.deps, g.s.c) &&
      can(g.actor, "est.rate.view", { projectId: g.p }),
    403,
    "Rate library unavailable",
  );
  return publish(g.s, costing(g, chosen(g, b.plantId), b.month));
}
export function monthlyPlantRates(deps, s, month) {
  if (
    !libraryEnabled(deps, s.c) ||
    !enabled(deps, s.c, "cost-report") ||
    !powerFlag(deps, s.c)
  )
    return;
  for (const row of s.all(
    "SELECT snapshot FROM rmc_cost_periods WHERE company_id=? AND month=? AND state='CLOSED' AND deleted_at IS NULL",
    s.c,
    month,
  )) {
    const data = JSON.parse(row.snapshot);
    if (data.rows.some((r) => ["M30", "M35", "M40"].includes(r.grade)))
      publish(s, { ...data, state: "CLOSED" });
  }
}
export function costView(g, q) {
  const all = plants(g, q.plantId),
    p = all[0];
  const month =
    q.month ??
    (g.deps.config.demo
      ? g.s.one(
          "SELECT MAX(month) AS m FROM rmc_cost_periods WHERE company_id=? AND plant_id=?",
          g.s.c,
          p?.id ?? null,
        ).m
      : null) ??
    today(g.deps).slice(0, 7);
  range(month);
  const choices = q.plantId ? plants(g) : all;
  if (!p) return { plants: choices, rows: [], month };
  const data = visibleCost(g, costing(g, p, month));
  const may = (k) => can(g.actor, k, { projectId: p.projectId });
  return {
    ...data,
    plants: choices,
    sites: g.s.all(
      "SELECT id,name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      g.s.c,
      p.projectId,
    ),
    canReadMeter: powerFlag(g.deps, g.s.c),
    canWrite: may("rmc.cost.create") && may("core.file.attach"),
    canSend: may("est.rate.view") && libraryEnabled(g.deps, g.s.c),
    closedMonths: g.s
      .all(
        "SELECT month FROM rmc_cost_periods WHERE company_id=? AND plant_id=? AND state='CLOSED' AND deleted_at IS NULL ORDER BY month DESC",
        g.s.c,
        p.id,
      )
      .map((r) => r.month),
  };
}
