// Material for a piece of work. The desk fills the lines from the picked elements and
// from the norms of the activity, a person looks at them and confirms, and Stores
// makes the requisition with its own gate and approval. Here is no second record of
// it: the item keeps only its history, and every step is read from Stores.
import { createHash } from "node:crypto";
import {
  deskView,
  requisitionFlag as flag,
} from "../../../shared/site.js";
import {
  quantitiesPath,
  quantityCreate,
  quantityView,
} from "../../../shared/siteDesk.js";
import {
  openStands,
  requestsPath,
  requestStands,
} from "../../../shared/siteRequisitions.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import {
  issuesPath,
  reqCreate,
  reqStates,
  reqType,
  requisitionsPath,
  storesHome,
} from "../../../shared/stores.js";
import { on } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { permitGate } from "../hse/permitGate.js";
import { photosOf as slipPhotos } from "../inv/issueRead.js";
import { unitOf, valueOf } from "../inv/posting.js";
import "../inv/events.js";
import "../inv/posting-events.js";
import {
  askWork,
  budgetPerson,
  createRequisition,
  freeStock,
  inPlan,
} from "../inv/requisitions.js";
import { storesOf } from "../inv/stores.js";
import { convert } from "../mdm/units.js";
import { budgetInForce } from "../proc/service.js";
import { atomic, offset, store } from "../updates/store.js";
import {
  canStillAsk,
  concreteDesk,
  materialUse,
  normQuantity,
  normsOf,
} from "./coverage.js";
import { deskScopesOf, run, visibleItems } from "./desk.js";
import { getNeeds } from "./needs.js";
import { optionOf } from "./options.js";
import { may, sameVersion, siteProjects, wbsOf } from "./service.js";
import { items, openItem, record } from "./workItems.js";
const json = JSON.stringify;
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
// ---------- who may ask ----------
const isOn = (g) =>
  sitePageBuilt(requestsPath) &&
  isEnabled(g.deps.db, flag, g.deps.config.mode, g.actor.companyId) &&
  optionOf(g.s, g.projectId, "site.opt.desk_requisition");
export const mayAsk = (g, item) =>
  isOn(g) && may(g, reqCreate) && canStillAsk(item);
function askScope(deps, actor, id) {
  siteProjects(deps, actor, null, reqCreate, flag);
  const { item, ...g } = openItem(deps, actor, id);
  check(may(g, reqCreate), 403, "Site work access denied");
  check(isOn(g), 409, "This project asks for material in Stores");
  check(canStillAsk(item), 409, "This work is finished");
  return { item, g };
}
// ---------- the lines that the desk fills ----------
// The needs of the picked elements, each with what of it can be asked for now. Two
// grades under one item code are not added up: Stores could not tell them apart.
function elementNeeds(deps, actor, g, item, q) {
  const needs = getNeeds(deps, {
      actor,
      query: { workItemId: item.id, day: q.day, shift: q.shift },
    }),
    lines = needs.totals.flatMap((t) => t.lines),
    grades = new Map();
  for (const l of lines)
    if (l.kind === "STORE" && l.itemId && l.remaining) {
      const k = l.wbsCode + "|" + l.itemId;
      grades.set(k, (grades.get(k) ?? new Set()).add((l.grade ?? "").toLowerCase()));
    }
  const rows = lines.map((l) => {
    const unit = l.itemId && unitOf(g.s, l.itemId),
      reasons = [...l.gaps];
    if (l.kind === "STORE" && !l.gaps.length) {
      if (!unit) reasons.push("The item has no stock unit yet");
      if (grades.get(l.wbsCode + "|" + l.itemId)?.size > 1)
        reasons.push("One item code stands for two grades");
    }
    return { ...l, stockUnit: unit, reasons };
  });
  return {
    selection: needs.selection,
    store: rows.filter((l) => l.kind === "STORE"),
    concrete: rows.filter((l) => l.kind === "CONCRETE"),
  };
}
const free = (l) => !l.reasons.length && l.remaining > 0;
// What a person saw: the elements with their quantities. Where any of them moves, the
// request is looked at again before it goes.
const versionOf = (rows) =>
  createHash("sha256")
    .update(
      json(
        rows
          .map((l) => [l.key, l.revisionId, l.sheetId, l.remaining, free(l)])
          .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
      ),
    )
    .digest("hex")
    .slice(0, 24);
