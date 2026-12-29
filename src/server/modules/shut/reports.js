// Every list of Shuttering as Excel and PDF with the sign-off block. A report
// reads what its page reads, so no figure is counted twice.
import { createHash } from "node:crypto";
import { fullDate } from "../../../shared/longDate.js";
import {
  count,
  itemKinds,
  measure,
  ownerships,
  pieceStates,
  shutReports,
  shutView,
  units,
} from "../../../shared/shuttering.js";
import { ownReport } from "../core/ownedReports.js";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { idleRows, stockView } from "./home.js";
import { listItems } from "./items.js";
import { listMoves } from "./moves.js";
import { listComponents } from "./places.js";
import { shutProjects } from "./service.js";
import { listSets } from "./sets.js";
import { layersOf } from "./stock.js";
const text = (key, label, width = 16) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 16) => ({ key, label, width, type: "money" });
const all = 100000,
  qty = (milli, unit) => count(milli) + " " + unit,
  m2 = (milli) => (milli ? measure(milli) + " m²" : "");
const totalWords = (totals) =>
  Object.entries(totals)
    .map(
      ([k, t]) =>
        `${ownerships[k]}: ${count(t.pieces)} nos, ${measure(t.squareMilli)} m²`,
    )
    .join(". ");
const makers = {
  items(deps, q) {
    const d = listItems(deps, { ...q, query: { ...q.query, size: all } });
    return {
      columns: [
        text("code", "Item code", 18),
        text("name", "Item", 28),
        text("kind", "Kind", 18),
        text("ownership", "Own or rented", 12),
        text("hirer", "Hirer", 24),
        text("order", "Hire order", 16),
        text("total", "Pieces", 14),
        text("inUse", "In use", 14),
        text("ready", "Ready", 14),
        text("repair", "Under repair", 14),
        text("uses", "Uses", 14),
        money("cost", "Cost", 14),
        money("rate", "Hire rate", 14),
      ],
      rows: d.rows.map((r) => ({
        code: r.code,
        name: r.name,
        kind: itemKinds[r.kind],
        ownership: ownerships[r.ownership],
        hirer: r.vendor ?? "",
        order: r.order ?? "",
        total: qty(r.pieces, r.unitLabel),
        inUse: qty(r.states.IN_USE, r.unitLabel),
        ready: qty(r.states.READY, r.unitLabel),
        repair: qty(r.states.REPAIR, r.unitLabel),
        uses: r.ownership === "OWN" ? count(r.usesMilli) : "",
        cost: r.costPaise ?? null,
        rate: r.ratePaise ?? null,
      })),
    };
  },
  stock(deps, q) {
    const d = stockView(deps, q);
    return {
      asOf: d.asOf,
      columns: [
        text("project", "Project", 10),
        text("ownership", "Own or rented", 12),
        text("item", "Item", 28),
        text("place", "Place", 26),
        text("component", "Component", 14),
        text("state", "Condition", 18),
        text("quantity", "Quantity", 16),
        text("square", "Area", 16),
        text("since", "Since", 14),
        text("days", "Days", 8),
      ],
      rows: d.rows.map((r) => ({
        project: r.project,
        ownership: ownerships[r.ownership],
        item: r.item,
        place: r.place,
        component: r.component ?? "",
        state: pieceStates[r.state],
        quantity: qty(r.milli, r.unitLabel),
        square: m2(r.squareMilli),
        since: fullDate(r.since),
        days: String(r.days),
      })),
      notes: totalWords(d.totals),
    };
  },
  idle(deps, q) {
    const x = shutProjects(deps, q.actor, q.query?.projectId),
      rows = idleRows(x, layersOf(x.s, x.codes));
    return {
      columns: [
        text("project", "Project", 10),
        text("item", "Item", 28),
        text("hirer", "Hirer", 24),
        text("place", "Place", 24),
        text("quantity", "Quantity", 16),
        text("since", "Idle since", 14),
        text("days", "Days", 8),
        text("basis", "Rent", 12),
        money("rate", "Rent of these pieces", 18),
        money("idle", "Rent so far", 18),
      ],
      rows: rows.map((r) => ({
        project: r.project,
        item: r.item,
        hirer: r.vendor,
        place: r.place,
        quantity: qty(r.milli, r.unitLabel),
        since: fullDate(r.since),
        days: String(r.days),
        basis: r.rateBasis ? (r.rateBasis === "DAY" ? "Per day" : "Per month") : "",
        rate: r.ratePaise ?? null,
        idle: r.idlePaise ?? null,
      })),
      totals: rows.length && rows.every((r) => "idlePaise" in r)
        ? { idle: rows.reduce((n, r) => n + (r.idlePaise ?? 0), 0) }
        : {},
    };
  },
  areas(deps, q) {
    const d = listComponents(deps, q);
    return {
      asOf: d.asOf,
      columns: [
        text("project", "Project", 10),
        text("place", "Floor or pour area", 26),
        text("wbs", "WBS code", 16),
        text("component", "Component", 26),
        text("drawing", "Drawing", 26),
        text("items", "Pieces now", 44),
        text("square", "Area now", 16),
        text("times", "Times set", 10),
      ],
      rows: d.rows.map((r) => ({
        project: r.project,
        place: r.place,
        wbs: r.wbsCode,
        component: r.code + " · " + r.name,
        drawing: r.drawing
          ? `${r.drawing} Rev ${r.revision} · ${r.drawingWord}`
          : r.drawingWord,
        items: r.items
          .map((i) => i.item + " " + qty(i.milli, units[i.unit]))
          .join(", "),
        square: m2(r.squareMilli),
        times: String(r.times),
      })),
      notes: `${d.totals.components} components, ${d.totals.inUse} with pieces on them. ${count(d.totals.pieces)} nos, ${measure(d.totals.squareMilli)} m² in use, each piece counted once.`,
    };
  },
  sets(deps, q) {
    const d = listSets(deps, { ...q, query: { ...q.query, size: all } });
    return {
      columns: [
        text("project", "Project", 10),
        text("code", "Set", 16),
        text("name", "Name", 28),
        text("item", "Item", 28),
        text("ownership", "Own or rented", 12),
        text("quantity", "In the set", 14),
        text("held", "We have", 14),
        text("short", "Short", 14),
        text("whole", "Full sets", 10),
      ],
      rows: d.rows.flatMap((r) =>
        r.lines.map((l) => ({
          project: r.project,
          code: r.code,
          name: r.name,
          item: l.item,
          ownership: ownerships[l.ownership],
          quantity: qty(l.milli, l.unitLabel),
          held: qty(l.heldMilli, l.unitLabel),
          short: l.shortMilli ? qty(l.shortMilli, l.unitLabel) : "",
          whole: String(r.whole),
        })),
      ),
    };
  },
  moves(deps, q) {
    const d = listMoves(deps, { ...q, query: { ...q.query, size: all } });
    return {
      columns: [
        text("reference", "Movement", 12),
        text("day", "Date", 13),
        text("kind", "Kind", 24),
        text("what", "Item", 30),
        text("quantity", "Quantity", 16),
        text("from", "From", 24),
        text("to", "To", 24),
        text("partner", "Hirer or subcontractor", 24),
        text("state", "Status", 18),
      ],
      rows: d.rows.map((r) => ({
        reference: r.reference,
        day: fullDate(r.day),
        kind: r.kindLabel,
        what: r.what,
        quantity: [
          r.pieces ? qty(r.pieces, "nos") : "",
          r.squareMilli ? qty(r.squareMilli, "m²") : "",
        ]
          .filter(Boolean)
          .join(", "),
        from: r.from ?? "",
        to: r.to ?? "",
        partner: r.partner ?? "",
        state: r.label,
      })),
    };
  },
};
const asked = [
  "ownership",
  "placeId",
  "state",
  "setId",
  "asOf",
  "kind",
  "from",
  "to",
  "q",
];
export function shutReport(deps, actor, key, query = {}) {
  const report = shutReports.find((r) => r.key === key);
  check(report, 404, "Unknown report");
  const projectId = query.projectId || "all",
    filters = Object.fromEntries(
      asked.filter((k) => query[k]).map((k) => [k, String(query[k])]),
    ),
    { chosen, day } = shutProjects(deps, actor, projectId),
    made = makers[key](deps, { actor, query: { ...filters, projectId } }),
    // Without the right to see money the money columns stay out.
    kept = made.columns.filter(
      (c) => c.type !== "money" || made.rows.some((r) => r[c.key] !== null),
    ),
    result = {
      key,
      logKey: report.logKey,
      title: report.title,
      projectId,
      asOf: made.asOf ?? day,
      filters,
      columns: kept,
      rows: made.rows.map((r) =>
        Object.fromEntries(kept.map((c) => [c.key, r[c.key]])),
      ),
      totals: made.totals ?? {},
      notes: [chosen.map((p) => p.name).join(", "), made.notes]
        .filter(Boolean)
        .join(". "),
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
ownReport("shut", shutReport);
export function reportFile(deps, { actor, params, query }) {
  check(["xlsx", "pdf"].includes(query.format), 422, "Choose Excel or PDF");
  return reportPaper(
    deps,
    actor,
    shutReport(deps, actor, params.key, query),
    { format: query.format, view: query.view },
    "shut-" + params.key,
  );
}
export const routes = [["get", "/shut/reports/:key", shutView, reportFile]];
