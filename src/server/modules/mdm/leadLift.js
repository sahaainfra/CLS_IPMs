// Lead and lift: a quarry 38 km away costs more than one 5 km away, and the tenth floor
// more than the first. The rate of a material includes some distance and some height;
// the server works out what comes on top, slab by slab, and keeps every step to show.
import {
  carriageBases,
  includedBases,
  leadPath,
  leadSources,
  liftBases,
} from "../../../shared/basicRates.js";
import { ownRateType, rateDraft, rateView, sameUnit } from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import { companyPaper, filedUnder } from "../../platform/workflow/companyPapers.js";
import { bdOption } from "../bd/options.js";
import { check, valid } from "../eng/validators.js";
import { scale } from "../est/analysis.js";
import { date } from "../hr/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { basicRight, placeName, placeOf, rateAt, ratesAt } from "./basicRates.js";
import { nextReference } from "./basicSheets.js";
import { sendForRelease } from "./books.js";
import { draftOf, isDraft, optional } from "./circulars.js";
import { rateGate } from "./rates.js";
import { dayOf, holding } from "./sorLibrary.js";
const table = "ra_lead_lift",
  missing = "Lead or lift unavailable",
  floorsShown = 5;
const leadOn = (s) => bdOption(s, "bd.rates.lead_lift") === true;
// ---------- the working ----------
// The carriage of the road beyond what the rate includes. A slab holds up to its
// distance, the last one without an end; each kilometre is paid at its own slab.
// Metres of road, paise for a kilometre and for the quantity of the row.
export function leadWorking(leadM, includedM, slabs) {
  let at = includedM,
    start = 0,
    paise = 0;
  const parts = [];
  for (const x of slabs) {
    const end = x.toM ?? Infinity,
      metres = Math.min(leadM, end) - Math.max(at, start);
    if (metres > 0) {
      const amount = scale(x.paise, metres, 1000);
      parts.push({ metres, paise: x.paise, amount });
      paise += amount;
    }
    start = end;
  }
  return { extraM: Math.max(0, leadM - includedM), parts, paise };
}
// Whole floors, or metres of height in millimetres.
export const liftWorking = (height, included, basis, paise) => {
  const extra = Math.max(0, height - included);
  return { extra, paise: basis === "FLOOR" ? paise * extra : scale(paise, extra, 1000) };
};
// ---------- what holds at a place ----------
const columns = "l.*,CASE WHEN l.city IS NULL THEN 2 ELSE 1 END AS far";
function inForce(s, place, day) {
  const seen = new Set();
  return s
    .all(
      `SELECT ${columns} FROM ra_lead_lift l WHERE l.company_id=? AND l.state='APPROVED' AND l.deleted_at IS NULL AND l.effective_from<=? AND l.state_code=? AND (l.city IS NULL OR l.city=? COLLATE NOCASE)
       ORDER BY l.kind,far,l.effective_from DESC,l.updated_at DESC`,
      s.c,
      day,
      place.state,
      place.city,
    )
    .filter((l) => {
      const key = [l.kind, l.code ?? "", l.kind === "LIFT" ? l.unit : ""].join("|");
      return !seen.has(key) && seen.add(key);
    })
    .sort((x, y) => (x.name ?? "").localeCompare(y.name ?? "") || x.unit.localeCompare(y.unit));
}
const nameOfPlace = (s, l) => placeName(s, { state: l.state_code, city: l.city });
function shown(s, l, place, day) {
  const base = {
    id: l.id,
    version: l.version,
    reference: l.reference,
    kind: l.kind,
    state: l.state,
    stateCode: l.state_code,
    city: l.city,
    place: nameOfPlace(s, l),
    code: l.code,
    name: l.name,
    unit: l.unit,
    perMilli: l.per_milli,
    included: l.included,
    includedBasis: l.included_basis,
    includedNote: l.included_note,
    effective: l.effective_from,
    note: l.note,
    mine: l.created_by === s.me && isDraft(l),
  };
  if (l.kind === "LIFT")
    return {
      ...base,
      liftBasis: l.lift_basis,
      liftPaise: l.lift_paise,
      // The next floors, or the next metres, one by one.
      table: Array.from({ length: floorsShown }, (_, i) => {
        const step = l.lift_basis === "FLOOR" ? 1 : 1000,
          at = l.included + (i + 1) * step;
        return { at: at / step, paise: liftWorking(at, l.included, l.lift_basis, l.lift_paise).paise };
      }),
    };
  const slabs = JSON.parse(l.slabs_json),
    working = leadWorking(l.lead_m, l.included, slabs.list),
    rate = rateAt(s, place, l.code, day);
  return {
    ...base,
    sourceKind: l.source_kind,
    sourceName: l.source_name,
    leadM: l.lead_m,
    slabs,
    ...working,
    // The rate at the source with its carriage, where both are told for one unit.
    atSite:
      rate?.at_source && sameUnit(rate.unit, l.unit) && l.per_milli === 1000
        ? { rate: rate.rate_paise, paise: rate.rate_paise + working.paise }
        : null,
  };
}
// GET mdm/lead-lift?state=&city=&id=
export function listLeadLift(deps, a, q = {}) {
  const s = basicRight(deps, a),
    day = dayOf(deps, q.date),
    places = s
      .all(
        `SELECT state_code state,city,count(*) n FROM ra_lead_lift WHERE company_id=? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL GROUP BY state_code,city COLLATE NOCASE ORDER BY city IS NULL,city,state_code`,
        s.c,
      )
      .map((p) => ({ level: p.city ? "CITY" : "STATE", state: p.state, city: p.city, name: placeName(s, p) })),
    opened = q.id ? valid(q.id) && s.find(table, q.id) : null;
  check(!q.id || opened, 404, missing);
  const place = opened
      ? placeOf(s, { state: opened.state_code, city: opened.city })
      : q.state
        ? placeOf(s, { state: q.state, city: q.city })
        : (places[0] ?? null),
    on = leadOn(s),
    list = place && on ? inForce(s, place, day).map((l) => shown(s, l, place, day)) : [],
    drafting = can(a, rateDraft) && on;
  return {
    day,
    on,
    place: place && { ...place, name: placeName(s, place) },
    places,
    rows: list.filter((l) => l.kind === "LEAD"),
    lifts: list.filter((l) => l.kind === "LIFT"),
    open: place
      ? s
          .all(
            `SELECT l.*,(SELECT name FROM iam_users u WHERE u.id=l.created_by) maker FROM ra_lead_lift l WHERE l.company_id=? AND l.state_code=? AND l.city IS ? COLLATE NOCASE AND l.state IN ('DRAFT','SUBMITTED','RETURNED') AND l.deleted_at IS NULL ORDER BY l.created_at DESC`,
            s.c,
            place.state,
            place.city,
          )
          .map((l) => ({ ...shown(s, l, place, day), maker: l.maker }))
      : [],
    opened: opened && shown(s, opened, place, day),
    // What a lead can be written for: the materials with a basic rate at the place.
    materials: place
      ? ratesAt(s, place, day)
          .filter((r) => r.kind === "MATERIAL")
          .map((r) => ({ code: r.code, name: r.name, unit: r.unit }))
          .sort((x, y) => x.name.localeCompare(y.name))
      : [],
    analyses: analysesOf(s, a),
    canDraft: drafting,
    project: filedUnder(s),
  };
}
// ---------- one item ----------
const analysesOf = (s, a) =>
  s
    .all(
      "SELECT id,source_code code,title,project_id project FROM est_documents WHERE company_id=? AND kind='ANALYSIS' AND state='RELEASED' AND deleted_at IS NULL ORDER BY source_code,revision DESC",
      s.c,
    )
    .filter((r) => can(a, rateView, { projectId: r.project }));
