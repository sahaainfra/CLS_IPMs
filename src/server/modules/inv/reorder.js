import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { fullDate } from "../../../shared/longDate.js";
import {
  issueType,
  ledgerView,
  openingType,
  placeKey,
  quietDays,
  reorderEdit,
  reorderPath,
  reorderType,
  stockFlag as flag,
  stockWords,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { cardScope } from "../proc/cards.js";
import { factorOf, fromBaseUp } from "../mdm/units.js";
import { createIndent, dropDraft } from "../proc/indents.js";
import { leadDays } from "../proc/plans.js";
import { atomic, offset, store, today } from "../updates/store.js";
import { incoming, levels, moving, proposals } from "./coming.js";
import { sources } from "./cover.js";
import { placeOf } from "./grns.js";
import { chooseProject, invScope, quantity } from "./service.js";
import { stockCell } from "./stockBySite.js";
import { expiredLots } from "./uses.js";
const apart = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const inProject = (g, sql, ...args) =>
  g.s.all(sql, g.s.c, g.projectId, ...args);
// ---------- what an item of a store needs ----------
// What is read once for a project and then used for each of its items.
export function projectFacts(
  g,
  { due = incoming(g), transit = moving(g) } = {},
) {
  const byPlace = (rows) =>
    new Map(rows.map((r) => [placeKey(r.store_id, r.item_id), r]));
  return {
    day: today(g.deps),
    due,
    transit,
    levels: byPlace(levels(g)),
    proposals: byPlace(proposals(g)),
    // Lines of a purchase plan that nobody has bought yet.
    plans: inProject(
      g,
      `SELECT l.item_id,l.wbs_code,l.quantity_milli AS milli,l.unit,l.need_by,l.order_by,p.id,p.reference FROM proc_purchase_plan_lines l
       JOIN proc_purchase_plans p ON p.id=l.plan_id WHERE l.company_id=? AND l.project_id=? AND p.state IN ('SUBMITTED','APPROVED')
       AND l.indent_id IS NULL AND l.order_id IS NULL AND l.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY coalesce(l.order_by,l.need_by),p.reference`,
    ),
    // Draft indents, and which of them came from a suggestion.
    drafts: inProject(
      g,
      `SELECT DISTINCT i.id,i.reference,i.raised_by,i.created_at,u.name,l.item_id,x.store_id FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id
       JOIN iam_users u ON u.id=i.raised_by LEFT JOIN inv_reorder_suggestions x ON x.indent_id=i.id AND x.deleted_at IS NULL
       WHERE l.company_id=? AND l.project_id=? AND i.state='DRAFT' AND l.item_id IS NOT NULL AND l.deleted_at IS NULL AND i.deleted_at IS NULL ORDER BY i.reference`,
    ),
  };
}
const itemOf = (s, id) =>
  s.one(
    `SELECT i.id,i.code,i.name,i.in_use,i.project_id,coalesce(p.stock_unit,p.unit) AS unit,p.shelf_life_days,p.category_code FROM mdm_items i
     LEFT JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.id=? AND i.deleted_at IS NULL`,
    s.c,
    id,
  );
// The day the item last moved. What was counted before the ERP brings its own.
function lastMoved(s, storeId, itemId) {
  const here = [s.c, storeId, itemId];
  return (
    s.one(
      "SELECT max(moved_on) AS day FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND doc_type<>?",
      ...here,
      openingType,
    ).day ??
    s.one(
      `SELECT max(coalesce(l.last_moved_on,o.as_of)) AS day FROM inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id
       WHERE l.company_id=? AND l.store_id=? AND l.item_id=? AND o.state='APPROVED' AND l.deleted_at IS NULL`,
      ...here,
    ).day
  );
}
// A lot goes out first once half of its life is over, or will be over before
// the stock is used up.
const useFirst = (s, storeId, item, day, days) =>
  !!item.shelf_life_days &&
  !!s.one(
    "SELECT 1 FROM inv_lots WHERE company_id=? AND store_id=? AND item_id=? AND quantity_milli>0 AND made_on<? AND deleted_at IS NULL LIMIT 1",
    s.c,
    storeId,
    item.id,
    offset(day, Math.floor(days ?? 0) - Math.floor(item.shelf_life_days / 2)),
  );
export function placeFacts(g, facts, storeId, itemId) {
  const { s } = g,
    { day } = facts,
    item = itemOf(s, itemId),
    cell = stockCell(s, storeId, itemId, day),
    level = facts.levels.get(placeKey(storeId, itemId)) ?? null,
    used = cell.usedMilli,
    lasts = (milli) => (used ? (milli * 14) / used : null);
  const road = facts.transit.filter(
      (t) =>
        t.to_store_id === storeId && (t.to_item_id ?? t.item_id) === itemId,
    ),
    transitMilli = sum(road, "milli"),
    withTransit = lasts(cell.freeMilli + transitMilli),
    runsOutOn =
      withTransit === null ? null : offset(day, Math.floor(withTransit));
  const orders = facts.due
    .filter((d) => d.item_id === itemId)
    .map((d) => {
      const late = d.due_on < day,
        promised = late && d.promised_on >= day ? d.promised_on : null;
      return {
        kind: "ORDER",
        id: d.order_id,
        reference: d.reference,
        quantityMilli: d.milli,
        unit: d.unit,
        // Nobody can count on a day that is over.
        on: late ? promised : d.due_on,
        late,
        promised: !!promised,
      };
    })
    .sort((a, b) => (a.on ?? "9999").localeCompare(b.on ?? "9999"));
  const nextOn = orders[0]?.on ?? null,
    lead = level?.lead_days ?? leadDays(g, itemId, item.category_code),
    moved = lastMoved(s, storeId, itemId),
    allReserved =
      cell.quantityMilli > 0 && cell.freeMilli === 0 && cell.reservedMilli > 0;
  // Without a day for the next load, the item must last until a new order can
  // arrive.
  const runsOut =
    withTransit !== null &&
    !allReserved &&
    (nextOn ? runsOutOn < nextOn : lead !== null && withTransit < lead);
  const words = [
    expiredLots(s, storeId, itemId, day).length > 0 && "EXPIRED",
    allReserved && "RESERVED",
    runsOut && "RUNS_OUT",
    level && cell.quantityMilli < level.minimum_milli && "LOW",
    useFirst(s, storeId, item, day, withTransit) && "USE_FIRST",
    cell.quantityMilli > 0 &&
      moved &&
      apart(moved, day) >= quietDays &&
      "QUIET",
  ].filter(Boolean);
  const drafts = facts.drafts.filter((d) => d.item_id === itemId),
    draft =
      drafts.find((d) => d.store_id === storeId) ??
      drafts.find((d) => !d.store_id);
  return {
    id: placeKey(storeId, itemId),
    storeId,
    itemId,
    item: item.name,
    code: item.code,
    unit: item.unit,
    ...cell,
    transitMilli,
    withTransitDays:
      road.length && withTransit !== null ? Math.round(withTransit) : null,
    runsOutOn,
    leadDays: lead,
    minimumMilli: level?.minimum_milli ?? null,
    reorderMilli: level?.reorder_milli ?? null,
    receipts: [
      ...road.map((t) => ({
        kind: "TRANSFER",
        id: t.id,
        reference: t.reference,
        quantityMilli: t.milli,
        unit: t.unit,
        on: null,
        late: false,
        promised: false,
      })),
      ...orders,
    ],
    nextOn,
    gapDays: runsOut && nextOn ? apart(runsOutOn, nextOn) : null,
    runsOut,
    word: words[0] ?? "OK",
    words: words.length ? words : ["OK"],
    asked: draft
      ? { id: draft.id, reference: draft.reference, with: draft.name }
      : null,
    draftBy: draft?.raised_by ?? null,
    draftAt: draft?.created_at ?? null,
    // Only a draft that was suggested can be dismissed here.
    suggested: draft?.store_id === storeId,
  };
}
// Every item that has a level, or that was used in the last 14 days.
const watched = (g, facts) =>
  [
    ...new Set([
      ...facts.levels.keys(),
      ...inProject(
        g,
        `SELECT DISTINCT store_id,item_id FROM inv_stock_moves WHERE company_id=? AND project_id=? AND doc_type=? AND moved_on BETWEEN ? AND ?`,
        issueType,
        offset(facts.day, -14),
        offset(facts.day, -1),
      )
        .filter((r) => !g.storeId || r.store_id === g.storeId)
        .map((r) => placeKey(r.store_id, r.item_id)),
    ]),
  ].map((key) => {
    const at = key.indexOf("~");
    return placeFacts(g, facts, key.slice(0, at), key.slice(at + 1));
  });
const storeNames = (g) =>
  new Map(
    inProject(
      g,
      "SELECT id,name FROM inv_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    ).map((r) => [r.id, r.name]),
  );
// For the home of Stores: what runs out before its next load.
export function runningOut(g, coming) {
  const names = storeNames(g);
  return watched(g, projectFacts(g, coming))
    .filter((r) => r.runsOut)
    .map((r) => ({
      id: r.id,
      project: g.projectId,
      storeId: r.storeId,
      store: names.get(r.storeId),
      item: r.item,
      stock: quantity(r.quantityMilli) + " " + r.unit,
      days: r.days,
      withTransit: r.withTransitDays,
      next: [
        ...r.receipts.filter((x) => x.kind === "TRANSFER"),
        ...r.receipts.filter((x) => x.kind === "ORDER" && x.on).slice(0, 1),
      ].map((x) => ({
        reference: x.reference,
        quantity: quantity(x.quantityMilli) + " " + x.unit,
        on: x.on,
      })),
    }));
}
// ---------- the page ----------
// The work an item is bought for: that of its last issue which the budget
// knows, then that of its line in the purchase plan.
function workOf(g, item, plan) {
  const { s } = g,
    used = s.all(
      `SELECT i.wbs_code,max(i.day) AS day FROM inv_issues i WHERE i.company_id=? AND i.project_id=? AND i.item_id=? AND i.wbs_code IS NOT NULL
       AND i.deleted_at IS NULL GROUP BY i.wbs_code ORDER BY day DESC,i.wbs_code LIMIT 5`,
      s.c,
      g.projectId,
      item.id,
    ),
    works = [...used.map((r) => r.wbs_code), plan?.wbs_code].filter(Boolean);
  return works.find((code) => placeOf(g, item, code).now) ?? works[0] ?? null;
}
// What the draft indent would say, or why there cannot be one.
function askOf(g, facts, r) {
  const item = itemOf(g.s, r.itemId),
    plan = facts.plans.find((p) => p.item_id === r.itemId),
    wbsCode = workOf(g, item, plan),
    unit = wbsCode && (placeOf(g, item, wbsCode).now?.unit ?? r.unit),
    milli = r.reorderMilli || r.minimumMilli,
    factor = unit && unit !== r.unit && factorOf(g.s, item.id, unit);
  return {
    plan,
    wbsCode,
    // Bought in the unit of the budget. Never less than the store needs.
    milli: factor ? fromBaseUp(milli, factor) : milli,
    unit: factor ? unit : r.unit,
    stop: !milli
      ? "Set the reorder level first"
      : !wbsCode
        ? "No work uses this item yet. Ask with a purchase indent"
        : unit !== r.unit && !factor
          ? `Procurement buys this in ${unit}. Ask with a purchase indent`
          : null,
  };
}
function rowOf(g, facts, r, names) {
  const { draftBy, draftAt: _, usedMilli, ...row } = r,
    proposal = facts.proposals.get(r.id),
    ask = askOf(g, facts, r);
  return {
    ...row,
    valuePaise: undefined,
    ratePaise: undefined,
    project: g.projectId,
    store: names.get(r.storeId),
    dailyMilli: Math.round(usedMilli / 14),
    // Orders and indents that are still being made.
    pending: sources(g, r.itemId, null)
      .filter((x) => x.kind === "INDENT" || (x.kind === "ORDER" && !x.due_on))
      .filter((x) => x.id !== r.asked?.id)
      .map((x) => ({
        kind: x.kind,
        id: x.id,
        reference: x.reference,
        quantityMilli: x.milli,
        unit: x.unit,
        words: x.words,
      })),
    plans: facts.plans
      .filter((p) => p.item_id === r.itemId)
      .map((p) => ({
        id: p.id,
        reference: p.reference,
        quantityMilli: p.milli,
        unit: p.unit,
        needBy: p.need_by,
        orderBy: p.order_by,
      })),
    proposal: proposal
      ? {
          id: proposal.id,
          minimumMilli: proposal.minimum_milli,
          reorderMilli: proposal.reorder_milli,
          leadDays: proposal.lead_days,
          label: proposal.label,
        }
      : null,
    askStop: ask.stop,
    canAsk: can(g.actor, reorderEdit, { projectId: g.projectId }),
    canDismiss: r.suggested && draftBy === g.actor.userId,
  };
}
const rank = (r) =>
  r.runsOut ? 0 : r.words.some((w) => w === "RESERVED" || w === "LOW") ? 1 : 2;
export function listReorder(deps, actor, { projectId = "all" } = {}) {
  const { projects } = chooseProject(deps, actor, projectId, ledgerView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Stores access denied");
  const rows = chosen.flatMap(({ code }) => {
    const g = invScope(deps, actor, code, ledgerView, flag),
      facts = projectFacts(g),
      names = storeNames(g);
    return watched(g, facts).map((r) => rowOf(g, facts, r, names));
  });
  return {
    projects,
    day: today(deps),
    rows: rows
      .map((r) => ({ ...r, group: rank(r) }))
      .sort(
        (a, b) =>
          a.group - b.group ||
          (a.days ?? Infinity) - (b.days ?? Infinity) ||
          a.item.localeCompare(b.item),
      ),
  };
}
// ---------- levels ----------
function placeScope(deps, actor, storeId, itemId, right) {
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor),
    place = s.find("inv_stores", String(storeId ?? "")),
    item = itemOf(s, String(itemId ?? ""));
  check(place, 404, "Store unavailable");
  const g = invScope(deps, actor, place.project_id, right, flag);
  check(item?.project_id === place.project_id, 422, "Check store and item");
  return { g, place, item };
}
export const onePlace = (g, storeId, itemId, facts = projectFacts(g)) =>
  rowOf(g, facts, placeFacts(g, facts, storeId, itemId), storeNames(g));
const whole = (n, most = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n >= 0 && n <= most;
// The Storekeeper proposes a level and the Project Manager sets it. The old
// level stays in force until then. Quantities are thousandths.
export function proposeLevel(
  deps,
  actor,
  storeId,
  itemId,
  { minQty, reorderQty = null, leadDays: lead = null } = {},
  key,
) {
  const { g, place, item } = placeScope(
      deps,
      actor,
      storeId,
      itemId,
      reorderEdit,
    ),
    { s } = g;
  check(whole(minQty), 422, "Enter the minimum quantity");
  check(
    reorderQty === null || (whole(reorderQty) && reorderQty > 0),
    422,
    "Enter the quantity to order",
  );
  check(lead === null || whole(lead, 730), 422, "Enter the lead days");
  const old = proposals(g).find(
    (r) => r.store_id === place.id && r.item_id === item.id,
  );
  check(
    old?.state !== "SUBMITTED",
    409,
    "A new level already waits for the Project Manager",
  );
  return atomic(deps.db, () => {
    const id = s.save(
        "inv_reorder_levels",
        {
          project_id: g.projectId,
          store_id: place.id,
          item_id: item.id,
          minimum_milli: minQty,
          reorder_milli: reorderQty,
          lead_days: lead,
          state: "SUBMITTED",
        },
        old && s.find("inv_reorder_levels", old.id),
      ),
      flow = workflow(deps),
      doc = { docType: reorderType, docId: id };
    if (old)
      flow.transition(
        actor,
        flow.protocol(actor, doc).instanceId,
        "resubmit",
        {},
        key + ":resubmit",
      );
    else
      flow.submit(
        actor,
        {
          ...doc,
          docNo: place.code + " · " + item.code,
          projectId: g.projectId,
          amount: 0,
        },
        key + ":submit",
      );
    return onePlace(g, place.id, item.id);
  });
}
export const reorderResolver = (deps) => ({
  chain: reorderType,
  card(d) {
    const { s } = cardScope(deps, d),
      l = s.find("inv_reorder_levels", d.doc_id),
      item = itemOf(s, l.item_id),
      old = s.one(
        "SELECT * FROM inv_reorder_levels WHERE company_id=? AND store_id=? AND item_id=? AND state='APPROVED' AND id<>? AND deleted_at IS NULL",
        s.c,
        l.store_id,
        l.item_id,
        l.id,
      ),
      words = (r) =>
        [
          "minimum " + quantity(r.minimum_milli) + " " + item.unit,
          r.reorder_milli &&
            "order " + quantity(r.reorder_milli) + " " + item.unit,
          r.lead_days !== null && r.lead_days + " lead days",
        ]
          .filter(Boolean)
          .join(", ");
    return {
      vendor: s.find("inv_stores", l.store_id).name,
      amountPaise: null,
      note:
        item.name + ": " + words(l) + (old ? ". In force: " + words(old) : ""),
      link:
        reorderPath +
        "?" +
        new URLSearchParams({
          id: placeKey(l.store_id, l.item_id),
          project: d.project_id,
        }),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_reorder_levels", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, ledgerView, { projectId }),
  details(d) {
    const l = store(deps, { companyId: d.company_id }).find(
      "inv_reorder_levels",
      d.doc_id,
    );
    return {
      level: [
        l.store_id,
        l.item_id,
        l.minimum_milli,
        l.reorder_milli,
        l.lead_days,
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      l = s.find("inv_reorder_levels", d.doc_id);
    if (l.state === d.status) return;
    if (d.status === "APPROVED")
      for (const old of s.all(
        "SELECT * FROM inv_reorder_levels WHERE company_id=? AND store_id=? AND item_id=? AND state='APPROVED' AND deleted_at IS NULL",
        s.c,
        l.store_id,
        l.item_id,
      ))
        s.save("inv_reorder_levels", { state: "REPLACED" }, old);
    s.save("inv_reorder_levels", { state: d.status }, l);
  },
});
// ---------- asking Procurement ----------
// One draft indent for the buyer of the project. Nobody has agreed to it yet:
// the budget gate and the approvals come when the buyer raises it.
function suggest(g, facts, r, place, key, source) {
  const { s, deps, actor } = g,
    { stop, plan, wbsCode, milli, unit } = askOf(g, facts, r);
  check(!stop, 422, stop);
  const buyer = s.person(
    (s.role("PROCIC", g.projectId) ?? s.role("PROCMGR", g.projectId))?.id,
  );
  check(buyer, 409, "This project has no Procurement In-charge");
  const { day } = facts,
    needBy =
      r.runsOutOn ??
      (plan?.need_by > day ? plan.need_by : offset(day, r.leadDays ?? 0));
  const indent = createIndent(
    deps,
    buyer,
    {
      projectId: g.projectId,
      needBy,
      purpose: [
        r.runsOutOn
          ? "Runs out about " + fullDate(r.runsOutOn)
          : stockWords[r.word],
        place.name,
        plan && plan.reference,
      ]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 200),
      lines: [
        { wbsCode, itemCode: r.code, quantityMilli: milli, unit },
      ],
    },
    key + ":indent",
  );
  s.save("inv_reorder_suggestions", {
    project_id: g.projectId,
    store_id: r.storeId,
    item_id: r.itemId,
    indent_id: indent.id,
    source,
    suggested_on: day,
    run_out_on: r.runsOutOn,
  });
  emit(deps, actor, "inv.reorder.suggested", {
    projectId: g.projectId,
    docNo: indent.reference,
  });
  return { id: indent.id, reference: indent.reference, with: buyer.name };
}
export function suggestReorder(deps, actor, storeId, itemId, key) {
  const { g, place, item } = placeScope(
    deps,
    actor,
    storeId,
    itemId,
    reorderEdit,
  );
  return atomic(deps.db, () => {
    const facts = projectFacts(g),
      r = placeFacts(g, facts, place.id, item.id),
      indent = r.asked ?? suggest(g, facts, r, place, key, "PERSON");
    return {
      already: !!r.asked,
      indent,
      row: onePlace(g, place.id, item.id),
    };
  });
}
// The buyer does not need the draft. It ends as withdrawn.
export function dismissReorder(deps, actor, storeId, itemId) {
  const { g, place, item } = placeScope(
      deps,
      actor,
      storeId,
      itemId,
      ledgerView,
    ),
    { s } = g,
    row = s.one(
      `SELECT x.* FROM inv_reorder_suggestions x JOIN proc_indents i ON i.id=x.indent_id
       WHERE x.company_id=? AND x.store_id=? AND x.item_id=? AND i.state='DRAFT' AND x.deleted_at IS NULL`,
      s.c,
      place.id,
      item.id,
    );
  check(row, 409, "There is no suggestion to dismiss");
  return atomic(deps.db, () => {
    dropDraft(deps, actor, row.indent_id);
    s.save("inv_reorder_suggestions", { dismissed_on: today(deps) }, row);
    return onePlace(g, place.id, item.id);
  });
}
// For the buyer: the drafts that Stores asked for.
export function draftNeeds(g) {
  if (!isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c)) return [];
  return inProject(
    g,
    `SELECT x.store_id,x.item_id,x.run_out_on,x.created_at,i.id AS indent,i.reference,m.name AS item,t.name AS store FROM inv_reorder_suggestions x
     JOIN proc_indents i ON i.id=x.indent_id JOIN mdm_items m ON m.id=x.item_id JOIN inv_stores t ON t.id=x.store_id
     WHERE x.company_id=? AND x.project_id=? AND i.state='DRAFT' AND i.raised_by=? AND x.deleted_at IS NULL ORDER BY i.reference`,
    g.actor.userId,
  ).map((r) => ({
    id: placeKey(r.store_id, r.item_id),
    indent: r.indent,
    title: r.reference + " · " + r.item + " · Raise the indent",
    detail:
      r.store +
      (r.run_out_on ? " · Runs out about " + fullDate(r.run_out_on) : ""),
    since: r.created_at,
  }));
}
// Once a night, for what runs out before its next receipt. An item is asked for
// once: again only after material has come in since, or when a person asks.
const askedAlready = (g, r) => {
  const last = g.s.one(
    "SELECT created_at FROM inv_reorder_suggestions WHERE company_id=? AND store_id=? AND item_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    g.s.c,
    r.storeId,
    r.itemId,
  );
  return (
    !!last &&
    !g.s.one(
      "SELECT 1 FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND in_milli>0 AND created_at>? LIMIT 1",
      g.s.c,
      r.storeId,
      r.itemId,
      last.created_at,
    )
  );
};
export function suggestNightly(deps, actor) {
  if (!isEnabled(deps.db, flag, deps.config.mode, actor.companyId)) return [];
  const s = store(deps, actor),
    made = [];
  for (const { code } of s.all(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  )) {
    const g = { deps, actor, s, projectId: code },
      places = new Map(
        inProject(
          g,
          "SELECT * FROM inv_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        ).map((r) => [r.id, r]),
      );
    for (const { storeId, itemId } of watched(g, projectFacts(g)).filter(
      (r) => r.runsOut,
    ))
      try {
        atomic(deps.db, () => {
          const facts = projectFacts(g),
            r = placeFacts(g, facts, storeId, itemId);
          if (r.asked || askedAlready(g, r) || askOf(g, facts, r).stop) return;
          // Somebody buys it already.
          if (sources(g, itemId, null).some((x) => x.kind === "INDENT")) return;
          made.push(
            suggest(
              g,
              facts,
              r,
              places.get(storeId),
              "reorder:" + facts.day + ":" + r.id,
              "NIGHT",
            ),
          );
        });
      } catch (error) {
        // A project without a buyer or a budget does not stop the others.
        if (!error.status) throw error;
      }
  }
  return made;
}
