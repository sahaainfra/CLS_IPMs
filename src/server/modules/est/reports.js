import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { dashboardScope } from "./home.js";
import { records } from "./service.js";
import { linesOf } from "./provision.js";
import { sources } from "./sources.js";
import { catalog, permitted } from "./reportCatalog.js";
import {
  estimateRows,
  analysisRows,
  rateImpact,
  resourceRows,
  takeoffRows,
} from "./reportRows.js";
const order = (a, b) =>
  Number(!!a.settings.supporting) - Number(!!b.settings.supporting) ||
  a.source_code.localeCompare(b.source_code) ||
  b.revision - a.revision;
function filters(day, q) {
  const { period = "month", estimateId, version, analysisId } = q;
  check(["month", "quarter", "year"].includes(period), 422, "Choose a period");
  const year = Number(day.slice(0, 4)),
    month = Number(day.slice(5, 7)) - 1;
  const span = { month: 1, quarter: 3, year: 12 }[period],
    start = month - (month % span);
  const iso = (month, d) =>
    new Date(Date.UTC(year, month, d)).toISOString().slice(0, 10);
  const { from = iso(start, 1), to = iso(start + span, 0) } = q;
  check(
    date(from) &&
      date(to) &&
      from <= to &&
      Date.parse(to) - Date.parse(from) <= 365 * 86400000,
    422,
    "Check the date range",
  );
  check(
    [estimateId, analysisId].every((x) => x == null || valid(x)) &&
      (version == null || (/^[1-9]\d*$/.test(String(version)) && estimateId)) &&
      [undefined, true, false, "true", "false", "0", "1"].includes(q.withWbs),
    422,
    "Check the report filters",
  );
  return {
    from,
    to,
    estimateId,
    version,
    analysisId,
    withWbs: ![false, "false", "0"].includes(q.withWbs),
  };
}
function totals(columns, rows, key) {
  const total = {};
  const sums = [
    "amount",
    "selling",
    "cost",
    "items",
    "bid",
    "gst",
    "net",
    "taxable",
    "cgst",
    "sgst",
    "igst",
    "total",
    "delta",
    "impact",
    "bars",
    "kg",
  ];
  for (const c of columns) {
    if (c.key === "quantity" && new Set(rows.map((x) => x.unit)).size === 1)
      total.quantity =
        rows.reduce((n, r) => n + Math.round(r.quantity * 1000), 0) / 1000;
    if (
      !sums.includes(c.key) ||
      key === "rate-analysis" ||
      (c.key === "gst" && key !== "bid-summary") ||
      (c.key === "delta" && key === "rate-impact")
    )
      continue;
    const scale = c.type === "money" ? 100 : c.key === "kg" ? 1000 : 1;
    const sum = rows.reduce(
      (n, r) => n + Math.round((r[c.key] ?? 0) * scale),
      0,
    );
    check(Number.isSafeInteger(sum), 422, "Report total out of range");
    total[c.key] = sum / scale;
  }
  if (key === "rate-analysis") total.amount = rows.at(-1)?.amount;
  total[columns[0].key] = key === "rate-analysis" ? "Unit rate" : "Total";
  return total;
}
export function estimateReport(deps, actor, key, q = {}) {
  const projectId = q.projectId ?? "all",
    g = dashboardScope(deps, actor, projectId);
  const available = catalog.filter((r) => permitted(g, r));
  const entry = catalog.find((r) => r.key === key);
  if (key != null) {
    check(entry, 422, "Unknown estimate report");
    check(available.includes(entry), 403, "Report access denied");
  }
  const data = records(g, true);
  const day =
    (deps.config.demo &&
      data.rows
        .map((r) => r.basis_day)
        .filter(Boolean)
        .sort()
        .at(-1)) ||
    today(deps);
  const { from, to, estimateId, analysisId, version, withWbs } = filters(
    day,
    q,
  );
  const within = (r) => r.basis_day >= from && r.basis_day <= to;
  const docs = data.rows.filter(within);
  const allEst = docs.filter((r) => r.kind === "ESTIMATE").sort(order);
  const allRa = docs.filter((r) => r.kind === "ANALYSIS").sort(order);
  const selected = estimateId
    ? allEst.find((r) => r.id === estimateId || r.source_code === estimateId)
    : null;
  check(
    !estimateId || selected,
    422,
    "Choose an estimate in this period and project",
  );
  const estimates = selected
    ? [
        version
          ? allEst.find(
              (r) =>
                r.source_code === selected.source_code &&
                r.project_id === selected.project_id &&
                r.revision === Number(version),
            )
          : selected,
      ]
    : allEst;
  check(!selected || estimates[0], 422, "Choose an available version");
  const analyses = analysisId
    ? allRa.filter((r) => r.id === analysisId || r.source_code === analysisId)
    : allRa;
  check(
    !analysisId || analyses.length,
    422,
    "Choose an analysis in this period and project",
  );
  if (!key) {
    const options = (rows) =>
      rows.map((r) => ({
        id: r.id,
        code: r.source_code,
        title: r.title,
        project: r.project_id,
        version: r.revision,
        state: r.state,
      }));
    const projects = dashboardScope(deps, actor).projects;
    const active = docs.filter(
      (r) =>
        ["SUBMITTED", "DRAFT", "RETURNED"].includes(r.state) &&
        (!selected ||
          r.id === estimates[0].id ||
          r.settings.parent === estimates[0].id),
    );
    const lines = active.filter((r) => r.kind === "ESTIMATE").flatMap(linesOf);
    return {
      day,
      from,
      to,
      projects,
      estimates: options(allEst),
      analyses: available.some((r) => r.key === "rate-analysis")
        ? options(allRa)
        : [],
      reports: available.map(({ key, title, group }) => ({
        key,
        title,
        group,
      })),
      tiles: {
        inProgress: active.filter((r) => r.kind !== "ANALYSIS").length,
        unpriced: lines.filter((i) => i.unpriced).length,
        stale: lines.filter((i) => i.stale).length,
        waiting: active.filter((r) => r.state === "SUBMITTED").length,
      },
    };
  }
  const { title, chain, group } = entry;
  let columns = entry.columns,
    rows,
    record,
    notes = "";
  if (
    key === "estimate-register" &&
    !g.projects.every((p) =>
      can(actor, "est.estimate.cost", { projectId: p.code }),
    )
  )
    columns = columns.filter((c) => c.key !== "margin");
  if (key === "priced-boq" && !withWbs)
    columns = columns.filter((c) => c.key !== "wbs");
  if (key === "takeoff-bbs") rows = takeoffRows(g, from, to);
  else if (key === "rate-impact") rows = rateImpact(g, analyses, estimates, to);
  else if (key === "rate-library") {
    rows = sources(g, { date: to })
      .rows.filter((r) => r.effective && r.effective <= to && !r.unpublished)
      .map((r) => ({
        project: r.projectId,
        code: r.code,
        name: r.name,
        kind: r.sourceKind,
        unit: r.unit,
        rate: r.ratePaise / 100,
        source: r.source,
        day: r.effective,
        level: r.level,
      }));
    notes = "Latest published rates effective by " + to;
  } else if (group === "Rate analysis") {
    const chosen = key === "rate-analysis" ? analyses.slice(0, 1) : analyses;
    rows = chosen.flatMap((r) => analysisRows(g, key, r));
    if (key === "rate-analysis") record = chosen[0];
  } else {
    if (key === "priced-boq" && !withWbs)
      check(
        estimates.length === 1,
        422,
        "Select one estimate for the client format",
      );
    const chosen = estimates;
    if (group === "Resources" || key === "wage-rates") {
      rows = resourceRows(g, chosen, key);
      if (key === "material-gst")
        notes =
          "Confirm with tax adviser. Input credit excludes GST from cost. Missing tax codes are left blank. Local split assumed if supplier state is unavailable.";
    } else rows = chosen.flatMap((r) => estimateRows(g, key, r));
    if (
      chosen.length === 1 &&
      !["estimate-register", "version-comparison", "wage-rates"].includes(key)
    )
      record = chosen[0];
  }
  // Project to the authorised schema before serialising or signing any row.
  rows = rows.map((row) =>
    Object.fromEntries(columns.map((c) => [c.key, row[c.key] ?? null])),
  );
  const single =
    record?.state === "RELEASED" && record.approval === "APPROVED"
      ? {
          docType: record.protocol,
          docId: record.id,
          projectId: record.project_id,
        }
      : undefined;
  const result = {
    key,
    title,
    group,
    chain,
    from,
    to,
    projectId,
    columns,
    rows,
    totals: totals(columns, rows, key),
    notes,
    single,
    projectAnalysis:
      record?.kind === "ANALYSIS" && record.settings.scope === "Project",
    record: record
      ? {
          id: record.id,
          code: record.source_code,
          version: record.revision,
          state: record.state,
          project: record.project_id,
        }
      : undefined,
  };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
