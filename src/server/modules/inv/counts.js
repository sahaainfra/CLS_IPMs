import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  adjustType,
  countAllowance,
  countAllowances,
  countChips,
  countCreate,
  countEntity,
  countFlag as flag,
  countPhotos,
  countReasons,
  countStates,
  damagedBin,
  storesHome,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import {
  adjustmentLines,
  makeAdjustment,
  placeIn,
  saveLines,
  worthOf,
} from "./adjustments.js";
import { photosOf, protocolOf } from "./issueRead.js";
import { attachPhotos } from "./issues.js";
import { averageRate, share, stockOf, unitOf, valueOf } from "./posting.js";
import { pageOf } from "./requisitions.js";
import { chooseProject, invScope, nextNumber } from "./service.js";
import { setting } from "./transferGst.js";
import { holds } from "./transferRead.js";
// A stock count. The book quantity is frozen when the count starts. Whoever
// counts does not see it, unless the Project Manager turned the blind count off.
const open = ["COUNTING", "RETURNED"];
const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM inv_count_lines WHERE company_id=? AND count_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
function countScope(deps, actor, id, right = storesHome) {
  check(actor?.userId, 401, "Sign in required");
  const c = store(deps, actor).one(
    "SELECT * FROM inv_counts WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(c, 404, "Count unavailable");
  return { g: invScope(deps, actor, c.project_id, right, flag), c };
}
// How far a count may be from the books, in hundredths of a percent.
export function allowanceOf(g, itemId) {
  const { s } = g,
    category =
      s.one(
        "SELECT category_code AS code FROM mdm_item_profiles WHERE company_id=? AND id=?",
        s.c,
        itemId,
      )?.code ?? "",
    read = (key) => {
      const v = Number(
        setting(s, g.projectId, countAllowance + (key && "." + key)) ??
          countAllowances[key] ??
          NaN,
      );
      return v >= 0 && v <= 100 ? Math.round(v * 100) : null;
    };
  return (
    (category ? read(category) : null) ??
    read("") ??
    Math.round(countAllowances[""] * 100)
  );
}
const within = (difference, book, allowance) =>
  Math.abs(difference) * 10000 <= book * allowance;
// ---------- starting ----------
// The last move of an item before a moment, for the balance it left.
const bookAt = (s, storeId, itemId, at) =>
  s.one(
    "SELECT seq,balance_milli AS milli FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND created_at<=? ORDER BY seq DESC LIMIT 1",
    s.c,
    storeId,
    itemId,
    at,
  ) ?? { seq: 0, milli: 0 };
export function createCount(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  const place = store(deps, actor).find("inv_stores", String(b?.storeId ?? ""));
  check(place, 422, "Choose a store");
  const g = invScope(deps, actor, place.project_id, countCreate, flag),
    { s } = g,
    now = instant(deps),
    at = b.countedAt === undefined ? now : String(b.countedAt),
    blind = b.blind ?? true;
  check(place.state === "ACTIVE", 422, place.name + " is closed");
  check(typeof blind === "boolean", 422, "Choose the kind of count");
  check(
    blind || holds(actor, "PM", g.projectId),
    403,
    "Only the Project Manager turns the blind count off",
  );
  check(
    Number.isFinite(Date.parse(at)) && Date.parse(at) <= Date.parse(now),
    422,
    "Check the time of the count",
  );
  const from = new Date(at).toISOString(),
    ids =
      b.items === "ALL"
        ? s
            .all(
              "SELECT k.item_id FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id WHERE k.company_id=? AND k.store_id=? AND k.quantity_milli>0 AND k.deleted_at IS NULL ORDER BY i.name",
              s.c,
              place.id,
            )
            .map((r) => r.item_id)
        : b.items;
  check(
    Array.isArray(ids) && ids.length && ids.length <= 500,
    422,
    b.items === "ALL" ? "This store has no stock" : "Choose the items",
  );
  check(new Set(ids).size === ids.length, 422, "An item is there twice");
  return atomic(deps.db, () => {
    const rows = ids.map((id) => {
      const item = valid(id) && s.find("mdm_items", id);
      check(item?.project_id === g.projectId, 422, "Choose the items");
      const other = s.one(
        `SELECT c.reference FROM inv_count_lines l JOIN inv_counts c ON c.id=l.count_id WHERE l.company_id=? AND c.store_id=? AND l.item_id=?
         AND c.state IN ('COUNTING','RETURNED','SUBMITTED') AND l.deleted_at IS NULL AND c.deleted_at IS NULL LIMIT 1`,
        s.c,
        place.id,
        item.id,
      );
      check(!other, 409, `${item.name} is in ${other?.reference} already`);
      return { item, book: bookAt(s, place.id, item.id, from) };
    });
    const id = s.save("inv_counts", {
      project_id: g.projectId,
      reference: nextNumber(g, "CNT", key),
      store_id: place.id,
      counted_at: from,
      blind: blind ? 1 : 0,
      state: "COUNTING",
    });
    rows.forEach(({ item, book }, position) =>
      s.save("inv_count_lines", {
        project_id: g.projectId,
        count_id: id,
        position,
        item_id: item.id,
        unit: unitOf(s, item.id),
        book_milli: book.milli,
        book_seq: book.seq,
      }),
    );
    return oneCount(deps, actor, id);
  });
}
// The Project Manager may let the counter see the books.
export function changeCount(deps, actor, id, b) {
  const { g, c } = countScope(deps, actor, id);
  check(
    holds(actor, "PM", g.projectId),
    403,
    "Only the Project Manager turns the blind count off",
  );
  check(typeof b?.blind === "boolean", 422, "Choose the kind of count");
  check(open.includes(c.state), 409, "This count is closed");
  g.s.save("inv_counts", { blind: b.blind ? 1 : 0 }, c);
  return oneCount(deps, actor, c.id);
}
// ---------- counting ----------
export function countLine(deps, actor, id, lineId, b, key) {
  const { g, c } = countScope(deps, actor, id, countCreate),
    { s } = g,
    line = s.find("inv_count_lines", lineId),
    milli = b?.countedMilli ?? b?.countedQty,
    note = b?.note === undefined ? undefined : String(b.note ?? "").trim();
  check(line?.count_id === c.id, 404, "Line unavailable");
  check(c.created_by === s.me, 403, "Only the person who counts can write it");
  check(open.includes(c.state), 409, "This count is closed");
  check(
    milli === undefined || (Number.isSafeInteger(milli) && milli >= 0),
    422,
    "Enter what was counted",
  );
  check(note === undefined || note.length <= 300, 422, "Shorten the note");
  check(
    b?.reason === undefined || Object.hasOwn(countReasons, b.reason),
    422,
    "Choose the reason",
  );
  return atomic(deps.db, () => {
    s.save(
      "inv_count_lines",
      {
        ...(milli !== undefined && { counted_milli: milli }),
        ...(note !== undefined && { note: note || null }),
        ...(b?.reason !== undefined && { reason: b.reason }),
      },
      line,
    );
    attachPhotos(g, countEntity, line.id, countPhotos, b?.photos, key);
    return oneCount(deps, actor, c.id);
  });
}
export const countFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    line = valid(id) && s.find("inv_count_lines", id);
  if (!line) return null;
  const projectId = line.project_id,
    c = s.find("inv_counts", line.count_id);
  return {
    projectId,
    canView: can(actor, storesHome, { projectId }),
    canAttach:
      can(actor, countCreate, { projectId }) &&
      open.includes(c.state) &&
      c.created_by === actor.userId,
  };
};
// ---------- closing ----------
// Every line that differs goes into one adjustment. Without a difference the
// count ends here and nothing changes.
export function submitCount(deps, actor, id, b, key) {
  const { g, c } = countScope(deps, actor, id, countCreate),
    { s } = g;
  check(c.created_by === s.me, 403, "Only the person who counts can send it");
  check(open.includes(c.state), 409, "This count is closed");
  const lines = linesOf(s, c.id),
    missing = lines.filter((l) => l.counted_milli === null).length;
  check(
    !missing,
    422,
    missing === 1
      ? "1 item is not counted"
      : missing + " items are not counted",
  );
  const reasons = b?.reasons ?? {};
  check(
    Object.entries(reasons).every(
      ([lineId, reason]) =>
        lines.some((l) => l.id === lineId) &&
        Object.hasOwn(countReasons, reason),
    ),
    422,
    "Choose the reason",
  );
  return atomic(deps.db, () => {
    const place = s.find("inv_stores", c.store_id),
      differ = [];
    for (const l of lines) {
      const difference = l.counted_milli - l.book_milli,
        reason = difference
          ? (reasons[l.id] ?? l.reason ?? "MEASUREMENT")
          : null;
      s.save("inv_count_lines", { difference_milli: difference, reason }, l);
      if (!difference) continue;
      const item = s.find("mdm_items", l.item_id),
        cell = stockOf(s, place.id, item.id),
        rate = averageRate(cell?.value_paise ?? 0, cell?.quantity_milli ?? 0),
        allowance = allowanceOf(g, item.id),
        many = Math.abs(difference),
        value = cell?.quantity_milli
          ? share(cell.value_paise, many, cell.quantity_milli)
          : valueOf(many, rate);
      differ.push({
        count_line_id: l.id,
        item_id: item.id,
        unit: l.unit,
        quantity_milli: difference,
        rate_paise: rate,
        value_paise: -Math.sign(difference) * value,
        book_milli: l.book_milli,
        counted_milli: l.counted_milli,
        allowance,
        within: within(difference, l.book_milli, allowance) ? 1 : 0,
        reason,
        note: l.note,
        ...placeIn(g, item),
      });
    }
    const old = s.one(
      "SELECT * FROM inv_adjustments WHERE company_id=? AND count_id=? AND state='RETURNED' AND deleted_at IS NULL",
      s.c,
      c.id,
    );
    s.save(
      "inv_counts",
      differ.length
        ? { state: "SUBMITTED", submitted_at: instant(deps) }
        : {
            state: "POSTED",
            submitted_at: instant(deps),
            posted_on: today(deps),
          },
      s.find("inv_counts", c.id),
    );
    const reason = `Stock count ${c.reference}, ${place.name}`;
    if (old) again(g, old, differ, key);
    else if (differ.length)
      makeAdjustment(
        g,
        {
          store_id: place.id,
          count_id: c.id,
          kind: "COUNT",
          reason,
          lines: differ,
        },
        key,
      );
    return oneCount(deps, actor, c.id);
  });
}
// The adjustment that came back, with what was corrected.
function again(g, a, lines, key) {
  const { s, deps, actor } = g,
    flow = workflow(deps),
    { id } = s.one(
      "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      adjustType,
      a.id,
    );
  if (!lines.length) {
    // The count agrees now: there is nothing left to adjust.
    const count = s.find("inv_counts", a.count_id);
    flow.transition(actor, id, "withdraw", {}, key);
    const { state, posted_on } = count;
    s.save("inv_counts", { state, posted_on }, s.find("inv_counts", count.id));
    return;
  }
  for (const l of adjustmentLines(s, a.id))
    s.save("inv_adjustment_lines", { deleted_at: instant(deps) }, l);
  saveLines(g, a.id, lines);
  s.save(
    "inv_adjustments",
    { amount_paise: worthOf(lines), state: "SUBMITTED" },
    a,
  );
  flow.transition(actor, id, "resubmit", {}, key);
}
// ---------- reading ----------
// Moves after the books were frozen, shown beside the count.
const movedSince = (s, c, l) =>
  s.one(
    "SELECT coalesce(sum(in_milli-out_milli),0) AS n FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND seq>? AND coalesce(bin,'')<>? AND doc_type<>?",
    s.c,
    c.store_id,
    l.item_id,
    l.book_seq,
    damagedBin,
    adjustType,
  ).n;
