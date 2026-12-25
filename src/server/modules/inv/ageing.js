import { can } from "../../platform/authz/index.js";
import {
  ageBuckets,
  ageingDefaults,
  ageingFlag as flag,
  ageingKind,
  ageingPath,
  ageingSettings,
  ageingView,
  allCategories,
  bands,
  countCreate,
  damagedBin,
  issueType,
  openingType,
  placeKey,
  storesReport,
  transferType,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { settingFor, settingRow, valuesOf } from "./ageingSettings.js";
import { share, unitOf } from "./posting.js";
import { reducedOf } from "./reductionBook.js";
import { chooseProject, invScope, quantity } from "./service.js";
// How long an item has not moved, what it lost of its value and what to do with
// it. A receipt does not make old stock young again.
const apart = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const marks = (list) => list.map(() => "?").join();
// The days an item came in and went out last, and the day its age counts from:
// its last issue or transfer out, else the day it came. An item that ran out
// starts again with its next receipt.
function datesOf(s, storeId, itemId) {
  const moves = s.all(
      `SELECT seq,moved_on,doc_type,in_milli,out_milli,balance_milli FROM inv_stock_moves
       WHERE company_id=? AND store_id=? AND item_id=? AND coalesce(bin,'')<>? AND (in_milli>0 OR out_milli>0) ORDER BY seq`,
      s.c,
      storeId,
      itemId,
      damagedBin,
    ),
    empty = moves.findLastIndex((m) => m.balance_milli === 0),
    now = moves.slice(empty + 1),
    first = now[0],
    out = (list) =>
      list
        .filter(
          (m) => m.out_milli && [issueType, transferType].includes(m.doc_type),
        )
        .map((m) => m.moved_on)
        .sort()
        .at(-1) ?? null,
    opening =
      first?.doc_type === openingType &&
      s.one(
        `SELECT coalesce(l.last_moved_on,o.as_of) AS day FROM inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id
         WHERE l.company_id=? AND l.store_id=? AND l.item_id=? AND o.state='APPROVED' AND l.deleted_at IS NULL ORDER BY day DESC LIMIT 1`,
        s.c,
        storeId,
        itemId,
      )?.day;
  return {
    since: out(now) ?? (opening || first?.moved_on) ?? null,
    lastOut:
      out(moves) ?? (opening && opening < first.moved_on ? opening : null),
    lastReceipt:
      moves
        .filter(
          (m) =>
            m.in_milli &&
            [openingType, "INV_GRN", transferType].includes(m.doc_type),
        )
        .map((m) => m.moved_on)
        .sort()
        .at(-1) ?? null,
  };
}
// What this month takes off: a part of the original cost, never below the floor.
export const monthly = (cost, reduced, rate, floor) =>
  Math.max(
    0,
    Math.min(
      share(cost, Math.round(rate * 100), 10000),
      cost - share(cost, Math.round(floor * 100), 10000) - reduced,
    ),
  );
export function ageOf(g, k, day = today(g.deps)) {
  const { s } = g,
    item = s.one(
      "SELECT i.name,i.code,p.category_code AS category,p.shelf_life_days AS shelf FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.id=?",
      s.c,
      k.item_id,
    ),
    rule = settingFor(s, item.category),
    { since, ...dates } = datesOf(s, k.store_id, k.item_id),
    days = since ? Math.max(0, apart(since, day)) : 0,
    // Cement and the like follow their shelf life.
    band = item.shelf
      ? "SHELF"
      : days >= rule.nonMovingDays
        ? "NON_MOVING"
        : days >= rule.slowDays
          ? "SLOW"
          : "MOVING",
    rate = { SLOW: rule.slowRate, NON_MOVING: rule.nonMovingRate }[band] ?? 0,
    cost = k.value_paise,
    reduced = Math.min(cost, reducedOf(s, k.store_id, k.item_id));
  return {
    id: placeKey(k.store_id, k.item_id),
    storeId: k.store_id,
    itemId: k.item_id,
    item: item.name,
    code: item.code,
    category: item.category,
    unit: unitOf(s, k.item_id),
    quantityMilli: k.quantity_milli,
    ...dates,
    since,
    days,
    band,
    rate,
    floor: rule.floor,
    costPaise: cost,
    reducedPaise: reduced,
    currentPaise: cost - reduced,
    proposedPaise: monthly(cost, reduced, rate, rule.floor),
  };
}
export const agedStock = (g, storeId = "") =>
  g.s
    .all(
      `SELECT k.store_id,k.item_id,k.quantity_milli,k.value_paise FROM inv_stock k JOIN inv_stores x ON x.id=k.store_id JOIN mdm_items i ON i.id=k.item_id
       WHERE k.company_id=? AND k.project_id=? AND k.quantity_milli>0 AND (?='' OR k.store_id=?) AND k.deleted_at IS NULL ORDER BY x.code,i.name,i.id`,
      g.s.c,
      g.projectId,
      storeId,
      storeId,
    )
    .map((k) => ageOf(g, k));
export const reductionOf = (s, projectId, month) =>
  s.one(
    "SELECT * FROM inv_value_reductions WHERE company_id=? AND project_id=? AND month=? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
    s.c,
    projectId,
    month,
  );
const waste = (r) => r.band === "SLOW" || r.band === "NON_MOVING";
export function listAgeing(deps, actor, query = {}) {
  const { projectId = "all", storeId = "", band = "" } = query,
    { projects } = chooseProject(deps, actor, projectId, ageingView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Stores access denied");
  check(!band || Object.hasOwn(bands, band), 422, "Choose a band");
  const day = today(deps),
    month = day.slice(0, 7),
    s = store(deps, actor),
    codes = chosen.map((p) => p.code),
    stores = s.all(
      `SELECT id,project_id AS project,name FROM inv_stores WHERE company_id=? AND project_id IN (${marks(codes)}) AND deleted_at IS NULL ORDER BY project_id,code`,
      s.c,
      ...codes,
    );
  check(
    !storeId || stores.some((x) => x.id === storeId),
    403,
    "Stores access denied",
  );
  const rows = codes.flatMap((project) => {
      const g = invScope(deps, actor, project, ageingView, flag),
        values = can(actor, storesReport, { projectId: project }),
        run = reductionOf(s, project, month),
        notes = s.all(
          "SELECT id,store_id,item_id,band,since FROM inv_ageing_notes WHERE company_id=? AND project_id=? AND user_id=? AND seen_on IS NULL AND deleted_at IS NULL",
          s.c,
          project,
          s.me,
        );
      return agedStock(g, storeId).map((r) => ({
        ...r,
        project,
        store: stores.find((x) => x.id === r.storeId).name,
        ...(!values && {
          costPaise: null,
          reducedPaise: null,
          currentPaise: null,
        }),
        // The month has its document already.
        proposedPaise: values && !run ? r.proposedPaise : null,
        document:
          waste(r) && run ? { id: run.id, reference: run.reference } : null,
        noteId:
          notes.find(
            (n) =>
              n.store_id === r.storeId &&
              n.item_id === r.itemId &&
              n.band === r.band &&
              n.since === r.since,
          )?.id ?? null,
        canWriteOff:
          waste(r) && can(actor, countCreate, { projectId: project }),
      }));
    }),
    seen = rows.every((r) => r.costPaise !== null),
    bucketOf = (days) => ageBuckets.findLastIndex(([, from]) => days >= from),
    sum = (list, key) => (seen ? list.reduce((n, r) => n + r[key], 0) : null);
  return {
    projects,
    stores,
    day,
    buckets: ageBuckets.map(([label], i) => {
      const list = rows.filter((r) => bucketOf(r.days) === i),
        units = Map.groupBy(list, (r) => r.unit);
      return {
        label,
        items: list.length,
        costPaise: sum(list, "costPaise"),
        // Quantities of different units are never added up.
        quantities: [...units].map(([unit, of]) => ({
          unit,
          quantityMilli: of.reduce((n, r) => n + r.quantityMilli, 0),
        })),
      };
    }),
    counts: Object.fromEntries(
      Object.keys(bands).map((key) => [
        key,
        rows.filter((r) => r.band === key).length,
      ]),
    ),
    totals: {
      costPaise: sum(rows, "costPaise"),
      reducedPaise: sum(rows, "reducedPaise"),
      currentPaise: sum(rows, "currentPaise"),
      proposedPaise: seen
        ? rows.reduce((n, r) => n + (r.proposedPaise ?? 0), 0)
        : null,
    },
    rows: rows
      .filter((r) => !band || r.band === band)
      .sort((a, b) => waste(b) - waste(a) || b.days - a.days),
  };
}
// ---------- settings ----------
export function ageingRules(deps, actor) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  check(can(actor, ageingView), 403, "Stores access denied");
  const s = store(deps, actor),
    shown = (category, name, r) => ({
      category,
      name,
      ...(r ? valuesOf(r) : ageingDefaults),
      source: r ? "Changed" : "Default",
      by: r ? (s.person(r.updated_by)?.name ?? null) : null,
      at: r?.updated_at ?? null,
    }),
    named = s.all(
      "SELECT code,min(name) AS name FROM mdm_catalog WHERE company_id=? AND page='categories' AND deleted_at IS NULL GROUP BY code ORDER BY 2",
      s.c,
    );
  return {
    rows: [
      shown(allCategories, "All items", settingRow(s, allCategories)),
      ...named
        .map((c) => ({ c, r: settingRow(s, c.code) }))
        .filter(({ r }) => r)
        .map(({ c, r }) => shown(c.code, c.name, r)),
    ],
    categories: named,
    canEdit: can(actor, ageingSettings) && can(actor, "fin.change.create"),
    waiting: s.all(
      `SELECT DISTINCT c.id,c.reference FROM fin_change_items i JOIN fin_changes c ON c.id=i.change_id
       WHERE i.company_id=? AND i.kind=? AND c.state IN ('SUBMITTED','RETURNED') AND i.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.reference`,
      s.c,
      ageingKind,
    ),
  };
}
// ---------- needs-you ----------
// An item that became slow is told to the store and its Project Manager, one
// that stopped moving to the Project Manager and the Procurement Manager. Once.
const told = { SLOW: ["SK", "PM"], NON_MOVING: ["PM", "PROCMGR"] };
export function noteAgeing(deps, actor) {
  if (!isEnabled(deps.db, flag, deps.config.mode, actor.companyId)) return;
  const s = store(deps, actor);
  for (const { code } of s.all(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  )) {
    const g = { deps, actor, s, projectId: code };
    atomic(deps.db, () => {
      for (const r of agedStock(g).filter(waste))
        for (const role of told[r.band]) {
          const user = s.role(role, code)?.id;
          if (
            user &&
            !s.one(
              "SELECT 1 FROM inv_ageing_notes WHERE company_id=? AND store_id=? AND item_id=? AND band=? AND since=? AND user_id=? AND deleted_at IS NULL",
              s.c,
              r.storeId,
              r.itemId,
              r.band,
              r.since,
              user,
            )
          )
            s.save("inv_ageing_notes", {
              project_id: code,
              store_id: r.storeId,
              item_id: r.itemId,
              band: r.band,
              since: r.since,
              user_id: user,
            });
        }
    });
  }
}
export function ageingNeeds(g) {
  const { s, actor, projectId } = g;
  if (!isEnabled(g.deps.db, flag, g.deps.config.mode, s.c)) return [];
  return s
    .all(
      `SELECT n.id,n.band,n.since,n.created_at,n.store_id,n.item_id,x.name AS store,i.name AS item,k.quantity_milli AS milli,k.value_paise FROM inv_ageing_notes n
       JOIN inv_stock k ON k.store_id=n.store_id AND k.item_id=n.item_id JOIN inv_stores x ON x.id=n.store_id JOIN mdm_items i ON i.id=n.item_id
       WHERE n.company_id=? AND n.project_id=? AND n.user_id=? AND n.seen_on IS NULL AND n.deleted_at IS NULL AND k.quantity_milli>0 ORDER BY n.created_at,n.id`,
      s.c,
      projectId,
      actor.userId,
    )
    .filter((n) => {
      // Stock that moved again needs nobody.
      const now = ageOf(g, {
        ...n,
        quantity_milli: n.milli,
      });
      return now.band === n.band && now.since === n.since;
    })
    .map((n) => ({
      id: n.id,
      title: `${n.item} · ${bands[n.band]}`,
      detail: `${n.store}: ${quantity(n.milli)} ${unitOf(s, n.item_id)}, no movement since ${n.since}. ${
        n.band === "SLOW"
          ? "Use it or find a site that needs it"
          : "Do not buy more. Use or sell what is there"
      }`,
      since: n.created_at,
      link:
        ageingPath +
        "?" +
        new URLSearchParams({
          project: projectId,
          id: placeKey(n.store_id, n.item_id),
        }),
    }));
}
export function seeAgeing(deps, actor, id) {
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor),
    n = valid(id) && s.find("inv_ageing_notes", id);
  check(n && n.user_id === s.me, 404, "Note unavailable");
  invScope(deps, actor, n.project_id, ageingView, flag);
  if (!n.seen_on) s.save("inv_ageing_notes", { seen_on: today(deps) }, n);
  return { id };
}
