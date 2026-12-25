import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  countCreate,
  reconCreate,
  reconEntity,
  reconPhotos,
  reconsPath,
  reconStates,
  reconType,
  reconView,
  reconWords,
  reportFlag as flag,
  storesReport,
  transferType,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { cardScope } from "../proc/cards.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { percentOf } from "./adjustments.js";
import { photosOf, protocolOf } from "./issueRead.js";
import { attachPhotos } from "./issues.js";
import { joined, periodBook, rateOf } from "./periodBook.js";
import { share, unitOf, valueOf } from "./posting.js";
import { chooseProject, invScope, nextNumber } from "./service.js";
import { standardsOf, wastageOf } from "./standards.js";
// A material reconciliation: what a store had, what came and went, what the work
// should have used, and what is really there. It explains stock and never
// changes it.
const editable = ["DRAFT", "RETURNED"],
  open = ["DRAFT", "RETURNED", "SUBMITTED"];
const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM inv_reconciliation_lines WHERE company_id=? AND reconciliation_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
const placesOf = (s, projectId, storeId) =>
  s.all(
    "SELECT id,name FROM inv_stores WHERE company_id=? AND project_id=? AND (? IS NULL OR id=?) AND deleted_at IS NULL ORDER BY code",
    s.c,
    projectId,
    storeId ?? null,
    storeId ?? null,
  );
