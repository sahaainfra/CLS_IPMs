// The first page of Shuttering and its register by place: own and rented side
// by side, and the rented pieces that stand idle while their rent runs.
import {
  areaOf,
  movesPath,
  ownerships,
  pieceStates,
  placeKinds,
  shutMove,
  shutView,
  units,
} from "../../../shared/shuttering.js";
import { ledger } from "../bud/ledger.js";
import { can } from "../../platform/authz/index.js";
import { partnerName } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { valueOf } from "../inv/posting.js";
import { ownCosts } from "./costs.js";
import { dueOf } from "./hireBills.js";
import { placesOf } from "./places.js";
import { moveList } from "./moves.js";
import {
  costOn,
  hireOn,
  likeOf,
  may,
  optionOf,
  seesMoney,
  shutProjects,
} from "./service.js";
import { daysBetween, layersOf, sumOf } from "./stock.js";
const square = (layers) =>
  sumOf(layers.map((l) => ({ milli: areaOf(l.milli, l.area_milli) ?? 0 })));
// Pieces and square metres of some layers. A layer in m² is no piece.
const figures = (layers) => ({
  pieces: sumOf(layers.filter((l) => l.unit === "NOS")),
  squareMilli: square(layers),
});
export const side = (layers) => ({
  ...figures(layers),
  states: Object.fromEntries(
    Object.keys(pieceStates).map((k) => [
      k,
      figures(layers.filter((l) => l.state === k)),
    ]),
  ),
});
// The rented pieces that are ready and not in use, one row for an item at a
// place, the longest idle first. The rent is what the rate says and no more:
// a rate per month is not turned into days.
export function idleRows(x, layers) {
  const { s, actor, day } = x;
  return Object.values(
    Object.groupBy(
      layers.filter((l) => l.ownership === "RENTED" && l.state === "READY"),
      (l) => [l.project_id, l.item_id, l.place_id, l.since_on].join("|"),
    ),
  )
    .map(([l, ...more]) => {
      const milli = sumOf([l, ...more]),
        days = daysBetween(l.since_on, day),
        money = seesMoney(actor, l.project_id);
      return {
        id: [l.item_id, l.place_id, l.since_on].join("|"),
        itemId: l.item_id,
        item: l.name,
        unitLabel: units[l.unit],
        project: l.project_id,
        placeId: l.place_id,
        place: l.place,
        vendor: partnerName(s, l.vendor_id),
        milli,
        squareMilli: areaOf(milli, l.area_milli),
        since: l.since_on,
        days,
        ...(money && {
          rateBasis: l.rate_basis,
          ratePaise: valueOf(milli, l.rate_paise),
          idlePaise:
            l.rate_basis === "DAY" ? valueOf(milli, l.rate_paise) * days : null,
        }),
      };
    })
    .sort((a, b) => b.days - a.days || b.milli - a.milli);
}
// The cost of a m² for each use of the item that covers the most, for the tile.
function costTile({ s, actor, chosen }) {
  const codes = chosen
      .filter((p) => costOn(s, p.code) && seesMoney(actor, p.code))
      .map((p) => p.code),
    first =
      codes.length && ownCosts(s, codes).find((c) => c.squarePaise !== null);
  return first
    ? {
        itemId: first.item.id,
        item: first.item.name,
        squarePaise: first.squarePaise,
        usePaise: first.usePaise,
      }
    : null;
}
export function shutHome(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s, codes } = x,
    layers = layersOf(s, codes),
    idle = idleRows(x, layers),
    waiting = moveList(x, { open: "true", size: 10 });
  return {
    projects: x.projects,
    day: x.day,
    sides: Object.fromEntries(
      Object.keys(ownerships).map((k) => [
        k,
        side(layers.filter((l) => l.ownership === k)),
      ]),
    ),
    idle: {
      milli: sumOf(idle.filter((r) => r.unitLabel === units.NOS)),
      squareMilli: sumOf(idle, "squareMilli"),
      days: idle[0]?.days ?? 0,
      dayPaise: idle.some((r) => "idlePaise" in r)
        ? sumOf(
            idle.filter((r) => r.rateBasis === "DAY"),
            "ratePaise",
          )
        : null,
      rows: idle.slice(0, 20),
      total: idle.length,
    },
    cost: costTile(x),
    due: dueOf(s, x, codes.filter((code) => hireOn(s, code))),
    waiting: { rows: waiting.rows, total: waiting.page.total },
    recent: moveList(x, { size: 6 }).rows,
    // The budget lines that buy or hire shuttering, read with the budget's own right.
    compare: x.chosen
      .filter((p) => can(actor, "bud.budget.view", { projectId: p.code }))
      .flatMap((p) =>
        ledger(
          { deps, actor, s, projectId: p.code },
          { module: "proc", by: "item" },
        ),
      )
      .filter((r) => /shutter|formwork|scaffold/i.test(r.code)),
    off: x.chosen
      .filter((p) => !optionOf(s, p.code, "shut.opt.enabled"))
      .map((p) => p.name),
    canMove: x.chosen.some((p) => may(actor, shutMove, p.code)),
    movesPath,
  };
}
// The register by place and state. `asOf` answers for the end of an earlier day.
export function stockView(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s, codes } = x,
    { ownership = "", placeId = "", state = "", setId = "", asOf = "" } = query;
  likeOf(query.q);
  check(
    !ownership || Object.hasOwn(ownerships, ownership),
    422,
    "Choose own or rented",
  );
  check(!state || Object.hasOwn(pieceStates, state), 422, "Choose the state of the pieces");
  check(!asOf || (date(asOf) && asOf <= x.day), 422, "Check the date");
  // A place or a set of another project is never read with an old choice.
  check(
    !placeId || codes.includes(s.find("shut_places", placeId)?.project_id),
    422,
    "Choose the place",
  );
  const set = setId ? s.find("shut_sets", setId) : null;
  check(!setId || codes.includes(set?.project_id), 422, "Choose the set");
  const named = set
      ? new Set(
          s
            .all(
              "SELECT item_id AS id FROM shut_set_lines WHERE company_id=? AND set_id=? AND deleted_at IS NULL",
              s.c,
              set.id,
            )
            .map((r) => r.id),
        )
      : null,
    q = (query.q ?? "").trim().toLowerCase(),
    day = asOf || x.day,
    layers = layersOf(s, codes, {
      asOf: asOf && asOf < x.day ? asOf : null,
    }).filter(
      (l) =>
        (!ownership || l.ownership === ownership) &&
        (!placeId || l.place_id === placeId) &&
        (!state || l.state === state) &&
        (!named || (named.has(l.item_id) && l.project_id === set.project_id)) &&
        (!q ||
          [l.name, l.code, l.place, l.component]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    ),
    rows = Object.values(
      Object.groupBy(layers, (l) =>
        [l.project_id, l.item_id, l.place_id, l.component_id, l.state].join("|"),
      ),
    ).map((list) => {
      const [l] = list,
        milli = sumOf(list),
        since = list.map((r) => r.since_on).sort()[0];
      return {
        id: [l.item_id, l.place_id, l.component_id, l.state].join("|"),
        itemId: l.item_id,
        item: l.name,
        code: l.code,
        ownership: l.ownership,
        unit: l.unit,
        unitLabel: units[l.unit],
        project: l.project_id,
        placeId: l.place_id,
        place: l.place,
        placeKind: placeKinds[l.place_kind],
        component: l.component,
        state: l.state,
        stateLabel: pieceStates[l.state],
        milli,
        squareMilli: areaOf(milli, l.area_milli),
        since,
        days: daysBetween(since, day),
        idle: l.ownership === "RENTED" && l.state === "READY",
      };
    });
  return {
    projects: x.projects,
    places: placesOf(s, codes, true),
    asOf: day,
    set: set && { id: set.id, code: set.code, name: set.name },
    rows,
    // Own and rented have a total each. There is no total of both.
    totals: Object.fromEntries(
      Object.keys(ownerships)
        .filter((k) => !ownership || k === ownership)
        .map((k) => [k, side(layers.filter((l) => l.ownership === k))]),
    ),
  };
}
export const routes = [
  ["get", "/shut/home", shutView, shutHome],
  ["get", "/shut/stock", shutView, stockView],
];
