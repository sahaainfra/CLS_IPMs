// The daily progress report: filled from the records of the day, sent and
// approved. The maker writes the weather and the remarks and no figure. What the
// records of a day are is in dprSources.js, the pages are in dprPages.js.
import { createHash } from "node:crypto";
import {
  dprCreate,
  dprPath,
  dprSections,
  dprType,
  dprView,
  ownSections,
  weathers,
} from "../../../shared/siteDpr.js";
import { dprFlag as flag } from "../../../shared/site.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { atomic, instant } from "../updates/store.js";
import { contractOf, gather, nothing } from "./dprSources.js";
import { optionOf } from "./options.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  entryDay,
  hasRole,
  nextNumber,
  offlineFacts,
  sameVersion,
  siteOf,
  siteRecord,
  siteScope,
} from "./service.js";
export const dprs = "site_dprs";
// scope SITE only: `items` are the measured rows, for the progress of the drawing
// (ERP-376). Provisional when it is sent, counted when it is approved, taken back
// when it is returned. The ids of the rows stay the same all the way.
for (const step of ["submitted", "approved", "returned"])
  defineEvent("site.dpr." + step, {
    module: "site",
    fields: ["projectId", "docId", "docNo", "day", "scope", "rowIds", "items"],
  });
// The parts of a report: the table, the column that names the source row, what
// may be sent beside it and compared, and what makes two rows the same figure.
export const parts = {
  work: {
    table: "site_dpr_work",
    source: (r) => r.measure_id,
    typed: { doneMilli: "done_milli", plannedMilli: "planned_milli" },
    same: ["measure_id", "unit", "planned_milli", "done_milli"],
  },
  labour: {
    table: "site_dpr_labour",
    source: (r) => r.line_id,
    typed: {
      headcount: "headcount",
      manDaysMilli: "man_days_milli",
      otHoursMilli: "ot_hours_milli",
    },
    // A paper that is saved again has new lines with the same people.
    same: [
      "labour_id",
      "category",
      "work_order_id",
      "firm",
      "trade",
      "headcount",
      "man_days_milli",
      "ot_hours_milli",
    ],
  },
  materials: {
    table: "site_dpr_materials",
    source: (r) => r.grn_line_id ?? r.issue_id,
    typed: { quantityMilli: "quantity_milli" },
    same: ["direction", "source_id", "item_id", "unit", "quantity_milli"],
  },
  equipment: {
    table: "site_dpr_equipment",
    source: (r) => r.entry_id,
    typed: {
      workingMilli: "working_milli",
      idleMilli: "idle_milli",
      breakdownMilli: "breakdown_milli",
    },
    same: ["entry_id", "working_milli", "idle_milli", "breakdown_milli"],
  },
};
const others = {
  photos: { table: "site_dpr_photos", source: (r) => r.file_id },
  notes: {
    table: "site_dpr_notes",
    source: (r) => [r.kind, r.section, r.source_id ?? ""].join("|"),
  },
};
const stored = { ...parts, ...others };
const figure = (part, row) =>
  JSON.stringify(parts[part].same.map((k) => row[k] ?? null));
/** One word for all figures of a report. The page sends back what it showed. */
export const digestOf = (found) =>
  createHash("sha256")
    .update(
      Object.keys(parts)
        .map((p) => found[p].map((r) => figure(p, r)).sort().join())
        .join("|"),
    )
    .digest("hex")
    .slice(0, 20);
export const rowsOf = (g, part, id) =>
  g.s.all(
    `SELECT * FROM ${stored[part].table} WHERE company_id=? AND dpr_id=? AND deleted_at IS NULL ORDER BY position`,
    g.s.c,
    id,
  );
export const fillsItself = (g) =>
  optionOf(g.s, g.projectId, "site.opt.dpr_from_entries");
