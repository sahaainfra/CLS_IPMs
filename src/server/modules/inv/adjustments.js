import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  adjustKinds,
  adjustmentsPath,
  adjustStates,
  adjustType,
  countCreate,
  countEntity,
  countFlag as flag,
  countReasons,
  storesHome,
  storesReport,
  transferFlag,
  transfersPath,
  writeOffSources,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { cardScope } from "../proc/cards.js";
import { atomic, store, today } from "../updates/store.js";
import { photosOf, protocolOf } from "./issueRead.js";
import { averageRate, post, share, stockOf, unitOf } from "./posting.js";
import { invScope, nextNumber, quantity } from "./service.js";
import { costIn, homeOf, landedParts } from "./transferCost.js";
import { holds } from "./transferRead.js";
import { bookedOn, reducedOf } from "./reductionBook.js";
import { expiredLots } from "./uses.js";
// One paper for every difference that is not a receipt, an issue or a return:
// a count, a loss on the road, and what is written off. Stock and cost change
// with its last approval only.
export const adjustmentLines = (s, id) =>
  s.all(
    "SELECT * FROM inv_adjustment_lines WHERE company_id=? AND adjustment_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
export const worthOf = (lines) =>
  lines.reduce((n, l) => n + Math.abs(l.value_paise), 0);
export function saveLines(g, id, lines) {
  lines.forEach((l, position) =>
    g.s.save("inv_adjustment_lines", {
      project_id: g.projectId,
      adjustment_id: id,
      position,
      ...l,
    }),
  );
}
// Makes the paper and sends it to its approvals.
export function makeAdjustment(g, { lines, ...head }, key) {
  const { s } = g,
    amount = worthOf(lines),
    id = s.save("inv_adjustments", {
      project_id: g.projectId,
      reference: nextNumber(g, "ADJ", key),
      amount_paise: amount,
      state: "SUBMITTED",
      ...head,
    });
  saveLines(g, id, lines);
  workflow(g.deps).submit(
    g.actor,
    {
      docType: adjustType,
      docId: id,
      docNo: s.find("inv_adjustments", id).reference,
      projectId: g.projectId,
      amount,
    },
    key + ":submit",
  );
  return id;
}
// The line of the budget that a difference of this item belongs to.
export function placeIn(g, item) {
  const { wbs_code, budget_line_id, cost_code } = homeOf(g, item);
  return { wbs_code, budget_line_id, cost_code };
}
// ---------- writing off ----------
// What lies in the Damaged bin, or is past its shelf life, less what is on its
// way to be written off already.
export function writeOffRest(s, storeId, itemId, source, day) {
  const all =
      source === "DAMAGED"
        ? (stockOf(s, storeId, itemId)?.damaged_milli ?? 0)
        : source === "UNUSED"
          ? (stockOf(s, storeId, itemId)?.quantity_milli ?? 0)
          : expiredLots(s, storeId, itemId, day).reduce(
              (n, t) => n + t.quantity_milli,
              0,
            ),
    waiting = s.one(
      `SELECT coalesce(sum(-l.quantity_milli),0) AS n FROM inv_adjustment_lines l JOIN inv_adjustments a ON a.id=l.adjustment_id
       WHERE l.company_id=? AND a.store_id=? AND l.item_id=? AND a.state IN ('SUBMITTED','RETURNED') AND l.deleted_at IS NULL AND a.deleted_at IS NULL
       AND ${source === "DAMAGED" ? "(a.source='DAMAGED' OR a.kind='DAMAGED')" : "a.source IN ('EXPIRED','UNUSED')"}`,
      s.c,
      storeId,
      itemId,
    ).n;
  return Math.max(0, all - waiting);
}
export function writeOffStock(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  const place = store(deps, actor).find("inv_stores", String(b?.storeId ?? ""));
  check(place, 422, "Choose a store");
  const g = invScope(deps, actor, place.project_id, countCreate, flag),
    { s } = g,
    item = s.find("mdm_items", String(b.itemId ?? "")),
    note = String(b.note ?? "").trim(),
    { source, quantityMilli: milli } = b;
  check(item?.project_id === g.projectId, 422, "Choose an item");
  check(
    Object.hasOwn(writeOffSources, source),
    422,
    "Choose what is written off",
  );
  check(Number.isSafeInteger(milli) && milli > 0, 422, "Enter a quantity");
  check(note.length >= 3 && note.length <= 300, 422, "Say why");
  return atomic(deps.db, () => {
    const rest = writeOffRest(s, place.id, item.id, source, today(deps)),
      unit = unitOf(s, item.id),
      cell = stockOf(s, place.id, item.id);
    check(
      milli <= rest,
      422,
      `Only ${quantity(rest)} ${unit} can be written off`,
    );
    const rate =
        source === "DAMAGED"
          ? averageRate(cell.damaged_paise, cell.damaged_milli)
          : averageRate(cell.value_paise, cell.quantity_milli),
      value =
        source === "DAMAGED"
          ? share(cell.damaged_paise, milli, cell.damaged_milli)
          : share(cell.value_paise, milli, cell.quantity_milli),
      id = makeAdjustment(
        g,
        {
          store_id: place.id,
          kind: "WRITE_OFF",
          source,
          reason: `${writeOffSources[source]}: ${note}`,
          lines: [
            {
              item_id: item.id,
              unit,
              quantity_milli: -milli,
              rate_paise: rate,
              value_paise: value,
              reason: source === "UNUSED" ? "OTHER" : "DAMAGE",
              note,
              ...placeIn(g, item),
            },
          ],
        },
        key,
      );
    return oneAdjustment(deps, actor, id);
  });
}
// ---------- posting ----------
// What was lost on the road left the store with its transfer, so only its cost
// is booked. Everything else changes the stock too.
function postLine(g, a, l) {
  const { s } = g,
    item = s.find("mdm_items", l.item_id),
    out = l.quantity_milli < 0,
    milli = Math.abs(l.quantity_milli),
    cost = (paise, id = l.id) => ({
      ...costIn(s, a.project_id, l, item, l.unit, {
        eventId: id,
        amountPaise: paise,
        quantityMilli: milli,
      }),
    });
  if (a.kind === "TRANSIT") {
    const line = s.find("inv_transfer_lines", l.transfer_line_id),
      // Costs may have come after the adjustment was written.
      paise = landedParts(line).short;
    settle(g, line, "short", a);
    return { paise, move: cost(paise, line.id + ":lost") };
  }
  const damaged = a.kind === "DAMAGED" || a.source === "DAMAGED",
    cell = stockOf(s, a.store_id, l.item_id),
    [{ valuePaise: paise, releasedPaise }] = post(g, {
      docType: adjustType,
      docId: a.id,
      docNo: a.reference,
      movedOn: today(g.deps),
      lines: [
        {
          lineId: l.id,
          storeId: a.store_id,
          itemId: l.item_id,
          damaged,
          // Material that may not be used can be lost or written off.
          anyState: true,
          ...(out
            ? { outMilli: milli }
            : {
                inMilli: milli,
                valuePaise: share(
                  cell?.quantity_milli ? cell.value_paise : l.rate_paise,
                  milli,
                  cell?.quantity_milli || 1000,
                ),
              }),
          wbsCode: l.wbs_code,
          budgetLineId: l.budget_line_id,
          costCode: l.cost_code,
        },
      ],
    });
  if (l.transfer_line_id)
    settle(g, s.find("inv_transfer_lines", l.transfer_line_id), "damaged", a);
  // What was taken off its value already is no loss again.
  if (out) return { paise, releasedPaise, move: cost(paise - releasedPaise) };
  // More than the books had gives its value back to the same line.
  const { to, ...move } = cost(paise);
  return { paise: -paise, move: { ...move, side: "out", from: to, to } };
}
const settle = (g, line, part, a) =>
  g.s.save(
    "inv_transfer_lines",
    {
      [part + "_settled"]: "WRITE_OFF",
      [part + "_settled_on"]: today(g.deps),
      [part + "_note"]: a.reference,
    },
    line,
  );
function postAdjustment(g, a) {
  const { s, deps, actor } = g,
    day = today(deps),
    moves = [],
    lines = [];
  for (const l of adjustmentLines(s, a.id)) {
    const { paise, releasedPaise = 0, move } = postLine(g, a, l),
      rate_paise = averageRate(Math.abs(paise), Math.abs(l.quantity_milli));
    s.save(
      "inv_adjustment_lines",
      { value_paise: paise, rate_paise, released_paise: releasedPaise },
      l,
    );
    if (paise > releasedPaise || paise < 0) moves.push(move);
    lines.push({
      id: l.id,
      itemId: l.item_id,
      quantityMilli: l.quantity_milli,
      amountPaise: paise - releasedPaise,
      releasePaise: releasedPaise,
      reason: l.reason,
    });
  }
  // A loss is positive. What was found more takes from it.
  const total = lines.reduce((n, l) => n + l.amountPaise, 0),
    released = lines.filter((l) => l.releasePaise),
    releasedTotal = released.reduce((n, l) => n + l.releasePaise, 0),
    sent = emit(deps, actor, "inv.adjust.posted", {
      projectId: a.project_id,
      docNo: a.reference,
      docId: a.id,
      kind: a.kind,
      amountPaise: total,
      lines,
      moves,
    });
  queuePosting(deps, actor, {
    eventId: sent,
    module: "inv",
    eventName: "inv.adjust.posted",
    docType: adjustType,
    docId: a.id,
    docNo: a.reference,
    projectId: a.project_id,
    amountPaise: total,
    postingDate: day,
  });
  // The books take the stock out at its whole value, and what was taken off it
  // before comes back from the provision: only the rest is the loss. The budget
  // has the rest already, which `inLoss` tells it.
  if (releasedTotal)
    queuePosting(deps, actor, {
      eventId: emit(deps, actor, "inv.value_reduction.released", {
        projectId: a.project_id,
        docNo: a.reference,
        docId: a.id,
        amountPaise: -releasedTotal,
        inLoss: true,
        lines: released.map((l) => bookedOn(g, l.itemId, l.id, -l.releasePaise)),
      }),
      module: "inv",
      eventName: "inv.value_reduction.released",
      docType: adjustType,
      docId: a.id,
      docNo: a.reference,
      projectId: a.project_id,
      amountPaise: -releasedTotal,
      postingDate: day,
    });
  s.save(
    "inv_adjustments",
    {
      state: "APPROVED",
      amount_paise: worthOf(adjustmentLines(s, a.id)),
      posted_on: day,
    },
    s.find("inv_adjustments", a.id),
  );
}
// ---------- reading ----------
const linkTo = (a, project, transferId) =>
  (transferId ? transfersPath : adjustmentsPath) +
  "?" +
  new URLSearchParams({ id: transferId ?? a.id, project });
const transferOf = (s, a) =>
  s.one(
    "SELECT t.transfer_id AS id FROM inv_adjustment_lines l JOIN inv_transfer_lines t ON t.id=l.transfer_line_id WHERE l.company_id=? AND l.adjustment_id=? LIMIT 1",
    s.c,
    a.id,
  )?.id ?? null;
export const percentOf = (part, all) =>
  all ? Math.round((part * 10000) / all) / 100 : null;
// The part of the reduction that would leave with a line.
function reductionIn(s, a, l) {
  if (l.quantity_milli >= 0 || l.transfer_line_id || a.source === "DAMAGED")
    return 0;
  const cell = stockOf(s, a.store_id, l.item_id),
    out = Math.min(-l.quantity_milli, cell?.quantity_milli ?? 0);
  return out
    ? share(reducedOf(s, a.store_id, l.item_id), out, cell.quantity_milli)
    : 0;
}
export function oneAdjustment(deps, actor, id) {
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor),
    a = s.one(
      "SELECT * FROM inv_adjustments WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
      s.c,
      String(id),
      String(id),
    );
  check(a, 404, "Adjustment unavailable");
  const g = invScope(deps, actor, a.project_id, storesHome, flag),
    count = a.count_id && s.find("inv_counts", a.count_id),
    transferId = transferOf(s, a),
    values = can(actor, storesReport, { projectId: a.project_id }),
    lines = adjustmentLines(s, a.id),
    protocol = protocolOf(g, adjustType, a.id);
  return {
    id: a.id,
    reference: a.reference,
    project: a.project_id,
    store: s.find("inv_stores", a.store_id).name,
    kind: a.kind,
    kindLabel: adjustKinds[a.kind],
    reason: a.reason,
    state: a.state,
    label: adjustStates[a.state],
    waitingWith: protocol?.waitingWith?.names ?? [],
    madeBy: s.person(a.created_by)?.name ?? null,
    madeAt: a.created_at,
    postedOn: a.posted_on,
    count: count && {
      id: count.id,
      reference: count.reference,
      countedAt: count.counted_at,
      blind: !!count.blind,
      by: s.person(count.created_by)?.name ?? null,
    },
    transfer: transferId && {
      id: transferId,
      reference: s.find("inv_transfers", transferId).reference,
    },
    values,
    amountPaise: values ? a.amount_paise : null,
    // A count that came back is corrected line by line.
    canCorrect:
      !!count && a.state === "RETURNED" && count.created_by === actor.userId,
    lines: lines.map((l) => ({
      id: l.id,
      countLineId: l.count_line_id,
      itemId: l.item_id,
      item: s.find("mdm_items", l.item_id).name,
      unit: l.unit,
      bookMilli: l.book_milli,
      countedMilli: l.counted_milli,
      differenceMilli: l.quantity_milli,
      percent: percentOf(l.quantity_milli, l.book_milli),
      allowancePercent: l.allowance === null ? null : l.allowance / 100,
      within: l.within === null ? null : !!l.within,
      ratePaise: values ? l.rate_paise : null,
      // The loss of a line. What was found more is below zero.
      valuePaise: values ? l.value_paise : null,
      // What was taken off its value before. Only the rest is the loss.
      reducedPaise: values
        ? a.posted_on
          ? l.released_paise
          : reductionIn(s, a, l)
        : null,
      reason: l.reason,
      reasonLabel: countReasons[l.reason] ?? null,
      note: l.note,
      photos: l.count_line_id ? photosOf(g, l.count_line_id, countEntity) : [],
    })),
  };
}
export const adjustResolver = (deps) => ({
  chain: adjustType,
  submitContext: (actor, projectId, id) => ({
    siteAccountant: !!store(deps, actor).role("SACC", projectId),
    shelfLife:
      store(deps, actor).find("inv_adjustments", id)?.source === "EXPIRED",
  }),
  // A count that came back may be worth something else now.
  resubmitAmount: (actor, d) =>
    store(deps, actor).find("inv_adjustments", d.doc_id).amount_paise ||
    undefined,
  card(d) {
    const { s } = cardScope(deps, d),
      a = s.find("inv_adjustments", d.doc_id);
    return {
      vendor: s.find("inv_stores", a.store_id).name,
      amountPaise: a.amount_paise,
      note: a.reason,
      link: linkTo(a, d.project_id, transferOf(s, a)),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) => {
    const row = valid(id) && store(deps, a).find("inv_adjustments", id);
    return (
      row?.project_id === projectId &&
      // A loss on the road came with the transfers.
      [flag, transferFlag].some((f) =>
        isEnabled(deps.db, f, deps.config.mode, a.companyId),
      ) &&
      (can(a, storesHome, { projectId }) ||
        // Quality checks what is past its shelf life, without the Stores pages.
        (row.source === "EXPIRED" && holds(a, "QCE", projectId)))
    );
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      a = s.find("inv_adjustments", d.doc_id);
    return {
      adjustment: [
        a.reference,
        adjustmentLines(s, a.id).map((l) => [l.item_id, l.quantity_milli]),
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      a = s.find("inv_adjustments", d.doc_id),
      count = a.count_id && s.find("inv_counts", a.count_id);
    if (a.posted_on || a.state === d.status) return;
    if (d.status === "APPROVED")
      postAdjustment({ deps, actor, s, projectId: a.project_id }, a);
    else s.save("inv_adjustments", { state: d.status }, a);
    if (count)
      s.save(
        "inv_counts",
        d.status === "APPROVED"
          ? { state: "POSTED", posted_on: today(deps) }
          : { state: d.status },
        count,
      );
  },
});
