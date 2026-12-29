// The approved quantities of the elements of a drawing. A sheet belongs to one
// revision and says for each element which material it needs, how much, and on
// what paper that stands. Nobody reads a size off a drawing here: the Quantity
// Surveyor or the Site Engineer copies approved figures, and the Project Manager
// approves the sheet. The planning reads only approved sheets of revisions in use.
import { randomUUID } from "node:crypto";
import { deskFlag as flag } from "../../../shared/site.js";
import {
  quantitiesPath,
  quantityCreate,
  quantityType,
  quantityView,
  supplyKinds,
} from "../../../shared/siteDesk.js";
import { emit } from "../../platform/events/index.js";
import { check, valid } from "../eng/validators.js";
import { elementRows } from "../engg/elements.js";
import { protocolOf } from "../engg/papers.js";
import {
  drawings,
  inUse,
  inUseSql,
  listOf,
  maySee,
  revisions,
  textOf,
} from "../engg/service.js";
import { factorOf } from "../mdm/units.js";
import { unitOf } from "../inv/posting.js";
import { atomic, instant } from "../updates/store.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  hasRole,
  may,
  nameOf,
  nextNumber,
  sameVersion,
  siteProjects,
  siteRecord,
  siteScope,
  wholeOf,
} from "./service.js";
import { gapTask } from "./needs.js";
export const sheets = "site_quantity_sheets",
  linesTable = "site_quantity_lines";
const pageSize = 50;
const linesOf = (g, sheetId) =>
  g.s.all(
    `SELECT l.*,e.code element_code,e.name element_name,e.wbs_code,i.code item_code FROM site_quantity_lines l JOIN engg_elements e ON e.id=l.element_id LEFT JOIN mdm_items i ON i.id=l.item_id
     WHERE l.company_id=? AND l.sheet_id=? AND l.deleted_at IS NULL ORDER BY l.position`,
    g.s.c,
    sheetId,
  );
// The elements that can still be picked on a revision.
const elementsOf = (g, revision) =>
  elementRows(g, { drawingId: revision.drawing_id }).filter(
    (e) => e.source.revisionId === revision.id && e.usable,
  );