export const gathered = (g, row) =>
  fillsItself(g)
    ? gather(g, {
        day: row.day,
        siteId: row.site_id,
        makerId: row.scope === "SUPERVISOR" ? row.created_by : null,
      })
    : nothing();
/** The figures of a sent report that no longer stand in their records, and the
 * ones that came in after it. */
export function moved(g, row, found) {
  const out = { changed: [], later: [] };
  // Switched off since then: there is nothing to compare with.
  if (!fillsItself(g)) return out;
  for (const part of Object.keys(parts)) {
    const there = rowsOf(g, part, row.id),
      now = new Set(found[part].map((r) => figure(part, r))),
      then = new Set(there.map((r) => figure(part, r))),
      refs = (list) => list.map((r) => ({ part, ref: r.source_ref }));
    out.changed.push(...refs(there.filter((r) => !now.has(figure(part, r)))));
    out.later.push(...refs(found[part].filter((r) => !then.has(figure(part, r)))));
  }
  for (const k of Object.keys(out))
    out[k] = [...new Map(out[k].map((x) => [x.ref, x])).values()];
  // A record that changed is told once.
  out.later = out.later.filter((x) => !out.changed.some((y) => y.ref === x.ref));
  return out;
}
// A figure stands in its record. When the page sends one, it is the same or the
// call is refused.
function checkTyped(b, found) {
  for (const [part, { source, typed }] of Object.entries(parts)) {
    if (b[part] === undefined) continue;
    check(Array.isArray(b[part]) && b[part].length <= 500, 422, "Check the rows");
    for (const x of b[part]) {
      const row = found[part].find((r) => source(r) === x?.sourceId);
      check(row, 422, "This row has no record of the day");
      for (const [key, column] of Object.entries(typed))
        check(
          x[key] === undefined || (x[key] ?? null) === (row[column] ?? null),
          422,
          `The figure stands in ${row.source_ref}. Change it there.`,
        );
    }
  }
}
// Writes the rows. A row of the same source keeps its id; one that has no source
// any more goes.
function writeRows(g, id, found) {
  for (const [part, { table, source }] of Object.entries(stored)) {
    const old = new Map(rowsOf(g, part, id).map((r) => [source(r), r]));
    found[part].forEach((r, position) => {
      const was = old.get(source(r)),
        fields = { position, ...r };
      old.delete(source(r));
      if (!was || Object.keys(fields).some((k) => fields[k] !== was[k]))
        g.s.save(
          table,
          { ...(!was && { project_id: g.projectId, dpr_id: id }), ...fields },
          was,
        );
    });
    for (const r of old.values())
      g.s.save(table, { deleted_at: instant(g.deps) }, r);
  }
}
const remarkRows = (remarks) =>
  Object.entries(remarks).map(([section, text]) => ({
    section,
    kind: "REMARK",
    source_id: null,
    source_ref: null,
    text,
    facts_json: "{}",
  }));
export const remarksOf = (g, id) =>
  Object.fromEntries(
    rowsOf(g, "notes", id)
      .filter((n) => n.kind === "REMARK")
      .map((n) => [n.section, n.text]),
  );