// The elements of one work and one item make one line of Stores. Each unit is added
// up first and rounded once; the parts are the steps of that sum.
function gather(g, rows) {
  return [...Map.groupBy(rows, (l) => l.wbsCode + "|" + l.itemId).values()].map(
    (all) => {
      const parts = [];
      for (const same of Map.groupBy(all, (l) => l.unit).values()) {
        let source = 0,
          before = 0;
        for (const l of same) {
          source += l.remaining;
          const now = convert(g.s, l.itemId, source, l.unit, l.stockUnit);
          parts.push({ line: l, milli: now - before });
          before = now;
        }
      }
      const [l] = all;
      return {
        wbsCode: l.wbsCode,
        itemId: l.itemId,
        item: l.material,
        itemCode: l.itemCode,
        unit: l.stockUnit,
        quantityMilli: sum(parts, "milli"),
        parts,
      };
    },
  );
}
// What this item asked for by hand or by norm and what of it is still to come.
function askedByHand(g, item) {
  return new Map(
    g.s
      .all(
        `SELECT l.wbs_code||'|'||l.item_id k,sum(l.quantity_milli-l.issued_milli) milli FROM inv_requisition_lines l JOIN inv_requisitions r ON r.id=l.requisition_id AND r.deleted_at IS NULL
         WHERE r.company_id=? AND r.source_work_item_id=? AND r.state IN ('DRAFT','SUBMITTED','RETURNED','BLOCKED','APPROVED') AND l.deleted_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM inv_requisition_elements e WHERE e.requisition_line_id=l.id) GROUP BY k`,
        g.s.c,
        item.id,
      )
      .map((r) => [r.k, r.milli]),
  );
}
const inPlace = (code, of) => code === of || code.startsWith(of + ".");
function normLines(g, item, taken) {
  const asked = askedByHand(g, item),
    left =
      item.planned_milli === null
        ? null
        : Math.max(0, item.planned_milli - (item.actual_milli ?? 0));
  return normsOf(g, item).map((n) => {
    const reason =
        n.gap ??
        (left === null
          ? "The work has no planned quantity"
          : item.unit !== n.workUnit
            ? "The work and the plan have different units"
            : // The elements say it closer than the norm. Both would ask twice.
              taken.some(
                  (l) => l.itemId === n.item.id && inPlace(l.wbsCode, n.wbsCode),
                )
              ? "The picked elements have this material"
              : null),
      need = reason ? null : normQuantity(n, left),
      openMilli = n.item ? (asked.get(n.wbsCode + "|" + n.item.id) ?? 0) : 0;
    return {
      wbsCode: n.wbsCode,
      itemId: n.item?.id ?? null,
      item: n.material,
      itemCode: n.item?.code ?? null,
      unit: n.unit,
      normMilli: n.milli,
      workMilli: n.workMilli,
      workUnit: n.workUnit,
      leftMilli: left,
      needMilli: need,
      openMilli,
      quantityMilli: need === null ? null : Math.max(0, need - openMilli),
      reason,
    };
  });
}
// The words of the budget and of the plan, and the free stock, for lines that are
// not made yet.
function weigh(g, lines, { storeId, needBy }) {
  return lines.map((l) => {
    if (!l.itemId || !l.quantityMilli) return { ...l, gate: null };
    const item = g.s.find("mdm_items", l.itemId),
      asked = askWork(
        g,
        { wbsCode: l.wbsCode, item, milli: l.quantityMilli, unit: l.unit },
        "ALLOC",
      );
    const now = asked.place.now;
    return {
      ...l,
      gate: {
        result: asked.result,
        // At the rate of the budget, where it counts in the same unit.
        amountPaise:
          now?.unit === l.unit ? valueOf(l.quantityMilli, now.rate_paise) : null,
        words: asked.words,
        blocked: asked.blocked,
        ask: asked.blocked ? (budgetPerson(g) ?? null) : null,
        ...inPlan(g, {
          item,
          wbsCode: l.wbsCode,
          resource: asked.place.resource,
          unit: l.unit,
          milli: l.quantityMilli,
          needBy,
        }),
        freeMilli: storeId
          ? freeStock(g.s, storeId, item.id, g.day).freeMilli
          : null,
      },
    };
  });
}
const partOf = ({ line: l, milli }) => ({
  key: l.key,
  elementId: l.elementId,
  elementCode: l.elementCode,
  wbsCode: l.wbsCode,
  drawingNo: l.drawingNo,
  revision: l.revision,
  sheet: l.sheet,
  unit: l.unit,
  grossMilli: l.milli,
  suppliedMilli: l.supplied,
  openMilli: l.open,
  milli: l.remaining,
  stockMilli: milli,
});
const left = (l) => ({
  key: l.key,
  elementId: l.elementId,
  elementCode: l.elementCode,
  item: l.material,
  grade: l.grade,
  unit: l.unit,
  milli: l.milli,
  openMilli: l.open,
  suppliedMilli: l.supplied,
  reasons: l.reasons.length
    ? l.reasons
    : ["Everything is asked for or came already"],
  canAsk: l.reasons.length > 0,
});
// The form. It reads and saves nothing: nothing is asked for before a person confirms.
export function getProposal(deps, { actor, params, query: q = {} }) {
  const { item, g } = askScope(deps, actor, params?.id),
    { selection, store: needs, concrete } = elementNeeds(deps, actor, g, item, q),
    stores = storesOf(g)
      .filter((x) => x.state === "ACTIVE" && x.kind !== "FUEL")
      .map((x) => ({ id: x.id, code: x.code, name: x.name })),
    asked = dayOf(q.needBy, "Check the need-by date"),
    due = item.due_on < g.day ? g.day : item.due_on,
    ready = gather(g, needs.filter(free)),
    norms = normLines(g, item, ready),
    // The store that has the most of the lines free comes first.
    wanted = [...ready, ...norms].filter((l) => l.itemId).map((l) => l.itemId),
    inStock = (x) =>
      wanted.filter((id) => freeStock(g.s, x.id, id, g.day).freeMilli > 0).length,
    best = stores.reduce(
      (a, x) => (!a || inStock(x) > a.n ? { id: x.id, n: inStock(x) } : a),
      null,
    ),
    where = {
      storeId: stores.find((x) => x.id === q.storeId)?.id ?? best?.id ?? null,
      needBy: asked && asked >= g.day ? asked : due,
    },
    byHand = askedByHand(g, item),
    has = selection.elements.length > 0;
  return {
    item: {
      id: item.id,
      reference: item.reference,
      title: item.title,
      wbsCode: item.wbs_code,
      location: item.location,
      version: item.version,
      projectId: g.projectId,
    },
    today: g.day,
    day: selection.day,
    shift: selection.shift,
    purpose: purposeOf(item),
    ...where,
    stores,
    version: has ? versionOf(needs) : null,
    // Why the elements cannot be sent on yet: another drawing, another plan.
    notReady: has ? [...selection.missing, ...selection.stale] : [],
    elements: selection.elements
      .map((e) => e.code ?? e.id)
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    lines: weigh(g, ready, where).map((l) => ({
      ...l,
      // Asked for by this work without naming an element: the person decides whether
      // that was for these ones.
      openMilli: byHand.get(l.wbsCode + "|" + l.itemId) ?? 0,
      parts: l.parts.map(partOf),
    })),
    left: needs.filter((l) => !free(l)).map(left),
    norms: weigh(g, norms, where),
    // The other materials that the budget has for this work, to add with a tap.
    materials: budgeted(g, item),
    concrete: {
      canAsk: !!concreteDesk() && (concreteDesk().may?.(g) ?? true),
      rows: concrete.map((l) => ({
        key: l.key,
        elementCode: l.elementCode,
        grade: l.grade,
        unit: l.unit,
        milli: l.milli,
        restMilli: l.remaining,
        cleared: l.clearance.cleared && !l.gaps.length,
        word: l.clearance.word,
        reason: l.gaps[0] ?? l.clearance.reason,
        responsible: l.clearance.responsible,
        link: l.clearance.link,
      })),
    },
  };
}
const budgeted = (g, item) =>
  budgetInForce(g)
    .lines.filter(
      (l) =>
        l.category === "MATERIAL" &&
        l.item_id &&
        l.wbs_code &&
        item.wbs_code &&
        inPlace(l.wbs_code, item.wbs_code),
    )
    .slice(0, 100)
    .map((l) => {
      const i = g.s.find("mdm_items", l.item_id);
      return {
        wbsCode: l.wbs_code,
        itemId: l.item_id,
        item: i.name,
        itemCode: i.code,
        unit: i.in_use ? unitOf(g.s, i.id) : null,
      };
    })
    .filter((l) => l.unit);