function revisionOf(g, id) {
  const row = valid(id) ? g.s.find(revisions, id) : null;
  check(
    row?.project_id === g.projectId && maySee(g, row),
    422,
    "Choose a drawing in use",
  );
  check(inUse(row), 409, "A newer revision is in use");
  return row;
}
// ---------- reading ----------
export function sheetPaper(g, row) {
  const drawing = g.s.find(drawings, row.drawing_id),
    revision = g.s.find(revisions, row.revision_id),
    usable = !!revision && inUse(revision),
    own = row.created_by === g.actor.userId,
    edit = may(g, quantityCreate);
  return {
    ...row,
    drawingNo: drawing?.drawing_no ?? "",
    drawingTitle: drawing?.title ?? "",
    revision: revision?.revision ?? "",
    usable,
    maker: nameOf(g.s, row.created_by),
    approver: nameOf(g.s, row.approved_by),
    lines: linesOf(g, row.id).map((l) => ({
      id: l.id,
      elementId: l.element_id,
      elementCode: l.element_code,
      elementName: l.element_name,
      wbsCode: l.wbs_code,
      kind: l.kind,
      itemId: l.item_id,
      itemCode: l.item_code,
      material: l.material,
      grade: l.grade,
      unit: l.unit,
      milli: l.quantity_milli,
      note: l.note,
    })),
    protocol: protocolOf(g, quantityType, row.id),
    canEdit: edit && row.state === "DRAFT" && usable,
    canSend: edit && own && row.state === "DRAFT" && usable,
    canRenew: edit && row.state === "APPROVED" && usable,
  };
}
export function listQuantities(deps, { actor, query: q = {} }) {
  const projects = siteProjects(deps, actor, q.projectId, quantityView, flag),
    offset = Number(q.offset ?? 0);
  check(Number.isSafeInteger(offset) && offset >= 0, 422, "Check the page");
  const g = siteScope(deps, actor, projects[0].code, quantityView, flag),
    { s } = g,
    codes = JSON.stringify(projects.map((p) => p.code)),
    rows = s.all(
      `SELECT x.id,x.project_id,x.reference,x.state,x.basis,x.updated_at,x.approved_at,x.sent_back,d.drawing_no,d.title,r.revision,(${inUseSql}) usable,
        (SELECT count(*) FROM site_quantity_lines l WHERE l.sheet_id=x.id AND l.deleted_at IS NULL) line_count,
        (SELECT count(DISTINCT l.element_id) FROM site_quantity_lines l WHERE l.sheet_id=x.id AND l.deleted_at IS NULL) element_count,
        count(*) OVER () total
       FROM site_quantity_sheets x JOIN engg_drawings d ON d.id=x.drawing_id JOIN engg_drawing_revisions r ON r.id=x.revision_id
       WHERE x.company_id=? AND x.deleted_at IS NULL AND x.project_id IN (SELECT value FROM json_each(?))
       ORDER BY x.updated_at DESC,x.id LIMIT ? OFFSET ?`,
      s.c,
      codes,
      pageSize,
      offset,
    ),
    // The drawings in use that show elements and have no sheet yet.
    open = projects.flatMap((p) => {
      const at = { ...g, projectId: p.code };
      return s
        .all(
          `SELECT r.*,d.drawing_no,d.title,count(e.id) elements FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id JOIN engg_elements e ON e.revision_id=r.id AND e.deleted_at IS NULL AND e.superseded_at IS NULL
           WHERE r.company_id=? AND r.project_id=? AND ${inUseSql} AND d.deleted_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM site_quantity_sheets x WHERE x.revision_id=r.id AND x.deleted_at IS NULL)
           GROUP BY r.id ORDER BY d.drawing_no`,
          s.c,
          p.code,
        )
        .filter((r) => maySee(at, r))
        .map((r) => ({
          projectId: p.code,
          revisionId: r.id,
          drawingNo: r.drawing_no,
          title: r.title,
          revision: r.revision,
          elements: r.elements,
          canMake: may(at, quantityCreate),
        }));
    });
  return {
    projects: projects.map((p) => ({ code: p.code, name: p.name })),
    rows: rows.map(({ total, usable, ...r }) => ({ ...r, usable: !!usable })),
    total: rows[0]?.total ?? 0,
    offset,
    limit: pageSize,
    open,
  };
}
export function getQuantities(deps, { actor, params }) {
  siteProjects(deps, actor, null, quantityView, flag);
  const { row, ...g } = siteRecord(
    deps,
    actor,
    sheets,
    params?.id,
    quantityView,
    flag,
  );
  return sheetPaper(g, row);
}
// What a new sheet of a revision starts with: its elements, and the lines of the
// sheet in force when there is one.
export function startQuantities(deps, { actor, query: q = {} }) {
  siteProjects(deps, actor, null, quantityCreate, flag);
  const found = siteRecord(
      deps,
      actor,
      revisions,
      q.revisionId,
      quantityCreate,
      flag,
    ),
    g = found,
    revision = revisionOf(g, found.row.id),
    drawing = g.s.find(drawings, revision.drawing_id),
    sheetOf = (states) =>
      g.s.one(
        `SELECT * FROM site_quantity_sheets WHERE company_id=? AND revision_id=? AND state IN (${states}) AND deleted_at IS NULL`,
        g.s.c,
        revision.id,
      ),
    now = sheetOf("'APPROVED'");
  return {
    projectId: g.projectId,
    revisionId: revision.id,
    drawingNo: drawing.drawing_no,
    title: drawing.title,
    revision: revision.revision,
    openSheet: sheetOf("'DRAFT','SUBMITTED'")?.id ?? null,
    elements: elementsOf(g, revision).map((e) => ({
      id: e.id,
      code: e.code,
      name: e.name,
      wbsCode: e.wbsCode,
    })),
    basis: now?.basis ?? "",
    lines: now ? sheetPaper(g, now).lines : [],
  };
}
// Items of the material master for the lines of a sheet.
export function findItems(deps, { actor, query: q = {} }) {
  const [project] = siteProjects(deps, actor, q.projectId, quantityCreate, flag),
    g = siteScope(deps, actor, project.code, quantityCreate, flag),
    text = textOf(q.q, "Check the search", { most: 100 }) ?? "",
    like = "%" + text.replace(/[\\%_]/g, "\\$&") + "%";
  return g.s
    .all(
      `SELECT i.id,i.code,i.name,coalesce(p.stock_unit,p.unit) unit FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id
       WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND i.deleted_at IS NULL AND (i.name LIKE ? ESCAPE '\\' OR i.code LIKE ? ESCAPE '\\') ORDER BY i.name LIMIT 20`,
      g.s.c,
      g.projectId,
      like,
      like,
    );
}
// ---------- writing ----------
function lineOf(g, known, x) {
  check(x && typeof x === "object", 422, "Check the lines");
  const element = known.get(String(x.elementId ?? ""));
  check(element, 422, "Choose an element of this drawing");
  check(Object.hasOwn(supplyKinds, x.kind), 422, "Choose how it comes");
  const item = x.itemId ? g.s.find("mdm_items", String(x.itemId)) : null;
  check(
    !x.itemId || (item?.project_id === g.projectId && item.in_use),
    422,
    "Choose an item",
  );
  const unit =
    textOf(x.unit, "Choose the unit", { most: 20 }) ??
    (item ? unitOf(g.s, item.id) : null);
  check(unit, 422, "Choose the unit");
  // A unit that the item master does not know cannot be counted by Stores.
  check(
    !item || factorOf(g.s, item.id, unit),
    422,
    `The item master has no ${unit} for ${item?.name}`,
  );
  const milli = wholeOf(x.milli, "Enter a quantity", { needed: true });
  check(milli > 0, 422, "Enter a quantity");
  return {
    element_id: element.id,
    kind: x.kind,
    item_id: item?.id ?? null,
    material:
      item?.name ??
      textOf(x.material, "Write the material", { needed: true, most: 120 }),
    grade: textOf(x.grade, "Write the grade", {
      needed: x.kind === "CONCRETE",
      most: 40,
    }),
    unit,
    quantity_milli: milli,
    note: textOf(x.note, "The text is too long", { most: 200 }),
  };
}
const sameLine = (l) =>
  [
    l.element_id,
    l.kind,
    l.item_id ?? l.material.toLowerCase(),
    (l.grade ?? "").toLowerCase(),
  ].join("|");