export function oneCount(deps, actor, id) {
  const { g, c } = countScope(deps, actor, id),
    { s } = g,
    lines = linesOf(s, c.id),
    pm = holds(actor, "PM", g.projectId),
    // Until the count is sent, a blind one tells the books to nobody but the
    // Project Manager.
    hidden = !!c.blind && open.includes(c.state) && !pm,
    adjustment = s.one(
      "SELECT * FROM inv_adjustments WHERE company_id=? AND count_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
      s.c,
      c.id,
    ),
    mine = c.created_by === s.me && can(actor, countCreate, g);
  return {
    id: c.id,
    reference: c.reference,
    project: c.project_id,
    store: s.find("inv_stores", c.store_id).name,
    countedAt: c.counted_at,
    blind: !!c.blind,
    booksHidden: hidden,
    by: s.person(c.created_by)?.name ?? null,
    state: c.state,
    label:
      c.state === "POSTED" && !lines.some((l) => l.difference_milli)
        ? "No difference"
        : countStates[c.state],
    submittedAt: c.submitted_at,
    postedOn: c.posted_on,
    adjustment: adjustment && {
      id: adjustment.id,
      reference: adjustment.reference,
      waitingWith:
        protocolOf(g, adjustType, adjustment.id)?.waitingWith?.names ?? [],
    },
    counted: lines.filter((l) => l.counted_milli !== null).length,
    canCount: mine && open.includes(c.state),
    canUnblind: pm && open.includes(c.state),
    lines: lines.map((l) => ({
      id: l.id,
      itemId: l.item_id,
      item: s.find("mdm_items", l.item_id).name,
      code: s.find("mdm_items", l.item_id).code,
      unit: l.unit,
      countedMilli: l.counted_milli,
      note: l.note,
      reason: l.reason,
      photos: photosOf(g, l.id, countEntity),
      ...(!hidden && {
        bookMilli: l.book_milli,
        movedMilli: movedSince(s, c, l),
        differenceMilli:
          l.counted_milli === null ? null : l.counted_milli - l.book_milli,
      }),
    })),
  };
}
const chipSql =
  "CASE c.state WHEN 'COUNTING' THEN 'Counting' WHEN 'SUBMITTED' THEN 'Waiting approval' WHEN 'POSTED' THEN 'Posted' WHEN 'RETURNED' THEN 'Sent back' ELSE 'Closed' END";