function reconScope(deps, actor, id, right = reconView) {
  check(actor?.userId, 401, "Sign in required");
  const r = store(deps, actor).one(
    "SELECT * FROM inv_reconciliations WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(r, 404, "Reconciliation unavailable");
  return { g: invScope(deps, actor, r.project_id, right, flag), r };
}
// ---------- the figures ----------
// On the road to or from these stores. It is told beside the line and is not
// in its quantities.
const onTheRoad = (s, storeIds, itemId) =>
  s
    .all(
      `SELECT t.reference,t.from_store_id,t.to_store_id,a.name AS from_name,b.name AS to_name,l.dispatched_milli AS milli,l.unit FROM inv_transfer_lines l
       JOIN inv_transfers t ON t.id=l.transfer_id JOIN inv_stores a ON a.id=t.from_store_id JOIN inv_stores b ON b.id=t.to_store_id
       WHERE l.company_id=? AND t.state='DISPATCHED' AND t.deleted_at IS NULL AND l.deleted_at IS NULL
       AND ((l.item_id=? AND t.from_store_id IN (SELECT value FROM json_each(?))) OR (coalesce(l.to_item_id,l.item_id)=? AND t.to_store_id IN (SELECT value FROM json_each(?))))
       ORDER BY t.reference,l.position`,
      s.c,
      itemId,
      JSON.stringify(storeIds),
      itemId,
      JSON.stringify(storeIds),
    )
    .map((t) => ({
      reference: t.reference,
      from: t.from_name,
      to: t.to_name,
      milli: t.milli,
      unit: t.unit,
      incoming: storeIds.includes(t.to_store_id),
    }));
// A posted count inside the period, and the moves after it. Every store that
// holds the item has to be counted.
function countedOf(s, storeIds, itemId, from, to) {
  const holding = s
      .all(
        "SELECT DISTINCT store_id AS id FROM inv_stock_moves WHERE company_id=? AND item_id=? AND store_id IN (SELECT value FROM json_each(?)) AND moved_on<=?",
        s.c,
        itemId,
        JSON.stringify(storeIds),
        to,
      )
      .map((r) => r.id),
    // Indian days: a count of the night belongs to the day it was made on.
    found = holding.map((storeId) =>
      s.one(
        `SELECT c.id,c.reference,l.counted_milli,l.book_seq,(SELECT a.id FROM inv_adjustments a WHERE a.count_id=c.id AND a.state='APPROVED' AND a.deleted_at IS NULL LIMIT 1) AS adjustment,c.store_id
         FROM inv_count_lines l JOIN inv_counts c ON c.id=l.count_id WHERE l.company_id=? AND c.store_id=? AND l.item_id=? AND c.state='POSTED'
         AND date(c.counted_at,'+330 minutes') BETWEEN ? AND ? AND l.counted_milli IS NOT NULL AND l.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.counted_at DESC LIMIT 1`,
        s.c,
        storeId,
        itemId,
        from,
        to,
      ),
    );
  if (!found.length || !found.every(Boolean)) return null;
  const milli = found.reduce(
    (n, c) =>
      n +
      c.counted_milli +
      s.one(
        `SELECT coalesce(sum(in_milli-out_milli),0) AS n FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND seq>? AND moved_on<=?
         AND coalesce(bin,'')<>'DAMAGED' AND doc_id<>coalesce(?,'')`,
        s.c,
        c.store_id,
        itemId,
        c.book_seq,
        to,
        c.adjustment,
      ).n,
    0,
  );
  return {
    id: found[0].id,
    references: found.map((c) => c.reference),
    milli: Math.max(0, milli),
  };
}
const withAllowance = (milli, allowance) =>
  milli + share(milli, allowance, 10000);
// What was used beside what was allowed, from the parts of the work.
export function judged(parts, allowance, ratePaise) {
  const netMilli = parts.reduce((n, p) => n + p.netMilli, 0),
    gap = parts.find((p) => p.why),
    known = parts.length > 0 && !gap;
  if (!known)
    return {
      netMilli,
      shouldMilli: null,
      allowedMilli: null,
      excessMilli: null,
      excessPaise: null,
      word: gap?.why ?? "UNUSED",
      recoveries: [],
    };
  const shouldMilli = parts.reduce((n, p) => n + p.shouldMilli, 0),
    allowedMilli = withAllowance(shouldMilli, allowance),
    excessMilli = netMilli - allowedMilli,
    money = (milli) => Math.sign(milli) * valueOf(Math.abs(milli), ratePaise),
    by = new Map();
  // A subcontractor answers for his part of what the work took too much of.
  for (const p of parts) {
    const over = p.netMilli - withAllowance(p.shouldMilli, allowance);
    if (over <= 0) continue;
    for (const c of p.subcontractors) {
      if (c.netMilli <= 0) continue;
      const milli = share(over, Math.min(c.netMilli, p.netMilli), p.netMilli),
        old = by.get(c.id) ?? { id: c.id, name: c.name, milli: 0 };
      old.milli += milli;
      by.set(c.id, old);
    }
  }
  return {
    netMilli,
    shouldMilli,
    allowedMilli,
    excessMilli,
    excessPaise: money(excessMilli),
    word: excessMilli > 0 ? "OVER" : "WITHIN",
    recoveries:
      excessMilli > 0
        ? [...by.values()].map((c) => ({ ...c, paise: money(c.milli) }))
        : [],
  };
}
// The items of a period with their figures. Without a choice: all that moved.
export function pulled(g, { storeId, itemIds, from, to }) {
  const { s } = g,
    storeIds = placesOf(s, g.projectId, storeId).map((x) => x.id),
    books = joined(periodBook(s, { storeIds, itemIds, from, to })).filter(
      (b) => itemIds || b.moves,
    );
  return books
    .map((b) => {
      const row = s.find("mdm_items", b.itemId),
        item = { ...row, unit: unitOf(s, b.itemId) },
        parts = standardsOf(g, storeIds, item, from, to),
        kinds = Object.groupBy(parts, (p) =>
          p.subcontractors.length ? "SUBCON" : p.kind,
        );
      return {
        item,
        book: b,
        ratePaise: rateOf(b),
        parts,
        kinds: Object.keys(kinds),
        road: onTheRoad(s, storeIds, b.itemId),
        counted: countedOf(s, storeIds, b.itemId, from, to),
        allowance: wastageOf(g, b.itemId),
      };
    })
    .sort((a, b) => a.item.name.localeCompare(b.item.name));
}
const columns = (p) => {
  const { book } = p,
    of = (key, name) => ({
      [name + "_milli"]: book[key].milli,
      [name + "_paise"]: book[key].paise,
    });
  return {
    item_id: p.item.id,
    unit: p.item.unit,
    ...of("opening", "opening"),
    ...of("received", "received"),
    ...of("transferIn", "transfer_in"),
    ...of("transferOut", "transfer_out"),
    ...of("issued", "issued"),
    ...of("returned", "returned"),
    ...of("adjusted", "adjusted"),
    ...of("closing", "closing"),
    rate_paise: p.ratePaise,
    detail: JSON.stringify({
      parts: p.parts,
      road: p.road,
      counts: p.counted?.references ?? [],
    }),
    allowance: p.allowance,
  };
};
const judge = (l) =>
  judged(
    JSON.parse(l.detail).parts,
    l.own_allowance ?? l.allowance,
    l.rate_paise,
  );
const outcome = (l) => {
  const j = judge(l);
  return {
    should_milli: j.shouldMilli,
    excess_milli: j.excessMilli,
    excess_paise: j.excessPaise,
    recovery_paise: j.recoveries.reduce((n, c) => n + c.paise, 0),
  };
};
// Writes the figures of every line, and keeps what a person entered.
function fill(g, r) {
  const { s, deps } = g,
    old = new Map(linesOf(s, r.id).map((l) => [l.item_id, l])),
    rows = pulled(g, {
      storeId: r.store_id,
      itemIds: old.size ? [...old.keys()] : r.itemIds,
      from: r.from_on,
      to: r.to_on,
    });
  rows.forEach((p, position) => {
    const before = old.get(p.item.id),
      own = before && !before.count_id;
    const row = {
      ...columns(p),
      own_allowance: before?.own_allowance ?? null,
      physical_milli: p.counted
        ? p.counted.milli
        : own
          ? before.physical_milli
          : null,
      count_id: p.counted?.id ?? null,
    };
    s.save(
      "inv_reconciliation_lines",
      {
        ...row,
        ...outcome(row),
        ...(!before && {
          project_id: g.projectId,
          reconciliation_id: r.id,
          position,
        }),
      },
      before,
    );
  });
  total(g, r.id, { pulled_at: instant(deps) });
}
function total(g, id, more = {}) {
  const { s } = g,
    lines = linesOf(s, id);
  s.save(
    "inv_reconciliations",
    {
      ...more,
      excess_paise: lines.reduce(
        (n, l) => n + Math.max(0, l.excess_paise ?? 0),
        0,
      ),
      recovery_paise: lines.reduce((n, l) => n + l.recovery_paise, 0),
    },
    s.find("inv_reconciliations", id),
  );
}
// ---------- making one ----------
export function createReconciliation(deps, actor, b, key) {
  check(b && typeof b === "object", 422, "Check the reconciliation");
  const { projectId, storeId, from, to, items = "ALL" } = b,
    g = invScope(deps, actor, projectId, reconCreate, flag),
    { s } = g,
    whole = !storeId || storeId === "ALL",
    place = whole ? null : s.find("inv_stores", String(storeId));
  check(
    whole || place?.project_id === g.projectId,
    422,
    "Choose a store or all stores",
  );
  check(date(from) && date(to) && from <= to, 422, "Check the period");
  check(to <= today(deps), 422, "The period ends after today");
  check(offset(from, 366) >= to, 422, "Choose a year or less");
  check(
    items === "ALL" ||
      (Array.isArray(items) &&
        items.length > 0 &&
        items.length <= 200 &&
        new Set(items).size === items.length),
    422,
    "Choose the items",
  );
  const storeIds = placesOf(s, g.projectId, place?.id).map((x) => x.id),
    moved = joined(periodBook(s, { storeIds, from, to })),
    chosen =
      items === "ALL"
        ? moved.filter((x) => x.moves).map((x) => x.itemId)
        : items;
  check(chosen.length, 422, "Nothing moved in this period");
  for (const id of chosen) {
    const item = s.find("mdm_items", String(id));
    check(item?.project_id === g.projectId, 422, "Choose the items");
    check(
      moved.some((x) => x.itemId === id),
      422,
      item.name + " has no stock here until " + to,
    );
    const other = s.one(
      `SELECT r.reference FROM inv_reconciliation_lines l JOIN inv_reconciliations r ON r.id=l.reconciliation_id WHERE l.company_id=? AND r.project_id=? AND l.item_id=?
       AND r.state IN (SELECT value FROM json_each(?)) AND (? IS NULL OR r.store_id IS NULL OR r.store_id=?) AND r.from_on<=? AND r.to_on>=? AND l.deleted_at IS NULL AND r.deleted_at IS NULL LIMIT 1`,
      s.c,
      g.projectId,
      item.id,
      JSON.stringify(open),
      place?.id ?? null,
      place?.id ?? null,
      to,
      from,
    );
    check(!other, 422, `${item.name} is in ${other?.reference} already`);
  }
  return atomic(deps.db, () => {
    const id = s.save("inv_reconciliations", {
      project_id: g.projectId,
      reference: nextNumber(g, "MRC", key),
      store_id: place?.id ?? null,
      from_on: from,
      to_on: to,
      state: "DRAFT",
      pulled_at: instant(deps),
    });
    fill(g, { ...s.find("inv_reconciliations", id), itemIds: chosen });
    return oneReconciliation(deps, actor, id);
  });
}
const mine = (actor, r) =>
  check(
    r.created_by === actor.userId,
    403,
    "Only the person who made it can change it",
  );
export function changeReconciliation(deps, actor, id, b, key) {
  const { g, r } = reconScope(deps, actor, id, reconCreate),
    { s } = g;
  mine(actor, r);
  check(editable.includes(r.state), 409, "This reconciliation is closed");
  check(
    Array.isArray(b?.lines) && b.lines.length && b.lines.length <= 200,
    422,
    "Check the lines",
  );
  return atomic(deps.db, () => {
    const lines = linesOf(s, r.id);
    for (const [i, x] of b.lines.entries()) {
      const l = lines.find((y) => y.id === x?.id);
      check(l, 422, "Check the lines");
      const next = { ...l },
        text = (v, words) => {
          const t = String(v ?? "").trim();
          check(t.length <= 500, 422, words);
          return t || null;
        };
      if (x.remarks !== undefined)
        next.remarks = text(x.remarks, "Shorten the remarks");
      if (x.allowancePercent !== undefined) {
        const own = x.allowancePercent;
        check(
          own === null || (Number.isFinite(own) && own >= 0 && own <= 100),
          422,
          "Check the allowance",
        );
        const hundredths = own === null ? null : Math.round(own * 100);
        next.own_allowance = hundredths === l.allowance ? null : hundredths;
        next.allowance_reason =
          next.own_allowance === null
            ? null
            : text(
                x.allowanceReason ?? l.allowance_reason,
                "Shorten the reason",
              );
        check(
          next.own_allowance === null ||
            (next.allowance_reason?.length ?? 0) >= 3,
          422,
          "Give the reason for another allowance",
        );
      }
      if (x.physicalMilli !== undefined) {
        const milli = x.physicalMilli;
        check(!l.count_id, 422, "The physical stock comes from the count");
        check(
          milli === null || (Number.isSafeInteger(milli) && milli >= 0),
          422,
          "Enter what is in the store",
        );
        next.physical_milli = milli;
      }
      attachPhotos(g, reconEntity, l.id, reconPhotos, x.photos, key + ":" + i);
      check(
        next.physical_milli === null ||
          next.count_id ||
          x.physicalMilli === undefined ||
          photosOf(g, l.id, reconEntity).length,
        422,
        "Add a photo of the stock",
      );
      const { remarks, own_allowance, allowance_reason, physical_milli } = next;
      s.save(
        "inv_reconciliation_lines",
        {
          remarks,
          own_allowance,
          allowance_reason,
          physical_milli,
          ...outcome(next),
        },
        l,
      );
    }
    total(g, r.id);
    return oneReconciliation(deps, actor, r.id);
  });
}
export function refreshReconciliation(deps, actor, id) {
  const { g, r } = reconScope(deps, actor, id, reconCreate);
  mine(actor, r);
  check(
    r.state === "DRAFT",
    409,
    "The figures are pulled again only while it is a draft",
  );
  return atomic(deps.db, () => {
    fill(g, r);
    return oneReconciliation(deps, actor, r.id);
  });
}
export function submitReconciliation(deps, actor, id, _b, key) {
  const { g, r } = reconScope(deps, actor, id, reconCreate),
    { s } = g,
    flow = workflow(deps);
  mine(actor, r);
  check(editable.includes(r.state), 409, "This reconciliation is sent already");
  // Somebody may have posted into the period since the figures were pulled.
  const now = new Map(
    joined(
      periodBook(s, {
        storeIds: placesOf(s, r.project_id, r.store_id).map((x) => x.id),
        itemIds: linesOf(s, r.id).map((l) => l.item_id),
        from: r.from_on,
        to: r.to_on,
      }),
    ).map((x) => [x.itemId, x]),
  );
  const stale = linesOf(s, r.id).some((l) => {
    const b = now.get(l.item_id);
    return (
      b?.closing.milli !== l.closing_milli ||
      b.closing.paise !== l.closing_paise ||
      b.issued.milli !== l.issued_milli
    );
  });
  check(
    !stale || r.state === "RETURNED",
    409,
    "The stock moved since. Refresh the figures first",
  );
  return atomic(deps.db, () => {
    if (stale) fill(g, r);
    const row = s.find("inv_reconciliations", r.id);
    s.save("inv_reconciliations", { state: "SUBMITTED" }, row);
    if (r.state === "RETURNED")
      flow.transition(
        actor,
        s.one(
          "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
          s.c,
          reconType,
          r.id,
        ).id,
        "resubmit",
        {},
        key + ":submit",
      );
    else
      flow.submit(
        actor,
        {
          docType: reconType,
          docId: r.id,
          docNo: r.reference,
          projectId: r.project_id,
          amount: row.excess_paise,
        },
        key + ":submit",
      );
    return oneReconciliation(deps, actor, r.id);
  });
}
export const reconFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    l = valid(id) && s.find(reconEntity, id);
  if (!l) return null;
  const { project_id: projectId } = l,
    r = s.find("inv_reconciliations", l.reconciliation_id);
  return {
    projectId,
    canView: can(actor, reconView, { projectId }),
    canAttach:
      can(actor, reconCreate, { projectId }) &&
      editable.includes(r.state) &&
      r.created_by === actor.userId,
  };
};
// ---------- approval ----------
const linkTo = (r) =>
  reconsPath + "?" + new URLSearchParams({ id: r.id, project: r.project_id });
