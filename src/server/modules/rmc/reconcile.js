import { createHash } from "node:crypto";
import { materials } from "../../../shared/rmcPages.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today, offset } from "../updates/store.js";
import { plantIssues } from "../inv/index.js";
import { approved } from "./operations.js";
import { weights, compare, tolerance } from "./weights.js";

function assets(s, plant, key) {
  const sql =
    key === "silos"
      ? "SELECT id,material,name,item_id AS itemId,stock_milli AS stockMilli,measured_on AS measuredOn FROM rmc_silos"
      : "SELECT id,material,name,calibrated_on AS calibratedOn,due_on AS dueOn FROM rmc_scales";
  return s.all(
    sql +
      " WHERE company_id=? AND project_id=? AND plant_id=? AND deleted_at IS NULL ORDER BY name",
    s.c,
    plant.project_id,
    plant.id,
  );
}
export function plantAssets(g, id, key) {
  const plant = approved(g, "plants", id);
  return {
    plantId: id,
    projectId: plant.project_id,
    rows: assets(g.s, plant, key),
  };
}
function period(g, q) {
  const { s } = g;
  const snapshot =
    g.deps.config.demo &&
    g.projects
      .map(
        (p) =>
          s.one(
            "SELECT MAX(day) AS day FROM rmc_batches WHERE company_id=? AND project_id=? AND COALESCE(approval,'APPROVED')='APPROVED' AND deleted_at IS NULL",
            s.c,
            p.code,
          ).day,
      )
      .filter(Boolean)
      .sort()
      .at(-1);
  const day = snapshot || today(g.deps);
  const preset = q.period ?? "today";
  check(["today", "week", "month"].includes(preset), 422, "Choose a period");
  const start =
    preset === "month"
      ? day.slice(0, 8) + "01"
      : preset === "week"
        ? offset(day, -((new Date(day).getUTCDay() + 6) % 7))
        : day;
  const from = q.from ?? start,
    to = q.to ?? day;
  check(
    date(from) && date(to) && from <= to,
    422,
    "Choose a valid consumption period",
  );
  return { day, from, to };
}
const sum = (rows, get) => rows.reduce((n, r) => n + get(r), 0);
function total(rows, key, material) {
  return rows.every((r) => r[key][material] != null)
    ? sum(rows, (r) => r[key][material])
    : null;
}
function groupState(lines) {
  return lines.some((l) => l.state === "Over limit")
    ? "Over limit"
    : lines.some((l) => l.state === "Missing weight")
      ? "Missing weight"
      : "In limit";
}
function summarize(g, plant, range, by) {
  const { s } = g,
    projectId = plant.project_id,
    plantId = plant.id;
  const { from, to } = range;
  const limit = tolerance(s, projectId);
  const silos = assets(s, plant, "silos"),
    scales = assets(s, plant, "scales");
  const items = new Map(
    silos.filter((r) => r.itemId).map((r) => [r.itemId, r.material]),
  );
  const issues = plantIssues(g, plant, from, to)
    .map((r) => ({ ...r, material: items.get(r.itemId) }))
    .filter((r) => r.material && r.unit.toLowerCase() === "kg");
  const batches = s
    .all(
      `SELECT b.id,b.source_code AS code,b.day,b.grade,b.quantity_milli,b.actual_json,
 m.cement,m.stone20,m.stone10,m.sand,m.admixture,m.water
 FROM rmc_batches b LEFT JOIN rmc_mix_designs m ON m.id=b.mix_id AND m.company_id=b.company_id AND m.project_id=b.project_id AND m.deleted_at IS NULL
 WHERE b.company_id=? AND b.project_id=? AND b.plant_id=? AND b.day BETWEEN ? AND ?
 AND COALESCE(b.approval,'APPROVED')='APPROVED' AND b.deleted_at IS NULL ORDER BY b.day DESC,b.source_code`,
      s.c,
      projectId,
      plantId,
      from,
      to,
    )
    .map((r) => ({ ...r, ...weights(r, r) }));
  const base = { plantId, projectId, plant: plant.name, limit };
  function lines(loads, issued, perBatch = false) {
    return Object.entries(materials).map(([material, label]) => {
      const target = total(loads, "target", material),
        used = total(loads, "actual", material);
      const matched = issued.filter((r) => r.material === material);
      const linked = [...items.values()].includes(material);
      const meter = material === "water" && !linked;
      // A plant issue belongs to a period. Only explicitly attributed issues belong to a batch.
      const issuedMilli =
        !linked || (perBatch && !matched.length)
          ? null
          : sum(matched, (r) => r.quantityMilli);
      return {
        material,
        label,
        unit: "kg",
        meter,
        issuedMilli,
        balanceMilli:
          issuedMilli == null || used == null ? null : issuedMilli - used,
        ...compare(target, used, limit),
      };
    });
  }
  const aggregates = lines(batches, issues);
  const rows = [];
  function add(id, title, day, values, extra = {}) {
    const state = groupState(values);
    rows.push({
      ...base,
      id,
      title,
      day,
      meta: plant.name + " · " + (day || from + " – " + to),
      state,
      lines: values,
      ...extra,
    });
  }
  if (by === "material" && (batches.length || issues.length)) {
    for (const l of aggregates)
      add(plantId + ":" + l.material, l.label, null, [l], l);
  } else if (by === "day") {
    const days = [...new Set([...batches, ...issues].map((r) => r.day))]
      .sort()
      .reverse();
    for (const day of days)
      add(
        plantId + ":" + day,
        day,
        day,
        lines(
          batches.filter((r) => r.day === day),
          issues.filter((r) => r.day === day),
        ),
      );
  } else if (by === "batch") {
    for (const r of batches)
      add(
        r.id,
        r.code +
          " · " +
          r.grade +
          " · " +
          (r.quantity_milli / 1000).toLocaleString("en-IN", {
            maximumFractionDigits: 3,
          }) +
          " m³",
        r.day,
        lines(
          [r],
          issues.filter((i) => i.batchId === r.id),
          true,
        ),
        { code: r.code, grade: r.grade, quantityMilli: r.quantity_milli },
      );
  }
  const biggest = aggregates
    .filter((l) => l.differenceMilli)
    .sort(
      (a, b) => Math.abs(b.differenceMilli) - Math.abs(a.differenceMilli),
    )[0];
  let gap = null;
  if (biggest) {
    const k = biggest.material;
    const codes = batches
      .filter(
        (b) =>
          compare(b.target[k], b.actual[k], limit).state === "Over limit" &&
          Math.sign(b.actual[k] - b.target[k]) ===
            Math.sign(biggest.differenceMilli),
      )
      .map((r) => r.code);
    const scale = scales
      .filter((r) => r.material === k)
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn))[0];
    gap = { ...base, ...biggest, codes, scale };
  }
  return { rows, gap };
}

