// What Site work adds to the approval of its papers: the kind of each step, what
// stands still until the last one, the work, the drawing and the inspection that
// the paper carries, the words of its thread, and its whole history.
//
// The steps themselves are data (wf_definitions). Nothing here decides who
// approves, and a comment or a file never does.
import {
  doneStates,
  itemType,
  labourType,
  measureType,
  hindranceType,
} from "../../../shared/site.js";
import { quantityType } from "../../../shared/siteDesk.js";
import { dprType } from "../../../shared/siteDpr.js";
import { requestView } from "../../../shared/qa.js";
import {
  leastRemark,
  paperOf,
  requestType,
  sitePapers,
} from "../../../shared/siteApprovals.js";
import { stepKind } from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import {
  coverOf,
  stopped,
  timed,
} from "../../platform/workflow/paperFacts.js";
import { draftProtocol } from "../core/paperDraft.js";
import { entryMarks, markHistory, offlineMark as mark, withTrail } from "../core/paperTrail.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { check, valid } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
const list = (rows, key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))],
  refsOf = (rows) => rows.flatMap((r) => JSON.parse(r.drawing_refs_json ?? "[]")),
  rowsOf = (s, table, key, id) =>
    s.all(
      `SELECT * FROM ${table} WHERE company_id=? AND ${key}=? AND deleted_at IS NULL`,
      s.c,
      id,
    );
// ---------- what a paper carries ----------
// The work items, the activities and the drawings (with the revision that was
// used) behind each kind of paper, as its own rows say. Nothing is guessed: a
// paper without one of them shows none.
const sources = {
  [itemType]: (s, row) => ({
    items: [row.id],
    activities: list([row], "activity_id"),
    refs: refsOf([row]),
  }),
  [labourType]: (s, row) => {
    const split = rowsOf(s, "site_daily_labour_lines", "labour_id", row.id).flatMap(
        (l) => JSON.parse(l.split_json),
      ),
      items = list(split, "workItemId");
    return { items, activities: activitiesOf(s, items), refs: [] };
  },
  [measureType]: (s, row) => {
    const rows = rowsOf(s, "site_daily_measures", "sheet_id", row.id);
    return {
      items: list(rows, "work_item_id"),
      activities: list(rows, "activity_id"),
      refs: refsOf(rows),
    };
  },
  [hindranceType]: (s, row) => ({
    items: list([row], "work_item_id"),
    activities: list(
      [row, ...rowsOf(s, "site_hindrance_works", "hindrance_id", row.id)],
      "activity_id",
    ),
    refs: refsOf([row]),
  }),
  [dprType]: (s, row) => {
    const rows = rowsOf(s, "site_dpr_work", "dpr_id", row.id);
    return {
      items: list(rows, "work_item_id"),
      activities: list(rows, "activity_id"),
      refs: refsOf(rows),
    };
  },
  [quantityType]: (s, row) => ({
    items: [],
    activities: [],
    refs: s
      .all(
        "SELECT r.id AS revisionId,r.drawing_id AS drawingId,r.revision,d.drawing_no AS drawingNo,d.title FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE r.company_id=? AND r.id=?",
        s.c,
        row.revision_id,
      )
      .map((r) => ({ ...r })),
  }),
  [requestType]: (s, row) => {
    const items = list([row], "source_work_item_id");
    return {
      items,
      activities: activitiesOf(s, items),
      refs: items.flatMap((id) => refsOf([s.find("site_work_items", id)])),
    };
  },
};
const activitiesOf = (s, items) =>
  list(
    items.map((id) => s.find("site_work_items", id) ?? {}),
    "activity_id",
  );
// An inspection stands here only when it was asked for this very work. A result
// of another element, purpose or revision is never shown as this one's.
const inspectionsOf = (g, items) =>
  items.length && can(g.actor, requestView, { projectId: g.projectId })
    ? g.s.all(
        `SELECT id,reference,title,purpose,state FROM qa_inspection_requests WHERE company_id=? AND project_id=? AND work_item_id IN (SELECT value FROM json_each(?))
         AND reference IS NOT NULL AND deleted_at IS NULL ORDER BY reference LIMIT 20`,
        g.s.c,
        g.projectId,
        JSON.stringify(items),
      )
    : [];
