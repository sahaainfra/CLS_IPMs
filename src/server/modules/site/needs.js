// What the picked elements of a work item need: every material of the approved
// quantities, what is asked for and came already, what is left, and how much of
// the concrete is cleared by an inspection. This only reads. A request, an
// inspection and a measurement read the same lines and check them again.
import { deskFlag as flag, deskView, doneStates } from "../../../shared/site.js";
import { reqCreate } from "../../../shared/stores.js";
import {
  quantitiesPath,
  quantityCreate,
  quantityView,
  remainder,
  sumUp,
} from "../../../shared/siteDesk.js";
import { elementList } from "../../../shared/siteKeys.js";
import { check, valid } from "../eng/validators.js";
import { elementRows } from "../engg/elements.js";
import { factorOf } from "../mdm/units.js";
import { offset } from "../updates/store.js";
import { getSelection, registerElementSource } from "./selections.js";
import { optionOf } from "./options.js";
import { may, siteProjects } from "./service.js";
import { openItem } from "./workItems.js";
// ---------- what later modules add ----------
// The requests and issues of Stores (ERP-093). It answers a Map by the key of an
// allocation: { open, supplied } in thousandths of the unit of the line. `open`
// is the part of the requests in force that has not come, each reservation once;
// `supplied` is what was issued less what came back and is not needed again.
let cover = null;
// The inspections of Quality (ERP-103 to 105). It answers a Map by the key of a
// concrete allocation: { cleared, word, reason, responsible, link }. Only a
// decided inspection of this element, stage and revision may say cleared.
let clearance = null;
const register = (now, set) => (fn) => {
  check(typeof fn === "function" && !now(), 409, "There is one source already");
  set(fn);
  return () => set(null);
};
export const registerCoverSource = register(
  () => cover,
  (fn) => (cover = fn),
);
export const registerClearanceSource = register(
  () => clearance,
  (fn) => (clearance = fn),
);
const noInspection = {
  cleared: false,
  word: "Not cleared",
  reason: "No inspection clears this element yet",
  responsible: null,
  link: null,
};
const wholeMilli = (n) => {
  check(Number.isSafeInteger(n) && n >= 0, 500, "Check the quantities");
  return n;
};
// ---------- the elements of a piece of work ----------
const inWork = (item, wbs) =>
  !item.wbs_code ||
  !wbs ||
  wbs === item.wbs_code ||
  wbs.startsWith(item.wbs_code + ".");
// The elements that the drawings in use show, of the WBS code of the work.
export function elementsOf(g, item, list) {
  return list
    .filter((d) => !d.restricted && d.revisionId)
    .flatMap((d) =>
      elementRows(g, { drawingId: d.drawingId })
        .filter((e) => e.usable && inWork(item, e.wbsCode))
        .map((e) => ({
          id: e.id,
          code: e.code,
          name: e.name,
          wbsCode: e.wbsCode ?? item.wbs_code,
          location: e.location ?? item.location,
          drawingId: d.drawingId,
          drawingNo: d.drawingNo,
          revisionId: d.revisionId,
          revision: d.revision,
          mapped: true,
        })),
    );
}
// It answers a function that takes the list away again.
export const dropElements = registerElementSource((g, { item, drawings }) => {
  const list = elementsOf(g, item, drawings);
  return list.length ? list : null;
});
// ---------- the materials of the elements ----------
// An allocation keeps its name when the drawing or the sheet is replaced, so that
// what was asked for before still counts: the element, its WBS code, the material,
// the grade and the unit.
const allocation = (e, l) =>
  [
    e.code,
    e.wbsCode ?? "",
    l.kind,
    l.item_id ?? l.material.toLowerCase(),
    (l.grade ?? "").toLowerCase(),
    l.unit,
  ].join("|");