export function saveQuantities(deps, { actor, params, body: b = {} }, key) {
  const old = params?.id
      ? siteRecord(deps, actor, sheets, params.id, quantityCreate, flag)
      : null,
    g = old ?? siteScope(deps, actor, b.projectId, quantityCreate, flag),
    { s } = g;
  if (old) {
    check(old.row.state === "DRAFT", 409, "Only a draft can be changed");
    sameVersion(old.row, b, () => sheetPaper(g, s.find(sheets, old.row.id)));
  }
  return atomic(deps.db, () => {
    const revision = revisionOf(g, old?.row.revision_id ?? b.revisionId),
      known = new Map(elementsOf(g, revision).map((e) => [e.id, e])),
      made = listOf(b.lines, "Check the lines", 500).map((x) =>
        lineOf(g, known, x),
      );
    check(
      new Set(made.map(sameLine)).size === made.length,
      422,
      "The same material is there twice for one element",
    );
    check(
      old ||
        !s.one(
          "SELECT 1 FROM site_quantity_sheets WHERE company_id=? AND revision_id=? AND state IN ('DRAFT','SUBMITTED') AND deleted_at IS NULL",
          s.c,
          revision.id,
        ),
      409,
      "A sheet of this drawing is open already",
    );
    const id = old?.row.id ?? randomUUID();
    s.save(
      sheets,
      {
        ...(!old && {
          project_id: g.projectId,
          reference: nextNumber(g, "EQS", key),
          drawing_id: revision.drawing_id,
          revision_id: revision.id,
        }),
        basis: textOf(b.basis, "Write the paper that the figures come from", {
          needed: true,
          most: 200,
        }),
      },
      old?.row,
      id,
    );
    for (const l of s.all(
      "SELECT * FROM site_quantity_lines WHERE company_id=? AND sheet_id=? AND deleted_at IS NULL",
      s.c,
      id,
    ))
      s.save(linesTable, { deleted_at: instant(deps) }, l);
    made.forEach((l, position) =>
      s.save(linesTable, {
        project_id: g.projectId,
        sheet_id: id,
        position,
        ...l,
      }),
    );
    return sheetPaper(g, s.find(sheets, id));
  });
}
export function sendQuantities(deps, { actor, params }, key) {
  const { row, ...g } = siteRecord(
    deps,
    actor,
    sheets,
    params?.id,
    quantityCreate,
    flag,
  );
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  revisionOf(g, row.revision_id);
  check(linesOf(g, row.id).length, 422, "Add a line");
  return atomic(deps.db, () => {
    g.s.save(
      sheets,
      { state: "SUBMITTED", sent_at: instant(deps), sent_back: null },
      row,
    );
    sendPaper(g, { type: quantityType, id: row.id, number: row.reference }, key);
    return sheetPaper(g, g.s.find(sheets, row.id));
  });
}
// The sheet in force steps back, and who asked for the figures is answered.
function approved(g, row) {
  const { s } = g;
  check(
    inUse(s.find(revisions, row.revision_id)),
    409,
    "A newer revision is in use",
  );
  const before = s.one(
    "SELECT * FROM site_quantity_sheets WHERE company_id=? AND revision_id=? AND state='APPROVED' AND deleted_at IS NULL",
    s.c,
    row.revision_id,
  );
  if (before) s.save(sheets, { state: "REPLACED" }, before);
  s.save(
    sheets,
    {
      state: "APPROVED",
      approved_at: instant(g.deps),
      approved_by: g.actor.userId,
    },
    row,
  );
  for (const id of new Set(linesOf(g, row.id).map((l) => l.element_id)))
    s.finish(gapTask(id));
  emit(g.deps, g.actor, "site.quantities.approved", {
    projectId: g.projectId,
    docId: row.id,
    docNo: row.reference,
    revisionId: row.revision_id,
  });
}
export const quantityResolver = (deps) =>
  sitePaper(deps, {
    type: quantityType,
    table: sheets,
    right: quantityView,
    flag,
    link: (x) => quantitiesPath + "?id=" + x.doc_id + "&project=" + x.project_id,
    context: (actor, projectId) => ({
      makerRole: hasRole(actor, "QS", projectId) ? "QS" : "SE",
    }),
    approved,
    returned: (g, row, words) =>
      g.s.save(sheets, { state: "DRAFT", sent_back: words }, row),
    send: sendQuantities,
  });
export const routes = [
  ["get", "/site/quantities", quantityView, listQuantities],
  ["get", "/site/quantities/start", quantityCreate, startQuantities],
  ["get", "/site/quantities/items", quantityCreate, findItems],
  ["get", "/site/quantities/:id", quantityView, getQuantities],
  ["post", "/site/quantities", quantityCreate, saveQuantities, 201],
  ["put", "/site/quantities/:id", quantityCreate, saveQuantities],
  ["post", "/site/quantities/:id/send", quantityCreate, sendQuantities],
];