export function carried(g, docType, row) {
  const { items, activities, refs } = sources[docType](g.s, row),
    once = [...new Map(refs.map((r) => [r.revisionId, r])).values()];
  return {
    activities: activities.length
      ? g.s.all(
          "SELECT id,code,title FROM plan_activities WHERE company_id=? AND project_id=? AND id IN (SELECT value FROM json_each(?)) ORDER BY code",
          g.s.c,
          g.projectId,
          JSON.stringify(activities),
        )
      : [],
    drawings: shownRefs({ ...g, refs: once }).map((r) => ({
      revisionId: r.revisionId,
      drawingNo: r.drawingNo,
      revision: r.revision,
      statusWord: r.statusWord,
      // The paper keeps the revision it was made from. A later one is named.
      replacedBy: r.supersededBy ?? null,
    })),
    inspections: inspectionsOf(g, items),
  };
}
// ---------- what a paper is about ----------
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0),
  work = (rows) =>
    rows.length
      ? {
          text: rows[0].name,
          milli: rows[0].milli,
          unit: rows[0].unit,
          more: rows.length - 1,
        }
      : {},
  facts = {
    site_work_items: (s, row) => ({ text: row.title }),
    site_daily_labour: (s, row) => ({
      day: row.day,
      people: sum(
        s.all(
          "SELECT headcount n FROM site_daily_labour_lines WHERE company_id=? AND labour_id=? AND deleted_at IS NULL",
          s.c,
          row.id,
        ),
        "n",
      ),
    }),
    site_daily_measure_sheets: (s, row) => ({
      day: row.day,
      ...work(
        s.all(
          "SELECT a.title name,r.quantity_milli milli,r.unit FROM site_daily_measures r JOIN plan_activities a ON a.id=r.activity_id WHERE r.company_id=? AND r.sheet_id=? AND r.deleted_at IS NULL ORDER BY a.code,r.rowid",
          s.c,
          row.id,
        ),
      ),
    }),
    site_hindrances: (s, row) => ({ text: row.title, cause: row.cause }),
    site_dprs: (s, row) => ({ day: row.day }),
    site_quantity_sheets: (s, row) => ({
      text: s.one(
        "SELECT d.drawing_no||' Rev '||r.revision name FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE r.company_id=? AND r.id=?",
        s.c,
        row.revision_id,
      )?.name,
    }),
    inv_requisitions: (s, row) =>
      work(
        s.all(
          "SELECT i.name,l.quantity_milli milli,l.unit FROM inv_requisition_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.requisition_id=? AND l.deleted_at IS NULL ORDER BY l.position",
          s.c,
          row.id,
        ),
      ),
  };
export const factOf = (s, docType, row) => facts[paperOf(docType).entity](s, row);
// ---------- the thread ----------
// How much was said about a record. A work item keeps its comments in its own
// history, every other record in the shared thread.
export const saidOf = (s, docType, id) =>
  docType === itemType
    ? s.one(
        "SELECT count(*) n FROM site_work_item_events WHERE company_id=? AND item_id=? AND action='comment' AND deleted_at IS NULL",
        s.c,
        id,
      ).n
    : s.one(
        "SELECT count(*) n FROM ui_record_comments WHERE company_id=? AND entity_type=? AND entity_id=? AND deleted_at IS NULL",
        s.c,
        paperOf(docType).entity,
        id,
      ).n;
// ---------- the marks of the history ----------
// On the web or on a phone, and whether the paper was entered without signal.
const marked = (s, docType, d, history) =>
  markHistory(
    s,
    d,
    history,
    docType === itemType ? itemMarks(s, d) : entryMarks(s, paperOf(docType).entity, d),
  );