// The remarks that were sent over those that stand there. An empty one goes.
function readRemarks(sent, there, scope) {
  if (sent === undefined) return there;
  check(
    sent && typeof sent === "object" && !Array.isArray(sent),
    422,
    "Check the remarks",
  );
  const out = { ...there };
  for (const [section, value] of Object.entries(sent)) {
    check(
      Object.hasOwn(dprSections, section) &&
        (scope === "SITE" || ownSections.includes(section)),
      422,
      "Check the remarks",
    );
    const text = textOf(value, "The text is too long", { most: 1000 });
    if (text) out[section] = text;
    else delete out[section];
  }
  return out;
}
function readWeather(b) {
  const out = {};
  if (b.weather !== undefined) {
    check(
      b.weather === null || Object.hasOwn(weathers, b.weather),
      422,
      "Choose the weather",
    );
    out.weather = b.weather;
  }
  if (b.temperatureC !== undefined) {
    check(
      b.temperatureC === null ||
        (Number.isInteger(b.temperatureC) &&
          b.temperatureC >= -30 &&
          b.temperatureC <= 60),
      422,
      "Check the temperature",
    );
    out.temperature_c = b.temperatureC;
  }
  return out;
}
// The Site Engineer makes the report of the site. Everybody else with the right
// makes the part of a supervisor.
const scopeOf = (g) => (hasRole(g.actor, "SE", g.projectId) ? "SITE" : "SUPERVISOR");
const reportOf = (g, { siteId, day, scope }) =>
  g.s.one(
    `SELECT * FROM site_dprs WHERE company_id=? AND project_id=? AND coalesce(site_id,'')=? AND day=? AND scope=? ${scope === "SITE" ? "" : "AND created_by=?"} AND deleted_at IS NULL`,
    g.s.c,
    g.projectId,
    siteId ?? "",
    day,
    scope,
    ...(scope === "SITE" ? [] : [g.actor.userId]),
  );
// One work is in one report: the whole project has one, or each site its own.
const onceOnly = (g, siteId, day) =>
  check(
    !g.s.one(
      `SELECT 1 FROM site_dprs WHERE company_id=? AND project_id=? AND day=? AND scope='SITE' AND site_id IS ${siteId ? "" : "NOT "}NULL AND deleted_at IS NULL`,
      g.s.c,
      g.projectId,
      day,
    ),
    409,
    siteId
      ? "The whole project has its report of this day"
      : "The sites have their own reports of this day",
  );
// `shown` answers the page for a report. The pages bring it, so that this file
// does not read them.
let shown = () => null;
export const showWith = (fn) => (shown = fn);
/** Fills the report of a day and keeps the weather and the remarks. POST site/dprs/prefill,
 * POST site/dprs and PUT site/dprs/:id. */
