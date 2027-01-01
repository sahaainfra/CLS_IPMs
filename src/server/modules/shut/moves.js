// The movements of shuttering. Every movement is posted at once, except a
// transfer to another project and a damage or loss: both wait for approval.
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  areaOf,
  arrivalEntity,
  count,
  lossType,
  moveEntity,
  moveKinds,
  movePhotos,
  moveStates,
  movesPath,
  outcomes,
  pieceStates,
  shutMove,
  shutView,
  sources,
  transferType,
  units,
} from "../../../shared/shuttering.js";
import { ewayFrom, ewayFromPaise } from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { checkDrawingRefs } from "../engg/drawingRefs.js";
import { dayOf, partnerName, partnerOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { photosOf, protocolOf } from "../inv/issueRead.js";
import { attachPhotos } from "../inv/issues.js";
import { post, unitOf, valueOf } from "../inv/posting.js";
import { freeStock } from "../inv/requisitions.js";
import { registrationOf, setting } from "../inv/transferGst.js";
import { atomic, store } from "../updates/store.js";
import { placesOf } from "./places.js";
import {
  inList,
  likeOf,
  may,
  nextNumber,
  optionOf,
  pageOf,
  seesMoney,
  shutProjects,
  shutScope,
} from "./service.js";
import { visible } from "./items.js";
import { layersOf, put, sumOf, take } from "./stock.js";
const table = moveEntity;
export const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM shut_move_lines WHERE company_id=? AND move_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
// What each kind takes and gives. `from` and `to` are the places it needs,
// `states` the states it may take pieces out of.
const rules = {
  RECEIVE: { to: ["YARD", "SITE"] },
  ISSUE: { from: true, to: ["AREA", "SITE"], states: ["READY"] },
  DESHUTTER: { from: true, to: ["YARD", "SITE", "AREA"], states: ["IN_USE"] },
  SHIFT: {
    from: true,
    to: ["YARD", "SITE", "AREA"],
    states: ["READY", "REPAIR", "SCRAP"],
  },
  TRANSFER: { from: true, states: ["READY", "REPAIR"] },
  REPAIR: { from: true, states: ["READY"] },
  REPAIRED: { from: true, states: ["REPAIR"] },
  LOSS: { from: true, states: ["READY", "REPAIR", "IN_USE"] },
  RETURN: { from: true, states: ["READY", "REPAIR", "SCRAP"] },
};
const gone = ["SCRAP", "LOST"];
function placeFor(g, id, kinds, words) {
  const row = valid(id) && g.s.find("shut_places", id);
  check(row?.project_id === g.projectId, 422, words);
  check(row.state === "ACTIVE", 422, row.name + " is closed");
  check(kinds === true || kinds.includes(row.kind), 422, words);
  return row;
}
// The person or the subcontractor who answers for a damage or a loss.
function answerable(g, b) {
  check(
    !!b.responsibleUserId !== !!b.responsiblePartnerId,
    422,
    "Say who answers for it: one person or one subcontractor",
  );
  if (b.responsiblePartnerId)
    return {
      responsible_partner_id: partnerOf(
        g,
        b.responsiblePartnerId,
        "Choose the subcontractor",
        "Subcontractor",
      ).id,
    };
  const person = g.s.person(b.responsibleUserId);
  check(
    person && can(person, "ui.home.view", { projectId: g.projectId }),
    422,
    "Choose a person of this project",
  );
  return { responsible_user_id: person.userId };
}
// What a piece is worth when it is lost or damaged beyond repair: the rates of
// the hirer, or what it cost us. Without a rate the paper says so.
const worthOf = (item, outcome) =>
  item.ownership === "OWN"
    ? item.cost_paise
    : outcome === "LOST"
      ? item.loss_paise
      : item.damage_paise;
function readLines(g, b, rule, from, to) {
  const { s } = g,
    { kind } = b;
  check(
    Array.isArray(b.lines) && b.lines.length && b.lines.length <= 100,
    422,
    "Add a line",
  );
  const rows = b.lines.map((l) => {
    const item = visible(s, l?.itemId, [g.projectId]);
    check(item, 422, "Choose an item");
    check(item.state === "ACTIVE", 422, item.name + " is closed");
    const milli = l.quantityMilli;
    check(
      Number.isSafeInteger(milli) &&
        milli > 0 &&
        milli <= 1e12 &&
        (item.unit === "M2" || milli % 1000 === 0),
      422,
      item.unit === "M2" ? "Enter a quantity" : "Enter whole pieces",
    );
    check(
      item.ownership === "RENTED" || kind !== "RETURN",
      422,
      item.name + " is our own. Only rented pieces go back to a hirer",
    );
    check(
      item.ownership === "OWN" || kind !== "TRANSFER",
      422,
      item.name + " is hired for this project. It does not go to another one",
    );
    const fromState = rule.states
      ? rule.states.length === 1
        ? rule.states[0]
        : l.state
      : null;
    check(
      !rule.states || rule.states.includes(fromState),
      422,
      "Choose the state of the pieces",
    );
    // A pour area may name the component; only what is in use stands on one.
    let component = null;
    if (l.componentId) {
      component = valid(l.componentId) && s.find("shut_components", l.componentId);
      const place = kind === "ISSUE" ? to : from;
      check(
        component?.project_id === g.projectId &&
          component.place_id === place?.id &&
          (kind === "ISSUE" || fromState === "IN_USE"),
        422,
        "Choose a component of this pour area",
      );
    }
    const outcome =
      kind === "DESHUTTER" ? (l.outcome ?? "READY") : kind === "LOSS" ? l.outcome : null;
    check(
      outcome === null ||
        (Object.hasOwn(outcomes, outcome) &&
          (kind === "DESHUTTER" || gone.includes(outcome))),
      422,
      "Choose the condition",
    );
    // What the repair of these pieces cost. It is spread over their uses.
    const repair = kind === "REPAIRED" ? (l.repairPaise ?? null) : null;
    check(
      repair === null || (Number.isSafeInteger(repair) && repair >= 0 && repair <= 1e12),
      422,
      "Check the repair cost",
    );
    return { item, component, milli, fromState, outcome, stock: l.stockItemId ?? null, repair };
  });
  const keys = rows.map((r) =>
    [r.item.id, r.component?.id, r.fromState, r.outcome, r.stock].join("|"),
  );
  check(new Set(keys).size === keys.length, 422, "The same item is there twice");
  return rows;
}
const saveLine = (g, moveId, position, r, more = {}) =>
  g.s.save("shut_move_lines", {
    project_id: g.projectId,
    move_id: moveId,
    position,
    item_id: r.item.id,
    component_id: r.component?.id ?? null,
    quantity_milli: r.milli,
    from_state: r.fromState,
    outcome: r.outcome,
    ...more,
  });
const bucket = (projectId, r, placeId, state) => ({
  projectId,
  itemId: r.item.id,
  placeId,
  // Only what is in use stands on a component.
  componentId: state === "IN_USE" ? (r.component?.id ?? null) : null,
  state,
});
const since = (day, milli) => [{ since: day, milli }];
// Pieces from ordinary stock leave the store at its average, so that no plate
// is counted in Stores and here.
function fromStores(g, move, rows, ids) {
  const { s } = g,
    place = s.find("inv_stores", move.store_id);
  const posted = post(g, {
    docType: "SHUT_RECEIVE",
    docId: move.id,
    docNo: move.reference,
    movedOn: move.day,
    lines: rows.map((r, i) => {
      const item = valid(r.stock) && s.find("mdm_items", r.stock);
      check(item?.project_id === g.projectId, 422, "Choose the item of the store");
      const unit = unitOf(s, item.id),
        free = freeStock(s, place.id, item.id, g.day).freeMilli;
      check(
        /^(no|nos|no\.|nos\.|each|pcs|pc)$/i.test(unit) === (r.item.unit === "NOS"),
        422,
        `${item.name} is kept in ${unit || "no unit"} and ${r.item.name} in ${units[r.item.unit]}`,
      );
      check(
        r.milli <= free,
        422,
        `${item.name}: only ${count(free)} ${unit} is free, ${place.name}`,
      );
      return {
        lineId: ids[i],
        storeId: place.id,
        itemId: item.id,
        outMilli: r.milli,
      };
    }),
  });
  posted.forEach((p, i) =>
    s.save(
      "shut_move_lines",
      { rate_paise: p.ratePaise, value_paise: p.valuePaise },
      s.find("shut_move_lines", ids[i]),
    ),
  );
  const amount = posted.reduce((n, p) => n + p.valuePaise, 0);
  s.save(table, { amount_paise: amount }, s.find(table, move.id));
  if (amount)
    emit(g.deps, g.actor, "shut.pieces.taken", {
      docType: "SHUT_RECEIVE",
      docId: move.id,
      docNo: move.reference,
      projectId: g.projectId,
      amountPaise: amount,
      postingDate: move.day,
    });
}
// The paper of a damage or a loss. Its pieces wait apart until it is decided.
function raiseLoss(g, b, rows, { placeId, day, parentId = null, key, photos }) {
  const { s } = g,
    who = answerable(g, b),
    reason = textOf(b.reason, "Say what happened", { needed: true, most: 300 }),
    amount = rows.reduce(
      (n, r) =>
        n +
        (r.item.ownership === "OWN"
          ? valueOf(r.milli, worthOf(r.item, r.outcome) ?? 0)
          : 0),
      0,
    ),
    rented = rows.reduce(
      (n, r) =>
        n +
        (r.item.ownership === "RENTED"
          ? valueOf(r.milli, worthOf(r.item, r.outcome) ?? 0)
          : 0),
      0,
    );
  check(
    !rows.some((r) => r.outcome === "SCRAP") ||
      photos?.some((p) => p?.purpose === "SHUT_DAMAGE"),
    422,
    "Add a photo of the damage",
  );
  const id = s.save(table, {
    project_id: g.projectId,
    reference: nextNumber(g, key + ":loss"),
    kind: "LOSS",
    day,
    from_place_id: placeId,
    parent_id: parentId,
    reason,
    amount_paise: amount + rented,
    state: "SUBMITTED",
    ...who,
  });
  rows.forEach((r, position) => {
    const worth = worthOf(r.item, r.outcome),
      lineId = saveLine(g, id, position, r, {
        rate_paise: worth,
        value_paise: worth === null ? null : valueOf(r.milli, worth),
      }),
      ref = { moveId: id, lineId, day };
    put(
      g,
      bucket(g.projectId, r, placeId, "CHECK"),
      take(g, bucket(g.projectId, r, placeId, r.fromState), r.milli, ref),
      ref,
    );
  });
  attachPhotos(
    g,
    moveEntity,
    id,
    movePhotos,
    photos?.filter((p) => p?.purpose === "SHUT_DAMAGE"),
    key + ":loss",
  );
  workflow(g.deps).submit(
    g.actor,
    {
      docType: lossType,
      docId: id,
      docNo: s.find(table, id).reference,
      projectId: g.projectId,
      amount: amount + rented,
    },
    key + ":loss:submit",
  );
  return id;
}
export function createMove(deps, { actor, body: b }, key) {
  const g = shutScope(deps, actor, b?.projectId, shutMove),
    { s, projectId } = g,
    { kind } = b;
  check(Object.hasOwn(rules, kind ?? ""), 422, "Choose the kind of movement");
  check(
    optionOf(s, projectId, "shut.opt.enabled"),
    409,
    "The shuttering register is switched off for this project",
  );
  const rule = rules[kind],
    day = dayOf(b.day ?? g.day, "Check the date", { needed: true, latest: g.day }),
    from = rule.from
      ? placeFor(g, b.fromPlaceId, rule.from, "Choose where the pieces are")
      : null;
  let to = null,
    other = null;
  if (kind === "TRANSFER") {
    other = valid(b.toProjectId) && b.toProjectId !== projectId
      ? s.one(
          "SELECT code FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          b.toProjectId,
        )
      : null;
    check(other, 422, "Choose the receiving project");
  } else if (rule.to)
    to = placeFor(g, b.toPlaceId, rule.to, "Choose where the pieces go");
  check(!from || !to || from.id !== to.id || kind === "DESHUTTER", 422, "Choose two different places");
  const rows = readLines(g, b, rule, from, to),
    photos = b.photos;
  check(
    photos === undefined || (Array.isArray(photos) && photos.length <= 10),
    422,
    "Check the photos",
  );
  if (kind === "LOSS")
    return atomic(deps.db, () =>
      oneMove(deps, {
        actor,
        params: { id: raiseLoss(g, b, rows, { placeId: from.id, day, key, photos }) },
      }),
    );
  let source = null,
    storeId = null;
  if (kind === "RECEIVE") {
    source = b.source;
    check(Object.hasOwn(sources, source ?? ""), 422, "Say where the pieces come from");
    check(
      rows.every((r) => (r.item.ownership === "RENTED") === (source === "HIRE")),
      422,
      "Own and rented pieces do not come on one paper",
    );
    if (source === "STORES") {
      const place = valid(b.storeId) && s.find("inv_stores", b.storeId);
      check(place?.project_id === projectId, 422, "Choose a store of this project");
      check(day === g.day, 422, "Pieces leave the store today");
      storeId = place.id;
    }
    check(
      source !== "HIRE" ||
        new Set(rows.map((r) => r.item.vendor_id)).size === 1,
      422,
      "One paper holds the pieces of one hirer",
    );
  }
  const hirer = kind === "RETURN" || source === "HIRE";
  check(
    kind !== "RETURN" || new Set(rows.map((r) => r.item.vendor_id)).size === 1,
    422,
    "One paper holds the pieces of one hirer",
  );
  const challan = textOf(b.challanNo, "Enter the challan number", {
    needed: hirer,
    most: 40,
  });
  check(
    !hirer || photos?.some((p) => p?.purpose === "SHUT_PIECES"),
    422,
    "Add a photo of the pieces",
  );
  const bad = rows.filter((r) => gone.includes(r.outcome)),
    set = b.setId ? s.find("shut_sets", String(b.setId)) : null;
  check(
    !b.setId || (set?.project_id === projectId && kind === "ISSUE"),
    422,
    "Choose a formwork set of this project",
  );
  if (kind === "TRANSFER")
    check(b.reason, 422, "Say why it is needed");
  return atomic(deps.db, () => {
    const worth = (r) =>
        r.item.cost_paise === null ? null : valueOf(r.milli, r.item.cost_paise),
      amount =
        kind === "TRANSFER" ? rows.reduce((n, r) => n + (worth(r) ?? 0), 0) : 0,
      id = s.save(table, {
        project_id: projectId,
        to_project_id: other?.code ?? null,
        reference: nextNumber(g, key),
        kind,
        day,
        from_place_id: from?.id ?? null,
        to_place_id: to?.id ?? null,
        set_id: set?.id ?? null,
        partner_id: hirer
          ? rows[0].item.vendor_id
          : (partnerOf(
              g,
              kind === "ISSUE" ? b.partnerId : null,
              "Choose the subcontractor",
              "Subcontractor",
            )?.id ?? null),
        source,
        store_id: storeId,
        challan_no: challan,
        vehicle_no: textOf(b.vehicleNo, "The text is too long", { most: 20 }),
        reason: textOf(b.reason, "The text is too long", { most: 300 }),
        amount_paise: amount,
        state: kind === "TRANSFER" ? "SUBMITTED" : "POSTED",
      }),
      move = s.find(table, id),
      counts = optionOf(s, projectId, "shut.opt.uses_count");
    if (kind === "ISSUE") {
      const refs = [
        ...new Set(rows.map((r) => r.component?.revision_id).filter(Boolean)),
      ].map((revisionId) => ({ revisionId }));
      if (refs.length)
        checkDrawingRefs({
          deps,
          actor,
          projectId,
          refs,
          source: {
            module: "shut",
            docType: "SHUT_MOVE",
            docId: id,
            docNo: move.reference,
          },
        });
    }
    const ids = rows
      .filter((r) => !bad.includes(r))
      .map((r, position) => {
        const own = r.item.ownership === "OWN",
          lineId = saveLine(g, id, position, r, {
            stock_item_id: source === "STORES" ? r.stock : null,
            uses_milli: kind === "DESHUTTER" && own && counts ? r.milli : 0,
            ...(r.repair !== null && { value_paise: r.repair }),
            ...(kind === "TRANSFER" && {
              rate_paise: r.item.cost_paise,
              value_paise: worth(r),
            }),
          }),
          ref = { moveId: id, lineId, day },
          at = (placeId, state) => bucket(projectId, r, placeId, state);
        if (kind === "RECEIVE")
          put(g, at(to.id, "READY"), since(day, r.milli), ref);
        else if (kind !== "TRANSFER") {
          const layers = take(g, at(from.id, r.fromState), r.milli, ref);
          if (kind === "ISSUE")
            put(g, at(to.id, "IN_USE"), since(day, r.milli), ref);
          if (kind === "DESHUTTER")
            put(g, at(to.id, r.outcome), since(day, r.milli), ref);
          // Moving a piece or repairing it does not end the days it stands idle.
          if (kind === "SHIFT") put(g, at(to.id, r.fromState), layers, ref);
          if (kind === "REPAIR") put(g, at(from.id, "REPAIR"), layers, ref);
          if (kind === "REPAIRED") put(g, at(from.id, "READY"), layers, ref);
        }
        return lineId;
      });
    if (source === "STORES") fromStores(g, move, rows, ids);
    attachPhotos(
      g,
      moveEntity,
      id,
      movePhotos,
      photos?.filter((p) => !(bad.length && p?.purpose === "SHUT_DAMAGE")),
      key,
    );
    if (bad.length)
      raiseLoss(g, b, bad, { placeId: from.id, day, parentId: id, key, photos });
    if (kind === "TRANSFER")
      workflow(deps).submit(
        actor,
        {
          docType: transferType,
          docId: id,
          docNo: move.reference,
          projectId,
          amount,
        },
        key + ":submit",
      );
    else
      emit(deps, actor, "shut.move.posted", {
        projectId,
        docId: id,
        docNo: move.reference,
        kind,
      });
    return oneMove(deps, { actor, params: { id } });
  });
}
// ---------- a transfer after its approval ----------
// A lorry between two GST registrations needs an e-way bill from the amount
// that Finance set, the same rule as a transfer of Stores.
export function ewayRule(s, m, day) {
  const from = registrationOf(s, m.project_id, day),
    to = registrationOf(s, m.to_project_id, day),
    least =
      Number(setting(s, m.project_id, ewayFrom) ?? ewayFromPaise) ||
      ewayFromPaise;
  return {
    needed:
      m.amount_paise >= least && (!from || !to || from.gstin !== to.gstin),
    leastPaise: least,
  };
}
export function dispatchMove(deps, { actor, params, body: b = {} }) {
  const { row: m } = openMove(deps, actor, params.id),
    g = shutScope(deps, actor, m.project_id, shutMove),
    { s, day } = g;
  check(m.kind === "TRANSFER" && m.state === "APPROVED", 409, "This paper cannot leave now");
  const eway = textOf(b.ewayNo, "The text is too long", { most: 20 }),
    rule = ewayRule(s, m, day),
    to = s.one(
      "SELECT * FROM shut_places WHERE company_id=? AND project_id=? AND kind IN ('YARD','SITE') AND state='ACTIVE' AND deleted_at IS NULL ORDER BY CASE kind WHEN 'YARD' THEN 0 ELSE 1 END,code LIMIT 1",
      s.c,
      m.to_project_id,
    );
  check(!eway || /^\d{12}$/.test(eway), 422, "An e-way bill has 12 digits");
  check(!rule.needed || eway, 422, "Enter the e-way bill number");
  check(to, 422, "The receiving project has no yard yet");
  return atomic(deps.db, () => {
    for (const l of linesOf(s, m.id)) {
      const r = { item: { id: l.item_id }, component: null },
        ref = { moveId: m.id, lineId: l.id, day };
      take(
        g,
        bucket(m.project_id, r, m.from_place_id, l.from_state),
        l.quantity_milli,
        ref,
      );
      put(
        g,
        bucket(m.to_project_id, r, to.id, "TRANSIT"),
        since(day, l.quantity_milli),
        ref,
      );
    }
    s.save(
      table,
      {
        state: "DISPATCHED",
        dispatched_on: day,
        dispatched_by: s.me,
        to_place_id: to.id,
        eway_no: eway,
        vehicle_no:
          textOf(b.vehicleNo, "The text is too long", { most: 20 }) ??
          m.vehicle_no,
      },
      m,
    );
    if (m.amount_paise)
      emit(deps, actor, "shut.transfer.dispatched", {
        docType: transferType,
        docId: m.id,
        docNo: m.reference,
        projectId: m.project_id,
        toProjectId: m.to_project_id,
        amountPaise: m.amount_paise,
        postingDate: day,
      });
    return oneMove(deps, { actor, params });
  });
}
// The receiving site counts every line: good, to repair, damaged or missing.
export function receiveMove(deps, { actor, params, body: b = {} }, key) {
  const { row: m } = openMove(deps, actor, params.id);
  check(m.kind === "TRANSFER", 409, "Nothing is on the road on this paper");
  const g = shutScope(deps, actor, m.to_project_id, shutMove),
    { s, day } = g,
    lines = linesOf(s, m.id);
  check(m.state === "DISPATCHED", 409, "Nothing is on the road on this paper");
  const to = placeFor(g, b.placeId ?? m.to_place_id, ["YARD", "SITE"], "Choose where the pieces go");
  check(Array.isArray(b.lines) && b.lines.length === new Set(b.lines.map((l) => l?.lineId)).size, 422, "Count every line");
  const counted = lines
    .map((l) => ({ l, open: l.quantity_milli - l.received_milli }))
    .filter((x) => x.open)
    .map(({ l, open }) => {
      const told = b.lines.find((x) => x?.lineId === l.id) ?? {},
        parts = Object.keys(outcomes).map((k) => [k, told[k] ?? 0]),
        item = s.find("shut_items", l.item_id);
      check(
        parts.every(
          ([, n]) =>
            Number.isSafeInteger(n) &&
            n >= 0 &&
            (item.unit === "M2" || n % 1000 === 0),
        ) && parts.reduce((n, [, x]) => n + x, 0) === open,
        422,
        `${item.name}: ${count(open)} ${units[item.unit]} are on the road. Count them all`,
      );
      return { l, item, open, parts: Object.fromEntries(parts) };
    });
  const bad = counted.flatMap(({ item, parts }) =>
    gone
      .filter((k) => parts[k])
      .map((k) => ({
        item,
        component: null,
        milli: parts[k],
        fromState: "TRANSIT",
        outcome: k,
      })),
  );
  return atomic(deps.db, () => {
    for (const { l, item, open, parts } of counted) {
      const ref = { moveId: m.id, lineId: l.id, day };
      for (const state of ["READY", "REPAIR"]) {
        if (!parts[state]) continue;
        const r = { item, component: null };
        take(g, bucket(g.projectId, r, m.to_place_id, "TRANSIT"), parts[state], ref);
        put(g, bucket(g.projectId, r, to.id, state), since(day, parts[state]), ref);
      }
      s.save("shut_move_lines", { received_milli: l.received_milli + open }, l);
    }
    s.save(
      table,
      { state: "RECEIVED", received_on: day, received_by: s.me },
      s.find(table, m.id),
    );
    attachPhotos(
      g,
      arrivalEntity,
      m.id,
      movePhotos,
      b.photos?.filter((p) => !(bad.length && p?.purpose === "SHUT_DAMAGE")),
      key,
    );
    if (bad.length)
      raiseLoss(g, b, bad, {
        placeId: m.to_place_id,
        day,
        parentId: m.id,
        key,
        photos: b.photos,
      });
    emit(deps, actor, "shut.move.posted", {
      projectId: g.projectId,
      docId: m.id,
      docNo: m.reference,
      kind: "TRANSFER",
    });
    return oneMove(deps, { actor, params });
  });
}
// ---------- what a decision does ----------
export function decideTransfer(deps, actor, d) {
  const s = store(deps, actor),
    m = s.find(table, d.doc_id);
  if (m.state !== d.status && !["DISPATCHED", "RECEIVED"].includes(m.state))
    s.save(table, { state: d.status }, m);
}
export function decideLoss(deps, actor, d) {
  const s = store(deps, actor),
    m = s.find(table, d.doc_id),
    g = { deps, actor, s, projectId: m.project_id },
    // Decided once: a second call finds the state already there.
    over = ["APPROVED", "REJECTED", "WITHDRAWN"];
  if (m.state === d.status || over.includes(m.state)) return;
  s.save(table, { state: d.status }, m);
  if (!over.includes(d.status)) return;
  const done = d.status === "APPROVED",
    // The pieces leave their waiting place on the day of the decision.
    day = new Date((deps.clock ?? Date.now)()).toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    }),
    parent = m.parent_id ? s.find(table, m.parent_id) : null;
  let own = 0;
  for (const l of linesOf(s, m.id)) {
    const item = s.find("shut_items", l.item_id),
      component = l.component_id ? { id: l.component_id } : null,
      r = { item, component },
      ref = { moveId: m.id, lineId: l.id, day },
      layers = take(
        g,
        bucket(m.project_id, r, m.from_place_id, "CHECK"),
        l.quantity_milli,
        ref,
        // The very pieces of this paper, with the day they lie idle since.
        s.all(
          "SELECT since_on AS since,in_milli AS milli FROM shut_entries WHERE company_id=? AND line_id=? AND state='CHECK' AND in_milli>0 AND deleted_at IS NULL",
          s.c,
          l.id,
        ),
      );
    if (done) {
      if (l.outcome === "SCRAP")
        put(g, bucket(m.project_id, r, m.from_place_id, "SCRAP"), layers, ref);
      if (item.ownership === "OWN") own += l.value_paise ?? 0;
      if (
        l.from_state === "IN_USE" &&
        item.ownership === "OWN" &&
        optionOf(s, m.project_id, "shut.opt.uses_count")
      )
        s.save("shut_move_lines", { uses_milli: l.quantity_milli }, l);
    } else {
      // Not agreed: the pieces are back where they were.
      put(g, bucket(m.project_id, r, m.from_place_id, l.from_state), layers, ref);
      if (l.from_state === "TRANSIT" && parent) reopen(s, parent, l);
    }
  }
  if (!done) return;
  const facts = {
    docType: lossType,
    docId: m.id,
    docNo: m.reference,
    projectId: m.project_id,
  };
  emit(deps, actor, "shut.loss.approved", facts);
  if (own)
    emit(deps, actor, "shut.loss.valued", {
      ...facts,
      amountPaise: own,
      postingDate: day,
      party: m.responsible_partner_id
        ? partnerName(s, m.responsible_partner_id)
        : null,
    });
}
// The pieces that were not missing after all are on the road again.
function reopen(s, parent, lost) {
  let left = lost.quantity_milli;
  for (const l of linesOf(s, parent.id).filter((x) => x.item_id === lost.item_id)) {
    const n = Math.min(left, l.received_milli);
    if (n) s.save("shut_move_lines", { received_milli: l.received_milli - n }, l);
    left -= n;
  }
  const now = s.find(table, parent.id);
  if (now.state === "RECEIVED")
    s.save(table, { state: "DISPATCHED", received_on: null, received_by: null }, now);
}
// ---------- reading ----------
// A transfer is open to the people of both projects.
export function openMove(deps, actor, id) {
  const { s, codes } = shutProjects(deps, actor),
    row = s.one(
      `SELECT * FROM shut_moves WHERE company_id=? AND (id=? OR reference=?) AND (project_id IN (${inList(codes)}) OR to_project_id IN (${inList(codes)})) AND deleted_at IS NULL`,
      s.c,
      String(id),
      String(id),
      ...codes,
      ...codes,
    );
  check(row, 404, "Record not found");
  const projectId = codes.includes(row.project_id)
    ? row.project_id
    : row.to_project_id;
  return { ...shutScope(deps, actor, projectId, shutView), row };
}
const placeName = (s, id) => (id ? s.find("shut_places", id)?.name : null);
export function oneMove(deps, { actor, params }) {
  const { row: m, ...g } = openMove(deps, actor, params.id),
    { s } = g,
    money = seesMoney(actor, g.projectId),
    lines = linesOf(s, m.id),
    docType =
      m.kind === "TRANSFER" ? transferType : m.kind === "LOSS" ? lossType : null,
    protocol = docType ? protocolOf(g, docType, m.id) : null,
    children = s.all(
      "SELECT id,reference,state FROM shut_moves WHERE company_id=? AND parent_id=? AND deleted_at IS NULL ORDER BY reference",
      s.c,
      m.id,
    ),
    parent = m.parent_id ? s.find(table, m.parent_id) : null;
  return {
    id: m.id,
    version: m.version,
    reference: m.reference,
    project: m.project_id,
    toProject: m.to_project_id,
    kind: m.kind,
    kindLabel: moveKinds[m.kind],
    day: m.day,
    state: m.state,
    label: moveStates[m.state],
    from: placeName(s, m.from_place_id),
    to: placeName(s, m.to_place_id),
    set: m.set_id ? s.find("shut_sets", m.set_id)?.name : null,
    partner: partnerName(s, m.partner_id),
    source: m.source ? sources[m.source] : null,
    store: m.store_id ? s.find("inv_stores", m.store_id)?.name : null,
    responsible: m.responsible_partner_id
      ? partnerName(s, m.responsible_partner_id)
      : (s.person(m.responsible_user_id)?.name ?? null),
    challanNo: m.challan_no,
    vehicleNo: m.vehicle_no,
    ewayNo: m.eway_no,
    reason: m.reason,
    madeBy: s.person(m.created_by)?.name ?? null,
    madeAt: m.created_at,
    dispatchedOn: m.dispatched_on,
    dispatchedBy: s.person(m.dispatched_by)?.name ?? null,
    receivedOn: m.received_on,
    receivedBy: s.person(m.received_by)?.name ?? null,
    ...(money && { amountPaise: m.amount_paise }),
    lines: lines.map((l) => {
      const item = s.find("shut_items", l.item_id),
        component = l.component_id && s.find("shut_components", l.component_id);
      return {
        id: l.id,
        itemId: item.id,
        item: item.name,
        code: item.code,
        ownership: item.ownership,
        unit: item.unit,
        unitLabel: units[item.unit],
        milli: l.quantity_milli,
        squareMilli: areaOf(l.quantity_milli, item.area_milli),
        component: component ? component.code + " · " + component.name : null,
        stateLabel: l.from_state ? pieceStates[l.from_state] : null,
        outcome: l.outcome ? outcomes[l.outcome] : null,
        openMilli:
          m.state === "DISPATCHED" ? l.quantity_milli - l.received_milli : 0,
        usesMilli: l.uses_milli,
        ...(money && { ratePaise: l.rate_paise, valuePaise: l.value_paise }),
      };
    }),
    components: new Set(lines.map((l) => l.component_id).filter(Boolean)).size,
    noRate: docType !== null && lines.some((l) => l.value_paise === null),
    papers: [
      ...(parent
        ? [{ id: parent.id, reference: parent.reference, label: moveStates[parent.state] }]
        : []),
      ...children.map((c) => ({
        id: c.id,
        reference: c.reference,
        label: moveStates[c.state],
      })),
    ],
    photos: [
      [moveEntity, m.project_id],
      [arrivalEntity, m.to_project_id],
    ]
      .filter(([, projectId]) => projectId && may(actor, shutView, projectId))
      .flatMap(([entity]) => photosOf(g, m.id, entity))
      .map((p) => ({ ...p, label: movePhotos[p.purpose] ?? "Photo" })),
    docType: protocol ? docType : null,
    waitingWith: protocol?.waitingWith?.names ?? [],
    eway:
      m.kind === "TRANSFER" && m.state === "APPROVED"
        ? ewayRule(s, m, g.day)
        : null,
    canDispatch:
      m.kind === "TRANSFER" &&
      m.state === "APPROVED" &&
      may(actor, shutMove, m.project_id),
    canReceive:
      m.state === "DISPATCHED" && may(actor, shutMove, m.to_project_id),
    people: m.state === "DISPATCHED" ? answerers(g, m.to_project_id) : null,
  };
}
export function moveList(x, query = {}) {
  const { s, codes } = x,
    { kind = "", ownership = "", placeId = "", setId = "", from = "", to = "", open = "" } = query,
    like = likeOf(query.q),
    paging = pageOf({ page: query.page, size: query.size });
  check(!kind || Object.hasOwn(moveKinds, kind), 422, "Choose the kind of movement");
  check(
    [from, to].every((d) => !d || date(d)) && (!from || !to || from <= to),
    422,
    "Check the period",
  );
  const marks = inList(codes),
    where = `FROM shut_moves m LEFT JOIN shut_places a ON a.id=m.from_place_id LEFT JOIN shut_places b ON b.id=m.to_place_id LEFT JOIN mdm_catalog v ON v.id=m.partner_id
      WHERE m.company_id=? AND m.deleted_at IS NULL AND (m.project_id IN (${marks}) OR m.to_project_id IN (${marks}))
      AND (?='' OR m.kind=?) AND (?='' OR m.day>=?) AND (?='' OR m.day<=?) AND (?='' OR m.from_place_id=? OR m.to_place_id=?) AND (?='' OR m.set_id=?)
      AND (?<>'true' OR m.state IN ('SUBMITTED','RETURNED','APPROVED','DISPATCHED') AND m.kind IN ('TRANSFER','LOSS') AND NOT (m.kind='LOSS' AND m.state='APPROVED'))
      AND (?='' OR EXISTS(SELECT 1 FROM shut_move_lines l JOIN shut_items i ON i.id=l.item_id WHERE l.move_id=m.id AND i.ownership=? AND l.deleted_at IS NULL))
      AND (m.reference LIKE ? ESCAPE '\\' OR coalesce(a.name,'') LIKE ? ESCAPE '\\' OR coalesce(b.name,'') LIKE ? ESCAPE '\\' OR coalesce(v.name,'') LIKE ? ESCAPE '\\'
       OR EXISTS(SELECT 1 FROM shut_move_lines l JOIN shut_items i ON i.id=l.item_id WHERE l.move_id=m.id AND l.deleted_at IS NULL AND i.name LIKE ? ESCAPE '\\'))`,
    twice = (v) => [v, v],
    args = [
      s.c,
      ...codes,
      ...codes,
      ...twice(kind),
      ...twice(from),
      ...twice(to),
      placeId,
      placeId,
      placeId,
      ...twice(setId),
      open,
      ...twice(ownership),
      like,
      like,
      like,
      like,
      like,
    ],
    { total } = s.one(`SELECT count(*) AS total ${where}`, ...args),
    rows = s.all(
      `SELECT m.*,a.name AS from_name,b.name AS to_name,v.name AS partner ${where} ORDER BY m.day DESC,m.reference DESC LIMIT ? OFFSET ?`,
      ...args,
      paging.size,
      paging.skip,
    ),
    lines = Map.groupBy(
      s.all(
        "SELECT l.move_id,l.quantity_milli AS milli,i.name,i.unit,i.ownership FROM shut_move_lines l JOIN shut_items i ON i.id=l.item_id WHERE l.company_id=? AND l.move_id IN (SELECT value FROM json_each(?)) AND l.deleted_at IS NULL ORDER BY l.position",
        s.c,
        JSON.stringify(rows.map((r) => r.id)),
      ),
      (l) => l.move_id,
    );
  return {
    rows: rows.map((m) => {
      const own = lines.get(m.id) ?? [],
        names = [...new Set(own.map((l) => l.name))];
      return {
        id: m.id,
        reference: m.reference,
        project: m.project_id,
        toProject: m.to_project_id,
        kind: m.kind,
        kindLabel: moveKinds[m.kind],
        day: m.day,
        state: m.state,
        label: moveStates[m.state],
        from: m.from_name,
        to: m.to_name ?? m.to_project_id,
        partner: m.partner,
        what: names[0] + (names.length > 1 ? " + " + (names.length - 1) : ""),
        ownership: [...new Set(own.map((l) => l.ownership))],
        // Pieces only. What is counted in m² stands beside them.
        pieces: sumOf(own.filter((l) => l.unit === "NOS")),
        squareMilli: sumOf(own.filter((l) => l.unit === "M2")),
      };
    }),
    page: { page: paging.page, size: paging.size, total },
  };
}
export function listMoves(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId);
  return {
    projects: x.projects,
    places: placesOf(x.s, x.codes, true),
    canCreate: x.chosen.some((p) => may(actor, shutMove, p.code)),
    ...moveList(x, query),
  };
}
// Who may be named for a damage: the people and the subcontractors.
const answerers = ({ s }, projectId) => ({
  users: s.all(
    `SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments r ON r.user_id=u.id AND r.company_id=u.company_id
     WHERE u.company_id=? AND u.deleted_at IS NULL AND r.deleted_at IS NULL AND r.project_id=? ORDER BY u.name`,
    s.c,
    projectId,
  ),
  partners: s.all(
    "SELECT id,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND json_extract(details,'$.kind')='Subcontractor' AND deleted_at IS NULL ORDER BY name",
    s.c,
  ),
});
// What the form of a movement chooses from, with what lies at each place now.
export function moveStart(deps, { actor, query = {} }) {
  const { projects, chosen } = shutProjects(deps, actor, query.projectId, shutMove),
    projectId = chosen[0].code,
    g = shutScope(deps, actor, projectId, shutMove),
    { s } = g,
    layers = layersOf(s, [projectId]);
  return {
    projects,
    project: projectId,
    day: g.day,
    enabled: optionOf(s, projectId, "shut.opt.enabled"),
    places: placesOf(s, [projectId]),
    components: s.all(
      "SELECT id,place_id AS placeId,code,name FROM shut_components WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      projectId,
    ),
    items: s
      .all(
        "SELECT * FROM shut_items i WHERE i.company_id=? AND i.state='ACTIVE' AND i.deleted_at IS NULL AND (i.ownership='OWN' OR i.hire_project=?) ORDER BY i.ownership,i.name",
        s.c,
        projectId,
      )
      .map((i) => ({
        id: i.id,
        code: i.code,
        name: i.name,
        ownership: i.ownership,
        unit: i.unit,
        unitLabel: units[i.unit],
        vendorId: i.vendor_id,
        vendor: partnerName(s, i.vendor_id),
      })),
    here: Object.values(
      Object.groupBy(layers, (l) =>
        [l.item_id, l.place_id, l.component_id, l.state].join("|"),
      ),
    ).map((list) => ({
      itemId: list[0].item_id,
      placeId: list[0].place_id,
      componentId: list[0].component_id,
      state: list[0].state,
      milli: sumOf(list),
    })),
    sets: s
      .all(
        "SELECT id,code,name FROM shut_sets WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
        s.c,
        projectId,
      )
      .map((x) => ({
        ...x,
        lines: s
          .all(
            "SELECT item_id AS itemId,quantity_milli AS milli FROM shut_set_lines WHERE company_id=? AND set_id=? AND deleted_at IS NULL",
            s.c,
            x.id,
          ),
      })),
    otherProjects: s.all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND code<>? AND deleted_at IS NULL ORDER BY code",
      s.c,
      projectId,
    ),
    stores: s
      .all(
        "SELECT id,name FROM inv_stores WHERE company_id=? AND project_id=? AND kind<>'FUEL' AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
        s.c,
        projectId,
      )
      .map((x) => ({
        ...x,
        items: s
          .all(
            "SELECT i.id,i.name,k.quantity_milli AS milli FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id WHERE k.company_id=? AND k.store_id=? AND k.quantity_milli>0 AND k.deleted_at IS NULL ORDER BY i.name",
            s.c,
            x.id,
          )
          .map((i) => ({ ...i, unit: unitOf(s, i.id) })),
      })),
    ...answerers(g, projectId),
  };
}
const filesOf = (deps, project) => (actor, id) => {
  const m = valid(id) && store(deps, actor).find(table, id),
    projectId = m?.[project];
  if (!projectId) return null;
  return {
    projectId,
    canView: can(actor, shutView, { projectId }),
    canAttach: can(actor, shutMove, { projectId }),
  };
};
export const moveFiles = (deps) => filesOf(deps, "project_id");
export const arrivalFiles = (deps) => filesOf(deps, "to_project_id");
export const moveLink = (d) =>
  movesPath +
  "?" +
  new URLSearchParams({ id: d.doc_id, project: d.project_id });
export const routes = [
  ["get", "/shut/moves", shutView, listMoves],
  ["get", "/shut/moves/start", shutMove, moveStart],
  ["get", "/shut/moves/:id", shutView, oneMove],
  ["post", "/shut/moves", shutMove, createMove, 201],
  ["post", "/shut/moves/:id/dispatch", shutMove, dispatchMove],
  ["post", "/shut/moves/:id/receive", shutMove, receiveMove],
];