export function linesOf(g, item, elements) {
  const of = new Map(elements.map((e) => [e.id, e])),
    rows = g.s.all(
      `SELECT l.*,x.reference,x.basis,x.approved_at,x.revision_id,u.name approver,i.code item_code,i.in_use FROM site_quantity_lines l
       JOIN site_quantity_sheets x ON x.id=l.sheet_id AND x.state='APPROVED' AND x.deleted_at IS NULL LEFT JOIN mdm_items i ON i.id=l.item_id LEFT JOIN iam_users u ON u.id=x.approved_by
       WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND l.element_id IN (SELECT value FROM json_each(?)) ORDER BY l.position,l.id`,
      g.s.c,
      g.projectId,
      JSON.stringify([...of.keys()]),
    ),
    factors = new Map(),
    known = (itemId, unit) => {
      const k = itemId + "|" + unit;
      if (!factors.has(k)) factors.set(k, factorOf(g.s, itemId, unit));
      return factors.get(k);
    },
    made = new Map();
  for (const l of rows) {
    const e = of.get(l.element_id);
    if (l.revision_id !== e.revisionId) continue;
    const key = allocation(e, l),
      twin = made.get(key);
    // The same element on two drawings is one need. Two figures for it are none.
    if (twin) {
      twin.also.push(`${l.reference} · ${e.drawingNo} Rev ${e.revision}`);
      if (twin.milli !== l.quantity_milli && !twin.gaps.includes(differs))
        twin.gaps.push(differs);
      continue;
    }
    const gaps = [];
    if (!e.wbsCode) gaps.push("The element has no WBS code");
    if (l.kind === "STORE" && !l.item_id)
      gaps.push("The material has no item code");
    else if (l.item_id && !l.in_use) gaps.push("The item is not in use");
    else if (l.item_id && !known(l.item_id, l.unit))
      gaps.push("The item master has no factor for this unit");
    made.set(key, {
      key,
      lineId: l.id,
      elementId: e.id,
      elementCode: e.code,
      wbsCode: e.wbsCode,
      location: e.location,
      kind: l.kind,
      itemId: l.item_id,
      itemCode: l.item_code,
      material: l.material,
      grade: l.grade,
      unit: l.unit,
      milli: l.quantity_milli,
      sheet: l.reference,
      sheetId: l.sheet_id,
      basis: l.basis,
      note: l.note,
      approver: l.approver,
      approvedAt: l.approved_at,
      drawingNo: e.drawingNo,
      revision: e.revision,
      revisionId: e.revisionId,
      also: [],
      gaps,
    });
  }
  const lines = [...made.values()],
    covered = cover?.(g, { item, lines }) ?? new Map(),
    cleared =
      clearance?.(g, {
        item,
        lines: lines.filter((l) => l.kind === "CONCRETE"),
      }) ?? new Map();
  for (const l of lines) {
    const c = covered.get(l.key);
    l.supplied = wholeMilli(c?.supplied ?? 0);
    l.open = wholeMilli(c?.open ?? 0);
    Object.assign(l, remainder(l.milli, l.supplied, l.open));
    if (l.kind === "CONCRETE")
      l.clearance = { ...noInspection, ...cleared.get(l.key) };
    if (l.clearance) l.clearance.cleared = l.clearance.cleared === true;
  }
  return lines;
}
const differs = "Two drawings give different quantities";
// ---------- the call of the page ----------
// Every element of the drawings with its lines, so that a tap needs no call. The
// totals are of the picks that are saved, or of `elements` in the query.
export function getNeeds(deps, { actor, query: q = {} }) {
  siteProjects(deps, actor, null, deskView, flag);
  const { item, ...g } = openItem(deps, actor, q.workItemId),
    selection = getSelection(deps, { actor, query: q }),
    elements = elementsOf(g, item, selection.drawings),
    lines = may(g, quantityView) ? linesOf(g, item, elements) : [],
    withLines = new Set(lines.map((l) => l.elementId)),
    twins = new Map();
  for (const e of elements) {
    const k = e.code + "|" + (e.wbsCode ?? "");
    twins.set(k, (twins.get(k) ?? []).concat(e.id));
  }
  // An element that is on two drawings is one element, whichever chip is tapped.
  const first = (id) => {
      const e = elements.find((x) => x.id === id);
      return e ? twins.get(e.code + "|" + (e.wbsCode ?? ""))[0] : id;
    },
    asked =
      q.elements === undefined
        ? selection.elements.map((e) => e.id)
        : elementList(String(q.elements).split(",").slice(0, 500)),
    picks = elementList(asked.map(first));
  return {
    selection,
    today: g.day,
    tomorrow: offset(g.day, 1),
    elements: [...twins.values()].map(([id, ...others]) => {
      const e = elements.find((x) => x.id === id);
      return {
        ...e,
        also: others.map((o) => {
          const x = elements.find((y) => y.id === o);
          return x.drawingNo + " Rev " + x.revision;
        }),
        // A person who may not read the quantities is not told that they are missing.
      ready: !may(g, quantityView) || withLines.has(id),
        asked: !withLines.has(id) && !!g.s.find("ui_work_items", gapTask(id)),
      };
    }),
    lines,
    picks,
    totals: sumUp(lines, picks),
    // What is not connected yet is said, never guessed.
    sources: { requests: !!cover, inspections: !!clearance },
    canAsk:
      !!cover &&
      may(g, reqCreate) &&
      !doneStates.includes(item.state) &&
      optionOf(g.s, g.projectId, "site.opt.desk_requisition"),
    canSeeQuantities: may(g, quantityView),
    canEditQuantities: may(g, quantityCreate),
  };
}
// ---------- a gap goes to the person who can close it ----------
export const gapTask = (elementId) => "site-quantity:" + elementId;
export function askQuantities(deps, { actor, body: b = {} }) {
  siteProjects(deps, actor, null, quantityView, flag);
  const { item, ...g } = openItem(deps, actor, b.workItemId, quantityView),
    { drawings } = getSelection(deps, { actor, query: b }),
    elements = elementsOf(g, item, drawings),
    e = valid(b.elementId) && elements.find((x) => x.id === b.elementId);
  check(e, 422, "Choose an element of this drawing");
  check(
    !linesOf(g, item, [e]).length,
    409,
    "The quantities of this element are there",
  );
  const to = g.s.role("QS", g.projectId, "") ?? null;
  check(to, 422, "This project has no Quantity Surveyor");
  g.s.assign(
    gapTask(e.id),
    to.id,
    g.projectId,
    "site",
    `Quantities of ${e.code}: ${e.drawingNo} Rev ${e.revision}`,
    `${item.reference} · ${item.title}`,
    offset(g.day, 1),
    quantitiesPath + "?q=" + e.revisionId + "&project=" + g.projectId,
    quantityCreate,
  );
  return { elementId: e.id, askedOf: to.name };
}
export const routes = [
  ["get", "/site/needs", deskView, getNeeds],
  ["post", "/site/needs/ask", quantityView, askQuantities],
];