export function listCounts(deps, actor, query = {}) {
  const { projectId, chip = "" } = query,
    { projects, project } = chooseProject(deps, actor, projectId, storesHome),
    g = invScope(deps, actor, project, storesHome, flag),
    { s } = g,
    paging = pageOf(query),
    where =
      "FROM inv_counts c WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL";
  check(!chip || countChips.includes(chip), 422, "Choose a filter");
  const counts = Object.fromEntries(
      s
        .all(
          `SELECT ${chipSql} AS chip,count(*) AS n ${where} GROUP BY 1`,
          s.c,
          project,
        )
        .map((r) => [r.chip, r.n]),
    ),
    canCreate = can(actor, countCreate, { projectId: project });
  return {
    project,
    projects,
    canCreate,
    counts: Object.fromEntries(countChips.map((x) => [x, counts[x] ?? 0])),
    // What can be counted, without a quantity.
    stores: canCreate
      ? s
          .all(
            "SELECT id,name FROM inv_stores WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
            s.c,
            project,
          )
          .map((x) => ({
            ...x,
            items: s.all(
              "SELECT i.id,i.name FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id WHERE k.company_id=? AND k.store_id=? AND k.deleted_at IS NULL ORDER BY i.name",
              s.c,
              x.id,
            ),
          }))
      : [],
    rows: s
      .all(
        `SELECT c.* ${where} ${chip ? `AND ${chipSql}=?` : ""} ORDER BY c.reference DESC LIMIT ? OFFSET ?`,
        s.c,
        project,
        ...(chip ? [chip] : []),
        paging.size,
        (paging.page - 1) * paging.size,
      )
      .map((c) => {
        const { lines, ...row } = oneCount(deps, actor, c.id);
        return {
          ...row,
          items: lines.length,
          title:
            lines[0].item +
            (lines.length > 1 ? " + " + (lines.length - 1) : ""),
        };
      }),
    page: {
      page: paging.page,
      size: paging.size,
      total: chip
        ? (counts[chip] ?? 0)
        : Object.values(counts).reduce((n, x) => n + x, 0),
    },
  };
}
// A count has no approval of its own: it goes on as the adjustment.
export const countResolver = (deps) => ({
  canView: (a, id, projectId) =>
    store(deps, a).find("inv_counts", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, storesHome, { projectId }),
});