export function saveDpr(deps, { actor, params, query = {}, body: b = {} }, key) {
  return atomic(deps.db, () => {
    let g, row;
    if (params?.id)
      ({ row, ...g } = siteRecord(deps, actor, dprs, params.id, dprCreate, flag));
    else
      g = siteScope(deps, actor, b?.projectId ?? query.projectId, dprCreate, flag);
    b ??= {};
    let head = null;
    if (!row) {
      const day = entryDay(
          g,
          dayOf(b.day ?? b.date ?? query.date, "Check the date", { needed: true }),
        ),
        siteId = siteOf(g, b.siteId ?? query.siteId),
        scope = scopeOf(g);
      row = reportOf(g, { siteId, day, scope });
      if (!row && scope === "SITE") onceOnly(g, siteId, day);
      head = { day, site_id: siteId, scope };
      check(
        !row || (row.state === "DRAFT" && row.created_by === actor.userId),
        409,
        "This day has its report already",
      );
      // Filling again changes nothing that was written. An entry of the phone that
      // brings words over a report that is there shows both versions.
      if (row && ["weather", "temperatureC", "remarks", "send"].some((k) => b[k] !== undefined))
        sameVersion(row, b, () => shown(g, row));
    } else {
      check(row.state === "DRAFT", 409, "Only a draft can be changed");
      check(row.created_by === actor.userId, 403, "Only the maker can do this");
      sameVersion(row, b, () => shown(g, row));
    }
    const about = row ?? { ...head, created_by: actor.userId },
      found = gathered(g, about);
    checkTyped(b, found);
    const remarks = readRemarks(
        b.remarks,
        row ? remarksOf(g, row.id) : {},
        about.scope,
      ),
      id = g.s.save(
        dprs,
        {
          ...(!row && {
            project_id: g.projectId,
            reference: nextNumber(g, "DPR", key),
            ...head,
          }),
          ...contractOf(g, about.day),
          ...readWeather(b),
          ...offlineFacts(g, b.offline),
        },
        row,
      );
    writeRows(g, id, { ...found, notes: [...remarkRows(remarks), ...found.notes] });
    if (b.send === true)
      sendDpr(deps, { actor, params: { id }, body: { digest: b.digest } }, key + "-send");
    return { id };
  });
}
export function sendDpr(deps, { actor, params, body: b }, key) {
  const { row, ...g } = siteRecord(deps, actor, dprs, params?.id, dprCreate, flag);
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  return atomic(deps.db, () => {
    const found = gathered(g, row),
      remarks = remarksOf(g, row.id);
    // The page showed other figures than the records have now.
    check(
      b?.digest === undefined || b.digest === digestOf(found),
      409,
      "The records of the day changed. Look at the report again.",
    );
    check(
      Object.keys(remarks).length ||
        Object.keys(parts).some((p) => found[p].length),
      422,
      "Nothing is entered for this day. Write what happened.",
    );
    writeRows(g, row.id, {
      ...found,
      notes: [...remarkRows(remarks), ...found.notes],
    });
    g.s.save(
      dprs,
      {
        ...contractOf(g, row.day),
        state: "SUBMITTED",
        sent_at: instant(deps),
        sent_back: null,
      },
      row,
    );
    tell(g, row, "submitted");
    sendPaper(g, { type: dprType, id: row.id, number: row.reference }, key);
    return { id: row.id };
  });
}
function tell(g, row, step) {
  const work = row.scope === "SITE" ? rowsOf(g, "work", row.id) : [];
  emit(g.deps, g.actor, "site.dpr." + step, {
    projectId: g.projectId,
    docId: row.id,
    docNo: row.reference,
    day: row.day,
    scope: row.scope,
    rowIds: work.map((r) => r.id),
    items: work.map((r) => ({
      rowId: r.id,
      measureId: r.measure_id,
      activityId: r.activity_id,
      quantityMilli: r.done_milli,
      unit: r.unit,
    })),
  });
}
export function dprResolver(deps) {
  const paper = sitePaper(deps, {
    type: dprType,
    table: dprs,
    right: dprView,
    flag,
    link: (x) => dprPath + "?id=" + x.doc_id + "&project=" + x.project_id,
    context: (actor, projectId, id) => ({
      scope: siteRecord(deps, actor, dprs, id, dprView, flag).row.scope,
    }),
    approved(g, row) {
      g.s.save(
        dprs,
        { state: "APPROVED", approved_at: instant(g.deps) },
        row,
      );
      tell(g, row, "approved");
    },
    returned(g, row, words) {
      g.s.save(dprs, { state: "DRAFT", sent_back: words }, row);
      tell(g, row, "returned");
    },
    send: sendDpr,
  });
  return {
    ...paper,
    beforeAction(actor, x, task, action, body) {
      paper.beforeAction(actor, x, task, action, body);
      if (action !== "approve") return;
      // Nobody approves a figure that its record does not have any more.
      const { row, ...g } = siteRecord(deps, actor, dprs, x.doc_id, dprView, flag),
        found = gathered(g, row),
        { changed } = moved(g, row, found);
      check(
        !changed.length,
        409,
        `Changed after the report was sent: ${changed.map((c) => c.ref).join(", ")}. Send it back, so that it fills itself again.`,
      );
      // The progress of the drawing counts an approved report, so its work and its
      // labour are approved before it.
      const there = new Set(
          ["work", "labour"].flatMap((p) =>
            rowsOf(g, p, row.id).map((r) => r.source_ref),
          ),
        ),
        waits = found.pending.filter(
          (p) =>
            row.scope === "SITE" && p.state === "SUBMITTED" && there.has(p.ref),
        );
      check(
        !waits.length,
        409,
        `Not approved yet: ${waits.map((p) => p.ref).join(", ")}. The report is approved after them.`,
      );
    },
  };
}