// Every step of an item says by itself whether it waited on the phone. The steps
// of the engine are the last ones of these kinds.
function itemMarks(s, d) {
  const steps = s.all(
    "SELECT entered_offline,made_at FROM site_work_item_events WHERE company_id=? AND item_id=? AND action IN ('submit','close','return','reject') AND deleted_at IS NULL ORDER BY sequence",
    s.c,
    d.doc_id,
  );
  return (h, i, all) => mark(steps[steps.length - all.length + i]);
}
// ---------- the protocol ----------
const scopeOf = (deps, actor, row) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId: row.project_id,
});
const describe = (deps, docType) => (actor, d, result) => {
  const s = store(deps, actor),
    row = s.find(sitePapers[docType].entity, d.doc_id),
    clocked = timed(result, d);
  result.steps = result.steps.map((x) => clocked({ ...x, kind: stepKind(x) }));
  const cover = coverOf(s, instant(deps), d, result.waitingWith);
  if (cover) result.waitingWith.cover = cover;
  result.blocked = stopped(sitePapers[docType].stops, result);
  result.leastRemark = leastRemark;
};
// Only for a page that shows one paper: the lists do not ask for it.
const full = (deps, docType) => (actor, d, result) => {
  const s = store(deps, actor),
    row = s.find(paperOf(docType).entity, d.doc_id);
  marked(s, docType, d, result.history);
  result.fact = factOf(s, docType, row);
  result.carried = carried(scopeOf(deps, actor, row), docType, row);
  result.said = saidOf(s, docType, d.doc_id);
};
// A paper that was not sent yet: who made it, and the steps it will take. A work
// item that was closed before it had a paper says who closed it.
const unsent = (deps, docType, resolver) => (actor, id) => {
  const { entity, title, stops } = sitePapers[docType],
    s = store(deps, actor),
    row = valid(id) && s.find(entity, id);
  if (!row || !resolver.canView(actor, id, row.project_id)) return null;
  const maker = s.person(row.holder_id ?? row.created_by),
    closed =
      docType === itemType && doneStates.includes(row.state)
        ? s.one(
            "SELECT e.at,u.name FROM site_work_item_events e JOIN iam_users u ON u.id=e.actor_id WHERE e.item_id=? AND e.action IN ('close','reject') ORDER BY e.sequence DESC LIMIT 1",
            id,
          )
        : null,
    word = closed && (row.state === "CLOSED" ? "APPROVED" : "REJECTED"),
    reviewer = row.reviewer_id && s.person(row.reviewer_id)?.name;
  return {
    ...draftProtocol(deps, s, {
      chain: docType,
      card: resolver.card({ doc_id: id, project_id: row.project_id }),
      docNo: row.reference ?? title,
      maker,
      at: row.created_at,
      projectId: row.project_id,
      context: maker ? resolver.draftContext(maker, row.project_id, id) : {},
      status: word ?? "DRAFT",
      stops,
      leastRemark,
      stepOf: () => (closed ? { state: word, by: closed.name, at: closed.at } : null),
      namesOf: () => (docType === itemType ? [reviewer] : null),
    }),
    fact: factOf(s, docType, row),
    carried: carried(scopeOf(deps, actor, row), docType, row),
    said: saidOf(s, docType, id),
  };
};
// Gives every resolver of Site work the same protocol.
export function withProtocol(deps, docType, resolver) {
  const add = describe(deps, docType),
    tell = full(deps, docType);
  return {
    ...resolver,
    lateHours: sitePapers[docType].lateHours,
    enrich(actor, d, result) {
      resolver.enrich?.(actor, d, result);
      add(actor, d, result);
      // The lists read a paper without its card.
      if ("card" in result) tell(actor, d, result);
    },
    beforeAction(actor, d, task, action, body) {
      check(
        action !== "return" ||
          (body?.comment ?? body?.remark ?? "").trim().length >= leastRemark,
        422,
        "Write at least 10 characters",
      );
      resolver.beforeAction?.(actor, d, task, action, body);
    },
    unsent: unsent(deps, docType, resolver),
  };
}
// ---------- the whole history of a record ----------
const lines = {
  site_daily_labour: ["site_daily_labour_lines", "labour_id"],
  site_daily_measure_sheets: ["site_daily_measures", "sheet_id"],
  site_hindrances: ["site_hindrance_idle", "hindrance_id"],
  site_work_items: ["site_work_item_events", "item_id"],
};
export const withHistory = (deps) => withTrail(deps, sitePapers, lines);