// What the budget, the plan and the store say of one line with its new quantity.
export function getLine(deps, { actor, params, query: q = {} }) {
  const { g } = askScope(deps, actor, params?.id),
    material = g.s.find("mdm_items", String(q.itemId ?? "")),
    milli = Number(q.quantityMilli),
    needBy = dayOf(q.needBy, "Check the need-by date", { needed: true });
  check(material?.project_id === g.projectId, 422, "Choose an item");
  check(Number.isSafeInteger(milli) && milli > 0, 422, "Enter a quantity");
  const wbsCode = wbsOf(g, q.wbsCode),
    unit = unitOf(g.s, material.id),
    storeId = storesOf(g).find((x) => x.id === q.storeId)?.id ?? null;
  check(wbsCode, 422, "Choose a WBS code of this project");
  return weigh(
    g,
    [{ wbsCode, itemId: material.id, unit, quantityMilli: milli }],
    { storeId, needBy },
  )[0];
}
const purposeOf = (item) => (item.reference + " " + item.title).slice(0, 200);
// ---------- asking ----------
const changed = "The quantities changed. Look at the request again.";
// The elements of the request, worked out again. A quantity never comes from the page.
function chosenElements(deps, actor, g, item, b) {
  const keys = listOf(b.elements ?? [], "Check the elements", 500).map(String),
    mixKeys = listOf(b.concrete ?? [], "Check the elements", 500).map(String);
  if (!keys.length && !mixKeys.length) return { rows: [], mix: [] };
  const now = elementNeeds(deps, actor, g, item, b),
    { selection } = now;
  check(!selection.missing.length, 409, selection.missing[0]);
  check(!selection.stale.length, 409, selection.stale[0]);
  // Concrete is asked for whole or not at all: one element that no inspection clears
  // refuses the entry.
  check(
    !keys.some((k) => now.concrete.some((l) => l.key === k)),
    422,
    "Ready concrete does not come from Stores",
  );
  const mix = [...new Set(mixKeys)].map((k) => {
    const l = now.concrete.find((x) => x.key === k);
    check(l, 409, changed);
    check(!l.gaps.length, 422, l.gaps[0]);
    check(
      l.clearance.cleared === true,
      422,
      l.elementCode + " is not cleared by an inspection",
    );
    check(l.remaining > 0, 409, changed);
    return l;
  });
  const version = versionOf(now.store);
  if (keys.length)
    sameVersion({ version }, b, () => ({
      version,
      lines: now.store
        .filter(free)
        .map((l) => ({ code: l.elementCode, item: l.material, milli: l.remaining, unit: l.unit })),
    }));
  const rows = [...new Set(keys)].map((k) => {
    const l = now.store.find((x) => x.key === k);
    check(l, 409, changed);
    check(!l.reasons.length, 422, l.reasons[0]);
    return l;
  });
  // What came or was asked for since then falls away.
  return { rows: rows.filter(free), mix };
}
export function askMaterial(deps, { actor, params, body: b = {} }, key) {
  const { item, g } = askScope(deps, actor, params?.id);
  return atomic(deps.db, () => {
    const { rows, mix } = chosenElements(deps, actor, g, item, b),
      made = gather(g, rows),
      byHand = listOf(b.lines ?? [], "Add a line", 50).map((l) => ({
        wbsCode: l?.wbsCode,
        itemId: l?.itemId,
        quantityMilli: l?.quantityMilli,
        parts: [],
      }));
    check(
      made.length + byHand.length || mix.length,
      422,
      rows.length || (b.elements ?? []).length
        ? "Nothing is left to ask for"
        : "Add a line",
    );
    for (const l of made)
      check(l.quantityMilli > 0, 422, "The quantity is too small for the unit of the store");
    const lines = [...made, ...byHand];
    let requisition = null,
      concrete = null;
    if (mix.length) {
      check(concreteDesk(), 409, "Concrete cannot be asked for from here yet");
      concrete = concreteDesk().ask(g, { item, lines: mix, needBy: b.needBy }, key);
    }
    if (lines.length) {
      const { id } = createRequisition(
        deps,
        actor,
        {
          projectId: g.projectId,
          storeId: b.storeId,
          needBy: b.needBy,
          purpose:
            textOf(b.purpose, "Say what the material is for", { most: 200 }) ??
            purposeOf(item),
          lines: lines.map(({ wbsCode, itemId, quantityMilli }) => ({
            wbsCode,
            itemId,
            quantityMilli,
          })),
        },
        key,
        { workItemId: item.id },
      );
      const saved = new Map(
        g.s
          .all(
            "SELECT id,wbs_code,item_id FROM inv_requisition_lines WHERE requisition_id=? AND deleted_at IS NULL",
            id,
          )
          .map((l) => [l.wbs_code + "|" + l.item_id, l.id]),
      );
      for (const l of made)
        l.parts.forEach(({ line, milli }, position) =>
          g.s.save("inv_requisition_elements", {
            project_id: g.projectId,
            requisition_line_id: saved.get(l.wbsCode + "|" + l.itemId),
            position,
            source_key: line.key,
            element_id: line.elementId,
            element_code: line.elementCode,
            wbs_code: line.wbsCode,
            quantity_line_id: line.lineId,
            revision_id: line.revisionId,
            grade: line.grade,
            unit: line.unit,
            source_milli: line.remaining,
            quantity_milli: milli,
          }),
        );
      [requisition] = readRequests([g], [g.s.find("inv_requisitions", id)]);
    }
    return { requisition, concrete };
  });
}
// A line that cannot be asked for goes to the person who can put it right, once.
export function askCorrection(deps, { actor, body: b = {} }) {
  const { item, g } = askScope(deps, actor, b.workItemId);
  check(may(g, quantityView), 403, "Site work access denied");
  const needs = elementNeeds(deps, actor, g, item, b),
    l = [...needs.store, ...needs.concrete].find((x) => x.key === b.key);
  check(l, 409, changed);
  check(l.reasons.length, 409, "Nothing is missing on this line");
  const to = g.s.role("QS", g.projectId, "") ?? null;
  check(to, 422, "This project has no Quantity Surveyor");
  g.s.assign(
    "site-gap:" + createHash("sha256").update(g.projectId + l.key).digest("hex").slice(0, 24),
    to.id,
    g.projectId,
    "site",
    `${l.sheet} · ${l.elementCode}: ${l.material}`,
    `${l.reasons.join(". ")}. ${item.reference}`,
    offset(g.day, 1),
    quantitiesPath + "?id=" + l.sheetId + "&project=" + g.projectId,
    quantityCreate,
  );
  return { key: l.key, askedOf: to.name };
}
// ---------- reading what was asked for ----------
const amounts = `SELECT requisition_id,sum(quantity_milli) asked,sum(allocated_milli) allocated,sum(issued_milli) issued FROM inv_requisition_lines WHERE deleted_at IS NULL GROUP BY requisition_id`,
  standSql = `CASE WHEN r.state='BLOCKED' THEN 'BLOCKED' WHEN r.state IN ('DRAFT','SUBMITTED','RETURNED') THEN 'WAITING' WHEN r.state IN ('REJECTED','WITHDRAWN','CANCELLED') THEN 'STOPPED'
   WHEN EXISTS (SELECT 1 FROM inv_issue_slips d WHERE d.requisition_id=r.id AND d.state='POSTED' AND d.acknowledged_at IS NULL AND d.deleted_at IS NULL) THEN 'TO_RECEIVE'
   WHEN r.state IN ('ISSUED','CLOSED') THEN 'RECEIVED' WHEN q.allocated>q.issued THEN 'TO_ISSUE' ELSE 'TO_ALLOCATE' END`,
  byState = Object.keys(requestStands)
    .map((k, n) => `WHEN '${k}' THEN ${n}`)
    .join(" ");