const factsOf = (deps, actor, projectId, id) => {
  const s = store(deps, actor),
    r = s.find("inv_reconciliations", id);
  return {
    siteAccountant: !!s.role("SACC", projectId),
    recovery: r.recovery_paise > 0,
    excessPaise: r.excess_paise,
  };
};
export const reconResolver = (deps) => ({
  chain: reconType,
  submitContext: (actor, projectId, id) => factsOf(deps, actor, projectId, id),
  resubmitContext: (actor, d) => factsOf(deps, actor, d.project_id, d.doc_id),
  resubmitAmount: (actor, d) =>
    store(deps, actor).find("inv_reconciliations", d.doc_id).excess_paise ||
    undefined,
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_reconciliations", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, reconView, { projectId }),
  card(d) {
    const { s } = cardScope(deps, d),
      r = s.find("inv_reconciliations", d.doc_id),
      n = linesOf(s, r.id).length;
    return {
      vendor: `${n} item${n === 1 ? "" : "s"}, ${r.from_on} to ${r.to_on}`,
      amountPaise: r.excess_paise,
      note: "Material used above its allowance",
      link: linkTo(r),
    };
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id });
    return {
      reconciliation: linesOf(s, d.doc_id).map((l) => [
        l.item_id,
        l.closing_milli,
        l.physical_milli,
        l.own_allowance ?? l.allowance,
        l.excess_milli,
      ]),
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      r = s.find("inv_reconciliations", d.doc_id);
    if (r.state === d.status) return;
    s.save(
      "inv_reconciliations",
      {
        state: d.status,
        ...(d.status === "APPROVED" && { approved_on: today(deps) }),
      },
      r,
    );
    if (d.status !== "APPROVED") return;
    emit(deps, actor, "inv.reconciliation.approved", {
      projectId: r.project_id,
      docNo: r.reference,
      docId: r.id,
      excessPaise: r.excess_paise,
      recoveryPaise: r.recovery_paise,
      // The step of the subcontractors decides what is taken from a bill.
      recoveries: linesOf(s, r.id).flatMap((l) =>
        judge(l).recoveries.map((c) => ({
          subcontractorId: c.id,
          itemId: l.item_id,
          unit: l.unit,
          quantityMilli: c.milli,
          amountPaise: c.paise,
        })),
      ),
    });
  },
});
// ---------- reading ----------
function head(g, r) {
  const { s } = g,
    values = can(g.actor, storesReport, { projectId: r.project_id }),
    p = r.state === "DRAFT" ? null : protocolOf(g, reconType, r.id),
    checked =
      r.state === "SUBMITTED" && p?.steps?.some((x) => x.state === "APPROVED"),
    state = checked ? "CHECKED" : r.state;
  return {
    id: r.id,
    reference: r.reference,
    project: r.project_id,
    storeId: r.store_id,
    store: r.store_id ? s.find("inv_stores", r.store_id).name : "All stores",
    from: r.from_on,
    to: r.to_on,
    madeBy: s.person(r.created_by)?.name ?? null,
    madeAt: r.created_at,
    pulledAt: r.pulled_at,
    approvedOn: r.approved_on,
    state,
    label: reconStates[state],
    waitingWith: p?.waitingWith?.names ?? [],
    values,
    excessPaise: values ? r.excess_paise : null,
    recoveryPaise: values ? r.recovery_paise : null,
  };
}
export function oneReconciliation(deps, actor, id) {
  const { g, r } = reconScope(deps, actor, id),
    { s } = g,
    h = head(g, r),
    seen = (paise) => (h.values ? paise : null),
    own =
      r.created_by === actor.userId &&
      can(actor, reconCreate, { projectId: r.project_id });
  return {
    ...h,
    canEdit: own && editable.includes(r.state),
    canRefresh: own && r.state === "DRAFT",
    // A difference is put right with a count, never from here.
    canCount: can(actor, countCreate, { projectId: r.project_id }),
    lines: linesOf(s, r.id).map((l) => {
      const item = s.find("mdm_items", l.item_id),
        { parts, road, counts } = JSON.parse(l.detail),
        j = judge(l),
        figure = (name) => ({
          quantityMilli: l[name + "_milli"],
          valuePaise: seen(l[name + "_paise"]),
        }),
        gap =
          l.physical_milli === null ? null : l.physical_milli - l.closing_milli;
      return {
        id: l.id,
        itemId: l.item_id,
        item: item.name,
        code: item.code,
        unit: l.unit,
        opening: figure("opening"),
        received: figure("received"),
        transferIn: figure("transfer_in"),
        transferOut: figure("transfer_out"),
        issued: figure("issued"),
        returned: figure("returned"),
        adjusted: figure("adjusted"),
        closing: figure("closing"),
        ratePaise: seen(l.rate_paise),
        physicalMilli: l.physical_milli,
        physicalFrom: l.count_id
          ? "COUNT"
          : l.physical_milli === null
            ? null
            : "ENTERED",
        counts,
        gapMilli: gap,
        gapPercent: gap === null ? null : percentOf(gap, l.closing_milli),
        gapPaise:
          gap === null
            ? null
            : seen(Math.sign(gap) * valueOf(Math.abs(gap), l.rate_paise)),
        parts: parts.map((p) => ({
          ...p,
          words: p.why ? reconWords[p.why] : null,
        })),
        netMilli: j.netMilli,
        shouldMilli: j.shouldMilli,
        allowancePercent: (l.own_allowance ?? l.allowance) / 100,
        usualPercent: l.allowance / 100,
        allowanceReason: l.own_allowance === null ? null : l.allowance_reason,
        allowedMilli: j.allowedMilli,
        excessMilli: j.excessMilli,
        excessPaise: seen(j.excessPaise),
        word: j.word,
        words: reconWords[j.word],
        recoveries: j.recoveries.map((c) => ({ ...c, paise: seen(c.paise) })),
        road,
        remarks: l.remarks,
        photos: photosOf(g, l.id, reconEntity),
      };
    }),
  };
}
export function listReconciliations(deps, actor, { projectId = "all" } = {}) {
  const { projects } = chooseProject(deps, actor, projectId, reconView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Stores access denied");
  const s = store(deps, actor),
    makes = projects
      .map((p) => p.code)
      .filter((code) => can(actor, reconCreate, { projectId: code }));
  return {
    projects,
    day: today(deps),
    canCreate: makes,
    // What a new one can be made of.
    stores: s
      .all(
        "SELECT id,project_id AS project,name FROM inv_stores WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY project_id,code",
        s.c,
        JSON.stringify(makes),
      )
      .map((x) => ({
        ...x,
        items: s.all(
          "SELECT i.id,i.name FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id WHERE k.company_id=? AND k.store_id=? AND k.deleted_at IS NULL ORDER BY i.name",
          s.c,
          x.id,
        ),
      })),
    rows: chosen.flatMap(({ code }) => {
      const g = invScope(deps, actor, code, reconView, flag);
      return s
        .all(
          "SELECT * FROM inv_reconciliations WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY reference DESC LIMIT 200",
          s.c,
          code,
        )
        .map((r) => {
          const lines = linesOf(s, r.id);
          return {
            ...head(g, r),
            items: lines.length,
            title:
              s.find("mdm_items", lines[0].item_id).name +
              (lines.length > 1 ? " + " + (lines.length - 1) : ""),
          };
        });
    }),
  };
}
// The approved reconciliation that covers a period of an item, for the reports.
export const approvedFor = (s, projectId, itemId, from, to) =>
  s
    .all(
      `SELECT r.reference FROM inv_reconciliation_lines l JOIN inv_reconciliations r ON r.id=l.reconciliation_id WHERE l.company_id=? AND r.project_id=? AND l.item_id=?
       AND r.state='APPROVED' AND r.from_on<=? AND r.to_on>=? AND l.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY r.reference`,
      s.c,
      projectId,
      itemId,
      to,
      from,
    )
    .map((r) => r.reference);
