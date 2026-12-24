import { catalog } from "./reportCatalog.js";
import { createHash } from "node:crypto";
import { materials } from "../../../shared/rmcPages.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today, offset } from "../updates/store.js";
import { access, enabled, instance } from "./operations.js";
import {
  plants,
  loads,
  power,
  powerFlag,
  costing,
  visibleCost,
  range,
  sum,
} from "./energy.js";
import { reconcile } from "./reconcile.js";
import { trips } from "./delivery.js";
import { todayIST } from "../../../shared/today.js";

const units = (v) => (v == null ? null : v / 1000);
const rupees = (v) => (v == null ? null : v / 100);
const monthly = ["staff", "cost", "close"];
function rowsFor(g, p, key, from, to) {
  const { s } = g;
  const dated = (table, extra = "") =>
    s.all(
      "SELECT * FROM " +
        table +
        " WHERE company_id=? AND project_id=? AND plant_id=? AND day BETWEEN ? AND ? AND deleted_at IS NULL " +
        extra +
        " ORDER BY day,id",
      s.c,
      p.projectId,
      p.id,
      from,
      to,
    );
  const source = (r, type) => {
    const w = instance(s, r, type);
    return {
      state: w?.status || "Draft",
      single:
        w?.status === "APPROVED" &&
        (type !== "RMC_BATCH" ||
          (can(g.actor, "rmc.cost.view", { projectId: p.projectId }) &&
            enabled(g.deps, s.c, "costing")))
          ? { docId: r.id, docType: w.doc_type, projectId: r.project_id }
          : undefined,
    };
  };
  const batches = loads(s, p, from, to),
    volume = sum(batches, "quantity_milli");
  if (["requests", "production"].includes(key)) {
    const pours = dated("rmc_pours");
    if (key === "production")
      for (const b of batches)
        if (b.pour_id && !pours.some((r) => r.id === b.pour_id)) {
          const pour = s.find("rmc_pours", b.pour_id);
          if (pour?.plant_id === p.id && pour.project_id === p.projectId)
            pours.push(pour);
        }
    return pours.flatMap((r) => {
      const status = source(r, "RMC_REQUISITION"),
        made = sum(
          batches.filter((b) => b.pour_id === r.id),
          "quantity_milli",
        );
      if (key === "production" && !made && !status.single) return [];
      return [
        {
          ...status,
          day: r.day,
          ref: r.source_code,
          description: r.title,
          grade: r.grade,
          requested: units(r.quantity_milli),
          made: units(made),
          balance: units(r.quantity_milli - made),
          state: key === "production" ? r.production_state : status.state,
        },
      ];
    });
  }
  if (key === "batches" || key === "weights") {
    const values = batches.map((b) => {
      const weights = JSON.parse(b.actual_json || "{}");
      return {
        ...source(b, "RMC_BATCH"),
        day: b.day,
        ref: b.source_code,
        grade: b.grade,
        made: units(b.quantity_milli),
        ...Object.fromEntries(
          Object.keys(materials).map((k) => [k, units(weights[k])]),
        ),
      };
    });
    if (key === "batches") return values;
    return [...new Set(values.map((b) => b.day))].flatMap((day) => {
      const subset = values.filter((b) => b.day === day);
      return [
        ...subset,
        {
          day,
          ref: "Day total",
          subtotal: true,
          ...Object.fromEntries(
            Object.keys(materials).map((k) => [k, total(subset, k)]),
          ),
        },
      ];
    });
  }
  if (key === "pumps")
    return dated("rmc_machine_hours", "AND kind='PUMP'").map((r) => ({
      day: r.day,
      truck: s.find("plant_machines", r.machine_id)?.site_tag,
      ref: s.find("rmc_pours", r.pour_id)?.source_code,
      hours: units(r.hours_milli),
    }));
  if (["tickets", "received", "rejected", "trips"].includes(key)) {
    const tickets = dated("rmc_tickets");
    if (key === "trips")
      return trips(tickets, from, to).map((t) => ({
        truck: t.truckNo,
        trips: t.trips,
        turn: t.averageTurnMinutes,
        sent: units(
          sum(
            tickets.filter((b) => b.departed_at && b.truck_no === t.truckNo),
            "quantity_milli",
          ),
        ),
      }));
    return tickets
      .filter(
        (t) =>
          key === "tickets" ||
          (key === "received"
            ? t.received_at
            : t.rejected_at || t.rejected_milli),
      )
      .map((t) => ({
        ...source(t, "RMC_TICKET"),
        ref: t.source_code,
        day: t.day,
        truck: t.truck_no,
        grade: t.grade,
        sent: t.departed_at ? units(t.quantity_milli) : 0,
        state: t.state,
        accepted: units(t.accepted_milli),
        rejected: units(t.rejected_milli),
        reason: t.reason,
        ...(key === "received"
          ? { ticket: t.site_file_id, pour: t.pour_file_id }
          : {}),
      }));
  }
  if (key === "reconciliation")
    return reconcile(g, [], {
      plantId: p.id,
      from,
      to,
      by: "material",
    }).rows.map((l) => ({
      material: l.label,
      mix: units(l.theoreticalMilli),
      actual: units(l.actualMilli),
      issued: units(l.issuedMilli),
      variance: units(l.differenceMilli),
      percent: l.percent,
      state: l.state,
    }));
  if (key === "scales")
    return s
      .all(
        "SELECT name AS ref,material,calibrated_on AS day,due_on AS due FROM rmc_scales WHERE company_id=? AND project_id=? AND plant_id=? AND calibrated_on<=? AND deleted_at IS NULL ORDER BY name",
        s.c,
        p.projectId,
        p.id,
        to,
      )
      .map((r) => ({
        ...r,
        material: materials[r.material],
        state: r.due < to ? "Overdue" : "Current",
      }));
  if (monthly.includes(key)) {
    const out = [];
    for (
      let month = from.slice(0, 7);
      month <= to.slice(0, 7);
      month = offset(range(month).to, 1).slice(0, 7)
    ) {
      const data = visibleCost(g, costing(g, p, month));
      if (key === "staff")
        out.push(
          ...data.people.rows.map((r) => ({
            month,
            name: r.name,
            role: r.role,
            state: r.source,
            cost: r.amountPaise == null ? null : rupees(r.amountPaise),
          })),
        );
      if (key === "cost")
        out.push(
          ...data.rows.map((r) => ({
            month,
            grade: r.grade,
            made: units(r.volumeMilli),
            ...Object.fromEntries(
              Object.entries(r.perM3).map(([k, v]) => [k, rupees(v)]),
            ),
            rate: rupees(r.ratePaise),
            state: r.provisional ? "Incomplete" : data.state,
          })),
        );
      if (key === "close" && data.version)
        out.push({
          month,
          made: units(data.volumeMilli),
          cost: rupees(data.amountPaise),
          day: (data.closedAt && todayIST(data.closedAt)) ?? null,
          state: data.state,
        });
    }
    return out;
  }
  const e = power(g, p, from, to, volume);
  if (key === "meters")
    return e.rows.map((r) => ({
      day: r.day,
      kind: r.kind,
      value: units(r.meterMilli),
      kwh: units(r.kwhMilli),
      intensity: e.perM3,
      state: r.reason || "Recorded",
    }));
  return [
    {
      grid: units(e.gridMilli),
      dg: units(e.dgMilli),
      kwh: e.kwh,
      intensity: e.perM3,
      cost: rupees(e.amountPaise),
      state: e.estimated ? "About · hours × load" : "Meter",
    },
  ];
}
function total(rows, key) {
  return rows.some((r) => r[key] == null)
    ? null
    : Math.round(sum(rows, key) * 1000) / 1000;
}
function report(g, list, r, from, to) {
  const columns = ("plant:Plant|" + r.columns).split("|").map((c) => {
    const [key, label] = c.split(":");
    return {
      key,
      label,
      width: ["reason", "description", "state", "role", "name"].includes(key)
        ? 24
        : 16,
      type: label.includes("₹") ? "money" : "text",
    };
  });
  const rows = list.flatMap((p) =>
    rowsFor(g, p, r.key, from, to).map((row) => ({ ...row, plant: p.code })),
  );
  const single = rows.length === 1 ? rows[0].single : undefined;
  const records = rows.filter((row) => !row.subtotal);
  const totals = { plant: "Total", count: records.length };
  for (const { key } of columns)
    if (
      [
        "requested",
        "made",
        "balance",
        "sent",
        "accepted",
        "rejected",
        "trips",
        "hours",
        "mix",
        "actual",
        "issued",
        "variance",
        "grid",
        "dg",
        "kwh",
        "cost",
      ].includes(key) ||
      Object.hasOwn(materials, key)
    )
      totals[key] = total(records, key);
  const result = {
    title: r.title,
    columns,
    rows,
    totals,
    single,
    from,
    to,
    monthly: monthly.includes(r.key),
  };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function batchReport(deps, actor, key, q) {
  const g = access(deps, actor, "batches", q.projectId);
  const may = (k) =>
    g.projects.every((p) => can(actor, k, { projectId: p.code }));
  check(may("rmc.batch.view"), 403, "Reports access denied");
  check(
    !q.period || ["month", "today", "year"].includes(q.period),
    422,
    "Choose a period",
  );
  const list = plants(g, q.plantId === "all" ? undefined : q.plantId);
  const allowed = catalog.filter(
    (r) =>
      may(r.permission) &&
      enabled(deps, g.s.c, r.source) &&
      (r.source !== "cost-report" || powerFlag(deps, g.s.c)),
  );
  const day =
    (deps.config.demo &&
      list
        .map(
          (p) =>
            g.s.one(
              "SELECT MAX(day) AS day FROM rmc_batches WHERE company_id=? AND plant_id=? AND deleted_at IS NULL",
              g.s.c,
              p.id,
            ).day,
        )
        .filter(Boolean)
        .sort()
        .at(-1)) ||
    today(deps);
  const timeframe =
    q.period === "today"
      ? { from: day, to: day }
      : q.period === "year"
        ? { from: day.slice(0, 4) + "-01-01", to: day.slice(0, 4) + "-12-31" }
        : range(day.slice(0, 7));
  const { from = timeframe.from, to = timeframe.to } = q;
  check(
    date(from) &&
      date(to) &&
      from <= to &&
      Date.parse(to) - Date.parse(from) <= 365 * 86400000,
    422,
    "Choose a period of one year or less",
  );
  const run = (k) => {
    const entry = allowed.find((r) => r.key === k);
    check(entry, 403, "Report access denied");
    return report(g, list, entry, from, to);
  };
  if (key) return run(key);
  const show = (k) => allowed.some((r) => r.key === k);
  const made = run("batches").totals.made;
  const cement = show("reconciliation")
    ? run("reconciliation").rows.filter((r) => r.material === materials.cement)
    : [];
  return {
    day,
    plants: plants(g),
    reports: allowed.map(({ key, title, group }) => ({ key, title, group })),
    from,
    to,
    tiles: {
      made,
      sent: show("trips") ? run("trips").totals.trips : null,
      cement: cement.length ? total(cement, "variance") : null,
      intensity:
        made && show("grid")
          ? Math.round((run("grid").totals.kwh * 1000) / made) / 1000
          : null,
    },
    trips: show("trips") ? run("trips") : null,
  };
}
export const reportPaths = ["/rmc/reports", "/rmc/reports/:key"];
export function mountBatchReports(api, deps) {
  for (const route of reportPaths)
    api.get(route, (req, res) =>
      res.set("Cache-Control", "private, no-store").json({
        data: batchReport(deps, req.actor, req.params.key, req.query),
      }),
    );
}