const personNames = (s, ids) =>
  new Map(
    s
      .all(
        "SELECT id,name FROM iam_users WHERE company_id=? AND id IN (SELECT value FROM json_each(?))",
        s.c,
        json([...new Set(ids.filter(Boolean))]),
      )
      .map((u) => [u.id, u.name]),
  );
// Each requisition with its lines, its five steps and its slips. The amount and the
// links are for those who may open Stores.
export function readRequests(scopes, reqs, { photos = false } = {}) {
  if (!reqs.length) return [];
  const { s, deps, actor } = scopes[0],
    of = new Map(scopes.map((g) => [g.projectId, g])),
    ids = json(reqs.map((r) => r.id)),
    group = (sql, key = "requisition_id") =>
      Map.groupBy(s.all(sql, s.c, ids), (r) => r[key]),
    within = "IN (SELECT value FROM json_each(?))",
    stand = new Map(
      s
        .all(
          `SELECT r.id,${standSql} stand,q.* FROM inv_requisitions r JOIN (${amounts}) q ON q.requisition_id=r.id WHERE r.company_id=? AND r.id ${within}`,
          s.c,
          ids,
        )
        .map((r) => [r.id, r]),
    ),
    lines = group(
      `SELECT l.*,i.name item,i.code item_code FROM inv_requisition_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.requisition_id ${within} AND l.deleted_at IS NULL ORDER BY l.position,l.rowid`,
    ),
    parts = group(
      `SELECT e.*,l.requisition_id FROM inv_requisition_elements e JOIN inv_requisition_lines l ON l.id=e.requisition_line_id WHERE e.company_id=? AND l.requisition_id ${within} AND e.deleted_at IS NULL ORDER BY e.position`,
      "requisition_line_id",
    ),
    kept = group(
      `SELECT v.created_at at,v.created_by,l.requisition_id FROM inv_reservations v JOIN inv_requisition_lines l ON l.id=v.requisition_line_id WHERE v.company_id=? AND l.requisition_id ${within} AND v.deleted_at IS NULL ORDER BY v.created_at`,
    ),
    slips = group(
      `SELECT d.* FROM inv_issue_slips d WHERE d.company_id=? AND d.requisition_id ${within} AND d.deleted_at IS NULL ORDER BY d.reference`,
    ),
    out = group(
      `SELECT i.*,m.name item,d.requisition_id FROM inv_issues i JOIN inv_issue_slips d ON d.id=i.slip_id JOIN mdm_items m ON m.id=i.item_id WHERE i.company_id=? AND d.requisition_id ${within} AND i.deleted_at IS NULL ORDER BY i.position`,
      "slip_id",
    ),
    said = group(
      `SELECT n.doc_id,n.status,h.action,h.actor_name,h.created_at at FROM wf_instances n LEFT JOIN wf_history h ON h.instance_id=n.id WHERE n.company_id=? AND n.doc_id ${within} AND n.doc_type='${reqType}' AND n.deleted_at IS NULL ORDER BY h.ordinal`,
      "doc_id",
    ),
    works = new Map(
      s
        .all(
          `SELECT id,reference,title,state FROM ${items} WHERE company_id=? AND id ${within}`,
          s.c,
          json(reqs.map((r) => r.source_work_item_id)),
        )
        .map((w) => [w.id, w]),
    ),
    places = new Map(
      s
        .all(
          `SELECT id,name FROM inv_stores WHERE company_id=? AND id ${within}`,
          s.c,
          json(reqs.map((r) => r.store_id)),
        )
        .map((p) => [p.id, p.name]),
    ),
    who = personNames(s, [
      ...reqs.map((r) => r.raised_by),
      ...[...kept.values()].flat().map((k) => k.created_by),
      ...[...slips.values()].flat().map((d) => d.created_by),
    ]);
  return reqs.map((r) => {
    const g = of.get(r.project_id),
      sees = may(g, storesHome),
      { stand: now, asked, allocated, issued } = stand.get(r.id),
      flow = said.get(r.id) ?? [],
      decided = flow.findLast((h) =>
        ["approve", "acknowledge", "reject", "return"].includes(h.action),
      ),
      first = kept.get(r.id)?.[0],
      handed = (slips.get(r.id) ?? []).filter((d) => d.state === "POSTED"),
      taken = handed.filter((d) => d.acknowledged_at),
      waiting =
        r.state === "SUBMITTED"
          ? workflow(deps).waitingNames(actor, reqType, r.id)
          : [],
      step = (key, done, by = null, at = null, more = {}) => ({
        key,
        done,
        by,
        at,
        part: false,
        word: null,
        ...more,
      }),
      agreed = ["APPROVED", "ISSUED", "CLOSED"].includes(r.state),
      last = (list, key) => list.map((x) => x[key]).sort().at(-1) ?? null,
      gone = lines.get(r.id).filter((l) => l.gate_result === "Blocked");
    return {
      id: r.id,
      reference: r.reference,
      projectId: r.project_id,
      item: works.get(r.source_work_item_id) ?? null,
      stand: now,
      open: openStands.includes(now),
      word:
        ["WAITING", "STOPPED"].includes(now)
          ? reqStates[r.state]
          : requestStands[now],
      waitingWith: waiting,
      store: places.get(r.store_id),
      needBy: r.need_by,
      purpose: r.purpose,
      raisedBy: who.get(r.raised_by) ?? null,
      amountPaise: sees ? r.amount_paise : null,
      link: sees
        ? requisitionsPath + "?id=" + r.id + "&project=" + r.project_id
        : null,
      // Only while the budget stops it: who can start the revision.
      ask: now === "BLOCKED" ? (budgetPerson(g) ?? null) : null,
      steps: [
        step("RAISED", true, who.get(r.raised_by), r.created_at),
        agreed
          ? flow.length
            ? step("APPROVED", true, decided?.actor_name, decided?.at)
            : step("APPROVED", true, null, r.created_at, {
                word: "Approval not needed",
              })
          : step("APPROVED", false),
        step(
          "ALLOCATED",
          allocated > 0,
          allocated ? who.get(first?.created_by) : null,
          allocated ? first?.at : null,
          { part: allocated > 0 && allocated < asked },
        ),
        step(
          "ISSUED",
          handed.length > 0,
          handed.length ? who.get(handed.at(-1).created_by) : null,
          last(handed, "posted_at"),
          { part: issued > 0 && issued < asked },
        ),
        step(
          "RECEIVED",
          taken.length > 0,
          taken.at(-1)?.acknowledged_name ?? null,
          last(taken, "acknowledged_at"),
          {
            part:
              taken.length > 0 && (taken.length < handed.length || issued < asked),
          },
        ),
      ],
      lines: lines.get(r.id).map((l) => ({
        id: l.id,
        item: l.item,
        itemCode: l.item_code,
        wbsCode: l.wbs_code,
        unit: l.unit,
        quantityMilli: l.quantity_milli,
        allocatedMilli: l.allocated_milli,
        issuedMilli: l.issued_milli,
        gateResult: l.gate_result,
        gateWords: l.gate_words,
        blocked: gone.includes(l),
        parts: (parts.get(l.id) ?? []).map((e) => ({
          elementCode: e.element_code,
          wbsCode: e.wbs_code,
          grade: e.grade,
          unit: e.unit,
          milli: e.source_milli,
        })),
      })),
      slips: handed.map((d) => ({
        id: d.id,
        reference: d.reference,
        issuedAt: d.posted_at,
        issuedBy: who.get(d.created_by) ?? null,
        receivedAt: d.acknowledged_at,
        receivedBy: d.acknowledged_name,
        canReceive: !d.acknowledged_at && d.issued_to === actor.userId && sees,
        link: sees ? issuesPath + "?id=" + d.id + "&project=" + d.project_id : null,
        photos:
          photos && sees
            ? slipPhotos(g, d.id)
                .filter((p) => p.purpose === "RECEIVER" && p.previewUrl)
                .map((p) => ({
                  id: p.id,
                  by: p.by,
                  takenAt: p.takenAt ?? null,
                  large: p.previewUrl,
                }))
            : [],
        lines: (out.get(d.id) ?? []).map((l) => ({
          item: l.item,
          unit: l.unit,
          quantityMilli: l.quantity_milli,
          returnedMilli: l.returned_milli,
        })),
      })),
    };
  });
}