// GET mdm/lead-lift/item?analysisId=&state=&city=&height= : the carriage and the lift in
// one unit of an item, from the quantities of its rate analysis.
export function itemExtra(deps, a, q = {}) {
  const s = basicRight(deps, a),
    day = dayOf(deps, q.date),
    place = placeOf(s, { state: q.state, city: q.city }),
    height = Number(q.height || 0),
    r = valid(q.analysisId) && s.find("est_documents", q.analysisId);
  check(r?.kind === "ANALYSIS" && can(a, rateView, { projectId: r.project_id }), 404, "Analysis unavailable");
  check(leadOn(s), 422, "Lead and lift are switched off");
  check(Number.isInteger(height) && height >= 0 && height <= 200, 422, "Check the floor or the height");
  const basis = JSON.parse(r.settings || "{}"),
    basisMilli = basis.basisMilli || 1000,
    all = inForce(s, place, day),
    lines = s.all(
      "SELECT l.label,l.unit,l.quantity_milli,l.waste_pct_milli,l.resource_type,c.code FROM est_resources l LEFT JOIN mdm_catalog c ON c.id=l.rate_id WHERE l.company_id=? AND l.analysis_id=? AND l.deleted_at IS NULL ORDER BY l.created_at,l.rowid",
      s.c,
      r.id,
    ),
    rows = lines.flatMap((l) => {
      const quantityMilli = scale(l.quantity_milli, 100000 + (l.waste_pct_milli || 0), 100000),
        of = (x, paise) => scale(paise, quantityMilli, x.per_milli),
        lead = all.find((x) => x.kind === "LEAD" && x.code === l.code && sameUnit(x.unit, l.unit)),
        fits = all.filter((x) => x.kind === "LIFT" && sameUnit(x.unit, l.unit)),
        lift = ["LABOUR", "EQUIPMENT"].includes(l.resource_type)
          ? null
          : (fits.find((x) => x.code && x.code === l.code) ?? fits.find((x) => !x.code)),
        leadPaise = lead ? of(lead, leadWorking(lead.lead_m, lead.included, JSON.parse(lead.slabs_json).list).paise) : 0,
        liftPaise = lift
          ? of(lift, liftWorking(lift.lift_basis === "FLOOR" ? height : height * 1000, lift.included, lift.lift_basis, lift.lift_paise).paise)
          : 0;
      return lead || lift ? [{ label: l.label, unit: l.unit, quantityMilli, leadPaise, liftPaise }] : [];
    }),
    total = rows.reduce((n, x) => n + x.leadPaise + x.liftPaise, 0);
  return {
    analysis: { id: r.id, code: r.source_code, title: r.title, unit: basis.unit || basis.basis?.split(" ")[1] || "", basisMilli },
    height,
    rows,
    paise: scale(total, 1000, basisMilli),
  };
}
// ---------- a draft ----------
const metres = (km) => (typeof km === "number" && Number.isFinite(km) ? Math.round(km * 1000) : NaN);
// A slab of the book takes its rate from the carriage chapter; one of our own is typed.
function readSlabs(s, b, day) {
  const list = b.slabs;
  check(Object.hasOwn(carriageBases, b.carriageBasis ?? ""), 422, "Say where the carriage rate comes from");
  check(Array.isArray(list) && list.length > 0 && list.length <= 12, 422, "Add a slab of distance");
  const read = list.map((x, i) => {
    const last = i === list.length - 1,
      toM = last && x?.toKm == null ? null : metres(x?.toKm);
    check(toM === null || (toM > 0 && (i === 0 || toM > metres(list[i - 1].toKm))), 422, "Each slab ends farther than the one before");
    if (b.carriageBasis === "TRANSPORT") {
      check(Number.isSafeInteger(x.paise) && x.paise > 0, 422, "Check the carriage rate");
      return { toM, paise: x.paise };
    }
    const item =
      valid(x?.itemId) &&
      s.one(
        "SELECT i.code,i.unit,i.rate_paise,b.code book,b.year_label year FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE i.company_id=? AND i.id=? AND b.company_wide=1 AND b.state IN ('APPROVED','SUPERSEDED') AND b.effective_from<=? AND i.rate_kind='RATE' AND i.is_deleted_in_edition=0 AND i.deleted_at IS NULL",
        s.c,
        x.itemId,
        day,
      );
    check(item, 422, "Choose the carriage item of a released book");
    return { toM, paise: item.rate_paise, itemId: x.itemId, item: [item.book, item.year, item.code].join(" ") };
  });
  check(read.at(-1).toM === null, 422, "The last slab has no end");
  return JSON.stringify({ basis: b.carriageBasis, list: read });
}
export function saveLeadLift(deps, a, b, state = "DRAFT") {
  const s = basicRight(deps, a, rateDraft),
    old = draftOf(s, table, b ?? {}, missing),
    day = today(deps),
    lead = b?.kind === "LEAD",
    place = placeOf(s, { state: b?.state, city: b?.city });
  check(leadOn(s), 422, "Lead and lift are switched off");
  check(["LEAD", "LIFT"].includes(b?.kind) && (!old || old.kind === b.kind), 422, "Choose lead or lift");
  check(place.level !== "CENTRAL", 422, "Choose the state");
  const known = b.code ? rateAt(s, place, b.code, day) : null;
  check(b.code ? known?.kind === "MATERIAL" : !lead, 422, "Choose a material with a basic rate at this place");
  const unit = known?.unit ?? b.unit;
  check(
    valid(unit) && unit.length <= 20 && date(b.effective) && Object.hasOwn(includedBases, b.includedBasis ?? ""),
    422,
    "Check the unit, the date and what the rate includes",
  );
  const perMilli = b.perMilli ?? 1000;
  check(Number.isSafeInteger(perMilli) && perMilli > 0 && perMilli <= 1e9, 422, "Check the quantity");
  const row = {
    kind: b.kind,
    state_code: place.state,
    city: place.city,
    code: known?.code ?? null,
    name: known?.name ?? null,
    unit,
    per_milli: perMilli,
    included_basis: b.includedBasis,
    included_note: optional(b.includedNote),
    effective_from: b.effective,
    note: optional(b.note),
  };
  if (lead) {
    const leadM = metres(b.leadKm),
      included = metres(b.includedKm);
    check(leadM > 0 && leadM <= 3000000 && included >= 0 && included <= 3000000, 422, "Check the distance");
    check(Object.hasOwn(leadSources, b.sourceKind ?? ""), 422, "Choose the source");
    Object.assign(row, {
      lead_m: leadM,
      included,
      source_kind: b.sourceKind,
      source_name: optional(b.sourceName, 120),
      slabs_json: readSlabs(s, b, day),
    });
  } else {
    check(Object.hasOwn(liftBases, b.liftBasis ?? ""), 422, "Choose floors or metres");
    const included = b.liftBasis === "FLOOR" ? b.included : metres(b.included);
    check(
      Number.isSafeInteger(included) && included >= 0 && included <= 1000000 && Number.isSafeInteger(b.liftPaise) && b.liftPaise > 0,
      422,
      "Check the height and the rate of the lift",
    );
    Object.assign(row, { lift_basis: b.liftBasis, included, lift_paise: b.liftPaise });
  }
  return atomic(deps.db, () => ({
    id: s.save(
      table,
      { ...row, ...(!old && { filed_under: filedUnder(s), reference: nextReference(s, table, "LL"), state }) },
      old,
    ),
  }));
}
export function releaseLeadLift(deps, a, id, key) {
  const s = basicRight(deps, a, rateDraft),
    row = valid(id) && s.find(table, id);
  check(row, 404, missing);
  check(row.created_by === s.me, 403, "Only the maker can do this");
  sendForRelease(deps, a, row, { docNo: row.reference, projectId: row.filed_under, type: ownRateType }, key);
  return { id };
}
export function postLeadLift(deps, a, b, key) {
  return atomic(deps.db, () => {
    const { id } = saveLeadLift(deps, a, b);
    if (b.send === true) releaseLeadLift(deps, a, id, key + ":send");
    return { id };
  });
}
// The items of a carriage chapter, for the slabs of a book.
export function carriageItems(deps, a, q = {}) {
  const s = basicRight(deps, a);
  check(valid(q.search), 422, "Write what to look for");
  return {
    rows: s.all(
      "SELECT i.id,i.code,i.full_description words,i.unit,i.rate_paise paise,b.code book,b.year_label year FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id AND b.company_wide=1 AND b.state='APPROVED' AND b.deleted_at IS NULL WHERE i.company_id=? AND i.deleted_at IS NULL AND i.rate_kind='RATE' AND i.is_deleted_in_edition=0 AND EXISTS (SELECT 1 FROM ra_sor_chapters c WHERE c.book_id=b.id AND c.code=i.chapter_id AND c.title LIKE '%carriage%' AND c.deleted_at IS NULL) AND (i.code LIKE ? ESCAPE '\\' OR i.full_description LIKE ? ESCAPE '\\') ORDER BY b.code,coalesce(i.sort_key,i.code) LIMIT 20",
      s.c,
      holding(q.search),
      holding(q.search),
    ),
  };
}
export const leadPaper = (deps) =>
  companyPaper(deps, {
    type: ownRateType,
    table,
    canView: (a) => rateGate(deps, a.companyId) && can(a, rateView),
    submitContext: (a) => ({ commercial: a.roles.some((r) => r.code === "ESTMGR") }),
    card: (d) => ({ link: leadPath + "?id=" + d.doc_id }),
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        l = s.find(table, d.doc_id);
      return {
        leadLift: [l.kind, nameOfPlace(s, l), l.name, l.unit, l.per_milli, l.source_kind, l.source_name, l.lead_m, l.included, l.included_basis, l.slabs_json, l.lift_basis, l.lift_paise, l.effective_from, l.note],
      };
    },
  });