export function reconcile(g, plants, q) {
  const by = q.by ?? (q.plantId || q.from || q.to ? "material" : "batch");
  check(["material", "batch", "day"].includes(by), 422, "Choose a grouping");
  check(
    q.status === undefined ||
      ["In limit", "Over limit", "Missing weight"].includes(q.status),
    422,
    "Check status",
  );
  if (q.plantId !== undefined) {
    check(valid(q.plantId), 422, "Choose a plant");
    plants = [approved(g, "plants", q.plantId)];
  }
  const range = period(g, q);
  const results = plants.map((p) => summarize(g, p, range, by));
  let rows = results.flatMap((r) => r.rows);
  if (q.status) rows = rows.filter((r) => r.state === q.status);
  if (q.search !== undefined) {
    check(valid(q.search), 422, "Check search");
    rows = rows.filter((r) =>
      [r.title, r.meta, r.projectId, r.state]
        .join(" ")
        .toLowerCase()
        .includes(q.search.toLowerCase()),
    );
  }
  if (q.id) rows = rows.filter((r) => r.id === q.id);
  if (q.sort !== undefined)
    check(
      ["title", "project", "latest"].includes(q.sort),
      422,
      "Unknown order",
    );
  rows.sort((a, b) =>
    q.sort === "project"
      ? a.projectId.localeCompare(b.projectId)
      : q.sort === "latest" || by === "day"
        ? b.day?.localeCompare(a.day)
        : by === "batch"
          ? Number(b.state === "Over limit") -
              Number(a.state === "Over limit") ||
            a.title.localeCompare(b.title, "en-IN", { numeric: true })
          : q.sort === "title"
            ? a.title.localeCompare(b.title)
            : 0,
  );
  const gap =
    results
      .map((r) => r.gap)
      .filter(Boolean)
      .sort(
        (a, b) => Math.abs(b.differenceMilli) - Math.abs(a.differenceMilli),
      )[0] ?? null;
  const digest = createHash("sha256")
    .update(JSON.stringify({ by, range, rows, gap }))
    .digest("hex");
  return {
    ...range,
    rows,
    total: rows.length,
    by,
    gap,
    digest,
    create: [],
    states: ["In limit", "Over limit", "Missing weight"],
    projects: g.projects,
  };
}
