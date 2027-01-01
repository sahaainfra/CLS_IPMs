// Every list of Shuttering as Excel and PDF with the sign-off block. A report
// reads what its page reads, so no figure is counted twice.
import { createHash } from "node:crypto";
import { fullDate } from "../../../shared/longDate.js";
import {
  count,
  billKinds,
  itemKinds,
  measure,
  monthName,
  ownerships,
  pieceStates,
  shutReports,
  shutView,
  units,
} from "../../../shared/shuttering.js";
import { ownReport } from "../core/ownedReports.js";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { costsView } from "./costs.js";
import { listBills, billLinesOf } from "./hireBills.js";
import { idleRows, stockView } from "./home.js";
import { listItems } from "./items.js";
import { listMoves } from "./moves.js";
import { listComponents } from "./places.js";
import { returnsView } from "./returns.js";
import { shutProjects } from "./service.js";
import { listSets } from "./sets.js";
import { layersOf } from "./stock.js";
const text = (key, label, width = 16) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 16) => ({ key, label, width, type: "money" });
const sumBy = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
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
  // One row for an item of a bill, our figure beside the one of the hirer.
  "hire-bills"(deps, q) {
    const d = listBills(deps, { ...q, query: { ...q.query, size: all } }),
      { s } = shutProjects(deps, q.actor, q.query?.projectId);
    return {
      columns: [
        text("number", "Number", 12),
        text("hirer", "Hirer", 24),
        text("bill", "Bill", 16),
        text("month", "Month", 14),
        text("item", "Item", 28),
        text("ours", "Our days or pieces", 16),
        text("theirs", "Billed days or pieces", 16),
        money("expected", "Our figure", 16),
        money("billed", "Billed", 16),
        money("difference", "Difference", 16),
        money("passed", "Passed amount", 16),
        text("state", "Status", 18),
      ],
      rows: d.rows.flatMap((r) =>
        billLinesOf(s, r.id).map((l) => {
          const seen = r.billedPaise !== undefined;
          return {
            number: r.reference,
            hirer: r.vendor,
            bill: r.billNo,
            month: r.period ? monthName(r.period) : billKinds[r.kind],
            item: s.find("shut_items", l.item_id).name,
            ours: count(l.held_milli + l.short_milli),
            theirs: l.billed_milli === null ? "" : count(l.billed_milli),
            expected: seen ? l.expected_paise : null,
            billed: seen ? l.billed_paise : null,
            difference: seen ? l.billed_paise - l.expected_paise : null,
            passed: seen ? l.passed_paise : null,
            state: r.label,
          };
        }),
      ),
      totals: d.rows.length && d.rows.every((r) => r.billedPaise !== undefined)
        ? {
            expected: sumBy(d.rows, "expectedPaise"),
            billed: sumBy(d.rows, "billedPaise"),
            difference: sumBy(d.rows, "differencePaise"),
            passed: sumBy(d.rows, "passedPaise"),
          }
        : {},
    };
  },
  returns(deps, q) {
    const d = returnsView(deps, q),
      figure = (key, label) => text(key, label, 14);
    return {
      columns: [
        text("project", "Project", 10),
        text("hirer", "Hirer", 24),
        text("item", "Item", 28),
        figure("received", "Received"),
        figure("good", "Returned good"),
        figure("bad", "Returned damaged"),
        figure("lost", "Missing"),
        figure("here", "Still with us"),
        figure("difference", "Difference"),
        figure("claimed", "Claimed"),
        figure("agreed", "Agreed"),
      ],
      rows: d.rows.map((r) => ({
        project: r.project,
        hirer: r.vendor,
        item: r.item,
        received: qty(r.receivedMilli, r.unitLabel),
        good: count(r.goodMilli),
        bad: count(r.damagedMilli + r.repairMilli),
        lost: count(r.lostMilli),
        here: count(r.withUsMilli),
        difference: count(r.differenceMilli),
        claimed: count(r.claimedMilli),
        agreed: count(r.agreedMilli),
      })),
    };
  },
  "own-cost"(deps, q) {
    const d = costsView(deps, q);
    return {
      columns: [
        text("code", "Item code", 18),
        text("item", "Item", 28),
        text("life", "Expected uses", 12),
        text("uses", "Uses", 12),
        money("cost", "Purchase", 14),
        money("repair", "Repair cost", 14),
        money("buy", "Purchase, each use", 14),
        money("mend", "Repair, each use", 14),
        money("each", "For each use", 14),
        money("square", "A m² for each use", 14),
      ],
      rows: d.rows.map((r) => ({
        code: r.code,
        item: r.item,
        life: r.lifeUses ? String(r.lifeUses) : "",
        uses: count(r.usesMilli),
        cost: r.costPaise ?? null,
        repair: r.repairPaise ?? null,
        buy: r.buyPaise ?? null,
        mend: r.mendPaise ?? null,
        each: r.usePaise ?? null,
        square: r.squarePaise ?? null,
      })),
      notes: d.months.length
        ? "Area shuttered: " +
          d.months
            .map((m) => `${monthName(m.month)} ${m.project} ${measure(m.squareMilli)} m²`)
            .join(", ")
        : "",
    };
  },
};
const asked = [
  "vendorId",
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