// The requisitions of one item, with its photos of the receipt.
export function requestsOf(g, item) {
  if (!isOn(g)) return [];
  return readRequests(
    [g],
    g.s.all(
      "SELECT * FROM inv_requisitions WHERE company_id=? AND source_work_item_id=? AND deleted_at IS NULL ORDER BY reference DESC",
      g.s.c,
      item.id,
    ),
    { photos: true },
  );
}
export const requestFacts = (g, item) => ({
  requests: requestsOf(g, item),
  material: isOn(g) ? materialUse(g, item) : [],
  canAsk: mayAsk(g, item),
});
const pageSize = 50;
// The requisitions of the work that a person sees: the same rule as the queue.
const fromDesk = `FROM inv_requisitions r JOIN (${amounts}) q ON q.requisition_id=r.id JOIN ${items} i ON i.id=r.source_work_item_id WHERE r.company_id=:c AND r.deleted_at IS NULL AND `;
export function openRequests(scopes) {
  const on = scopes.filter(isOn);
  if (!on.length) return 0;
  const { s, actor } = on[0],
    { where, args } = visibleItems(on);
  return run(
    s,
    "get",
    `SELECT count(*) n ${fromDesk}${where} AND ${standSql} IN (${openStands.map((x) => `'${x}'`)})`,
    { ...args, c: s.c, me: actor.userId },
  ).n;
}
export function listRequests(deps, { actor, query: q = {} }) {
  const all = siteProjects(deps, actor, q.projectId, deskView, flag),
    scopes = deskScopesOf(deps, actor, q.projectId).filter(
      (g) => all.some((p) => p.code === g.projectId) && isOn(g),
    ),
    state = q.state || "open",
    skip = Number(q.offset ?? 0);
  check(
    ["open", "all"].includes(state) || Object.hasOwn(requestStands, state),
    422,
    "Check the filter",
  );
  check(Number.isSafeInteger(skip) && skip >= 0, 422, "Check the page");
  if (!scopes.length)
    return { rows: [], counts: {}, total: 0, offset: 0, limit: pageSize };
  const { s } = scopes[0],
    { where, args } = visibleItems(scopes),
    base = { ...args, c: s.c, me: actor.userId, state, size: pageSize, skip },
    counts = Object.fromEntries(
      run(
        s,
        "all",
        `SELECT ${standSql} k,count(*) n ${fromDesk}${where} GROUP BY k`,
        base,
      ).map((x) => [x.k, x.n]),
    ),
    wanted =
      state === "all"
        ? Object.keys(requestStands)
        : state === "open"
          ? openStands
          : [state],
    rows = run(
      s,
      "all",
      `SELECT r.* ${fromDesk}${where} AND ${standSql} IN (${wanted.map((x) => `'${x}'`)})
       ORDER BY CASE ${standSql} ${byState} END,r.need_by,r.reference LIMIT :size OFFSET :skip`,
      base,
    );
  return {
    rows: readRequests(scopes, rows),
    counts,
    total: wanted.reduce((n, k) => n + (counts[k] ?? 0), 0),
    offset: skip,
    limit: pageSize,
  };
}
// ---------- what the steps of Stores do to the item ----------
const actionOf = {
  RAISED: "material_raised",
  APPROVED: "material_approved",
  REJECTED: "material_refused",
  WITHDRAWN: "material_cancelled",
  CANCELLED: "material_cancelled",
  CLOSED: "material_cancelled",
  RETURNED: "material_returned",
  ALLOCATED: "material_allocated",
};
const place = (deps, actor, projectId, itemId) => {
  const s = store(deps, actor),
    item = s.find(items, itemId);
  return item && { g: { deps, actor, s, projectId }, item };
};
const stopped = ["ASSIGNED", "ACCEPTED", "WORKING", "RETURNED"];
const blockerOf = (req) => ({
  kind: "MATERIAL",
  id: req.id,
  number: req.reference,
});
// The budget stops a requisition: the work waits for it, until a revision is
// approved or the requisition is given up.
function blockItem(g, item, req) {
  if (!stopped.includes(item.state)) return;
  const words = g.s
    .all(
      "SELECT gate_words w FROM inv_requisition_lines WHERE requisition_id=? AND gate_result='Blocked' AND deleted_at IS NULL ORDER BY position",
      req.id,
    )
    .map((l) => l.w)
    .join(". ");
  g.s.save(
    items,
    {
      state: "BLOCKED",
      blocked_by_json: json({ ...blockerOf(req), note: words }),
    },
    item,
  );
  record(g, g.s.find(items, item.id), {
    action: "block",
    from: item.state,
    note: req.reference + " · " + words,
  });
}
function freeItem(g, item, req) {
  const by = JSON.parse(item.blocked_by_json ?? "null");
  if (item.state !== "BLOCKED" || by?.id !== req.id) return;
  const next = g.s.one(
    "SELECT * FROM inv_requisitions WHERE company_id=? AND source_work_item_id=? AND state='BLOCKED' AND id<>? AND deleted_at IS NULL ORDER BY reference LIMIT 1",
    g.s.c,
    item.id,
    req.id,
  );
  // Another one stands still for the same reason.
  if (next) {
    g.s.save(items, { blocked_by_json: json(blockerOf(next)) }, item);
    return;
  }
  const before =
      g.s.one(
        "SELECT from_state FROM site_work_item_events WHERE item_id=? AND action='block' ORDER BY sequence DESC LIMIT 1",
        item.id,
      )?.from_state ?? "ACCEPTED",
    // High-risk work goes on only with an active permit; then a person starts it.
    state =
      before === "WORKING" &&
      !permitGate(
        { ...g, day: g.day },
        {
          workItemId: item.id,
          activityId: item.activity_id,
          wbsCode: item.wbs_code,
          location: item.location,
        },
      ).pass
        ? "ACCEPTED"
        : before;
  g.s.save(items, { state, blocked_by_json: null }, item);
  record(g, g.s.find(items, item.id), {
    action: "unblock",
    from: "BLOCKED",
    note: req.reference,
  });
}
on("inv.requisition.moved", (p, actor, deps) => {
  const at = place(deps, actor, p.projectId, p.workItemId);
  if (!at) return;
  const { g } = at,
    now = () => g.s.find(items, p.workItemId),
    req = g.s.find("inv_requisitions", p.docId);
  if (Object.hasOwn(actionOf, p.step))
    record(g, now(), { action: actionOf[p.step], note: p.docNo });
  if (p.step === "BLOCKED") blockItem(g, now(), req);
  else if (!["RAISED", "ALLOCATED"].includes(p.step)) freeItem(g, now(), req);
});
const slipStep = (action) => (p, actor, deps) => {
  const s = store(deps, actor),
    // Another module may post an issue that has no slip of Stores.
    slip = p.docId && s.find("inv_issue_slips", p.docId),
    req = slip?.requisition_id && s.find("inv_requisitions", slip.requisition_id),
    at =
      req?.source_work_item_id &&
      place(deps, actor, p.projectId, req.source_work_item_id);
  if (at)
    record(at.g, at.item, {
      action,
      note: req.reference + " · " + slip.reference,
    });
};
on("inv.issue.posted", slipStep("material_issued"));
on("inv.issue.acknowledged", slipStep("material_received"));
export const routes = [
  ["get", "/site/desk/:id/requisition", reqCreate, getProposal],
  ["get", "/site/desk/:id/requisition/line", reqCreate, getLine],
  ["post", "/site/desk/:id/requisition", reqCreate, askMaterial, 201],
  ["get", "/site/requisitions", deskView, listRequests],
  ["post", "/site/requisitions/ask", quantityView, askCorrection],
];
