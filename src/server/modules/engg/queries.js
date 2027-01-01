// Technical queries (TQ): a question of the site to the designer, its answer,
// and the revision that carries the answer. On the pages this is never an RFI:
// that word is the Request for Inspection.
import { recordLink, queriesPath } from "../../../shared/enggMovement.js";
import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import {
  priorities,
  queryAnswer,
  queryClose,
  queryCloseType,
  queryCreate,
  queryFlag as flag,
  queryIssueType,
  queryView,
} from "../../../shared/engg.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, offset, store } from "../updates/store.js";
import { attachDrawingRefs, checkDrawingRefs } from "./drawingRefs.js";
import { optionOf } from "./options.js";
import { dropPaper, sendForApproval } from "./papers.js";
import { drawingPaper } from "./recorded.js";
import {
  dayOf,
  drawings,
  enggScope,
  listOf,
  maySee,
  nextNumber,
  partnerOf,
  recordScope,
  revisions,
  textOf,
} from "./service.js";
import { registerDrawingUseSource } from "./uses.js";
export const queries = "engg_rfis";
export const photoKind = "PHOTO",
  answerKind = "ANSWER";
const link = (x) => recordLink(queriesPath, x.doc_id, x.project_id);
registerDrawingUseSource(
  "engg",
  "ENGG_TQ",
  ({ s, docId }) => {
    const q = s.find(queries, docId);
    return (
      !!q &&
      !["CLOSED", "WITHDRAWN"].includes(q.state) && {
        makerId: q.created_by,
        revisionIds: JSON.parse(q.drawing_refs_json).map((x) => x.revisionId),
      }
    );
  },
  {
    name: "Technical query",
    link: ({ docId, projectId }) => recordLink(queriesPath, docId, projectId),
  },
);
const scopeOf = (deps, r, right) => {
  const { row: q, ...g } = recordScope(
    deps,
    r.actor,
    queries,
    r.params.id,
    right,
    flag,
  );
  return { ...g, q };
};
// What the person at the site wrote, checked.
function questionOf(g, b) {
  const designer = partnerOf(g, b.designerId, "Choose the designer", "Consultant");
  check(Object.hasOwn(priorities, b.priority), 422, "Choose the priority");
  check(
    !b.wbsCode ||
      g.s.one(
        "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        b.wbsCode,
      ),
    422,
    "Check the WBS code",
  );
  check(
    !b.activityCode ||
      g.s.one(
        "SELECT 1 FROM plan_activities WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        b.activityCode,
      ),
    422,
    "Check the activity",
  );
  const days = optionOf(g.s, g.projectId, "engg.tq_sla_days");
  return {
    question: textOf(b.question, "Write the question", { needed: true, most: 2000 }),
    proposal: textOf(b.proposal, "The proposal is too long", { most: 2000 }),
    wbs_code: b.wbsCode || null,
    location: textOf(b.location, "Check the place"),
    activity_code: b.activityCode || null,
    priority: b.priority,
    holds_activity: Number(b.holdsActivity === true),
    designer_id: designer?.id ?? null,
    due_on: offset(g.day, days[b.priority]),
  };
}
// The drawings of the question. A form that shows the drawings of the work says
// which of them it left out and why. A plain list is only checked.
function putDrawings(g, id, b, fresh) {
  const q = g.s.find(queries, id),
    common = { deps: g.deps, actor: g.actor, projectId: g.projectId },
    source = { module: "engg", docType: "ENGG_TQ", docId: id, docNo: q.reference, fresh },
    refs =
      Array.isArray(b.drawingRefs) && b.drawingsRemoved === undefined
        ? checkDrawingRefs({ ...common, refs: b.drawingRefs, source })
        : attachDrawingRefs({
            ...common,
            work: { wbsCode: q.wbs_code, activityId: q.activity_code },
            refs: b.drawingRefs,
            removed: b.drawingsRemoved,
            source,
          }),
    // Nobody named a designer: the one who made the first drawing.
    first = refs[0] && g.s.find(drawings, refs[0].drawingId)?.originator_id;
  g.s.save(
    queries,
    {
      drawing_refs_json: JSON.stringify(refs),
      ...(!q.designer_id && first && { designer_id: first }),
    },
    q,
  );
}
// Photos and files come with the step they belong to, never later.
const attaching = new Set();
function putFiles(g, id, ids, kind, key) {
  const list = listOf(ids ?? undefined, "Choose the file again", 20);
  if (!list.length) return;
  const { reference } = g.s.find(queries, id);
  attaching.add(id);
  try {
    for (const fileId of new Set(list)) {
      check(valid(fileId) && g.s.find("core_files", fileId), 422, "Choose the file again");
      files(g.deps).attach(
        g.actor,
        { entityType: queries, entityId: id, fileId, kind, caption: reference },
        key + "-" + fileId,
      );
    }
  } finally {
    attaching.delete(id);
  }
}
export const queryFiles = (deps) => (actor, id) => {
  const row = store(deps, actor).find(queries, id);
  check(row, 404, "Record not found");
  return {
    projectId: row.project_id,
    canView: can(actor, queryView, { projectId: row.project_id }),
    canAttach: attaching.has(id),
    canRemove: false,
    attachmentKinds: [photoKind, answerKind],
  };
};
// Raised at the site: it goes to the Design Coordinator, who sends it to the
// designer.
export function raiseQuery(deps, r, key) {
  const { actor, body: b } = r,
    g = enggScope(deps, actor, b?.projectId, queryCreate, flag),
    fields = questionOf(g, b);
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "ENGG_TQ", key),
      id = g.s.save(queries, {
        project_id: g.projectId,
        reference,
        raised_on: g.day,
        ...fields,
        state: "SUBMITTED",
      });
    putDrawings(g, id, b, true);
    putFiles(g, id, b.photoIds, photoKind, (key ?? id) + "-photo");
    sendForApproval(
      g,
      { type: queryIssueType, id, number: reference },
      key ? key + "-issue" : "issue-" + id,
    );
    return id;
  });
}
export function sendAgain(deps, r, key) {
  const g = scopeOf(deps, r, queryCreate);
  check(g.q.state === "DRAFT", 409, "Choose a query that came back");
  check(g.q.created_by === g.actor.userId, 403, "Only the maker can do this");
  return atomic(deps.db, () => {
    // It came back to be written better: what is sent now takes its place.
    if (r.body?.question !== undefined) {
      g.s.save(queries, questionOf(g, r.body), g.q);
      putDrawings(g, g.q.id, r.body, false);
      putFiles(g, g.q.id, r.body.photoIds, photoKind, key + "-photo");
    }
    g.s.save(
      queries,
      { state: "SUBMITTED", sent_back: null },
      g.s.find(queries, g.q.id),
    );
    return sendForApproval(
      g,
      { type: queryIssueType, id: g.q.id, number: g.q.reference },
      key,
    );
  });
}
// The maker finds that the question is not needed any more.
export function withdrawQuery(deps, r, key) {
  const g = scopeOf(deps, r, queryCreate),
    reason = textOf(r.body?.reason, "Give a reason", { needed: true, most: 300 });
  check(g.q.state === "DRAFT", 409, "Choose a query that came back");
  check(g.q.created_by === g.actor.userId, 403, "Only the maker can do this");
  check(reason.length >= 5, 422, "Give a reason");
  return atomic(deps.db, () => {
    dropPaper(g, queryIssueType, g.q.id, key + "-paper");
    return g.s.save(queries, { state: "WITHDRAWN", withdrawn_reason: reason }, g.q);
  });
}
export const queryIssueResolver = (deps) =>
  drawingPaper(deps, {
    type: queryIssueType,
    table: queries,
    right: queryView,
    flag,
    waiting: "SUBMITTED",
    link,
    approved: (g, row) =>
      g.s.save(
        queries,
        { state: "WITH_DESIGNER", issued_at: instant(g.deps) },
        row,
      ),
    returned: (g, row, words) =>
      g.s.save(queries, { state: "DRAFT", sent_back: words }, row),
    send: sendAgain,
    withdrawReturned: true,
  });
// The answer of the designer, as it came.
export function recordAnswer(deps, r, key) {
  const g = scopeOf(deps, r, queryAnswer),
    b = r.body ?? {};
  check(g.q.state === "WITH_DESIGNER", 409, "This query does not wait for an answer");
  const on = dayOf(b.on, "Check the date", { needed: true, latest: g.day });
  check(on >= g.q.raised_on, 422, "The answer cannot be older than the question");
  return atomic(deps.db, () => {
    g.s.save(
      queries,
      {
        state: "ANSWERED",
        answer: textOf(b.answer, "Write the answer", { needed: true, most: 4000 }),
        answered_on: on,
        answered_by: textOf(b.by, "Check the name"),
      },
      g.q,
    );
    putFiles(g, g.q.id, b.fileId ? [b.fileId] : [], answerKind, (key ?? g.q.id) + "-answer");
    return g.q.id;
  });
}
// The Design Coordinator says what the answer changes: a revision of a drawing,
// or no drawing. The Construction Manager then closes it.
export function closeQuery(deps, r, key) {
  const g = scopeOf(deps, r, queryClose),
    b = r.body ?? {},
    { q } = g,
    // Said now, or as it was said before the paper came back.
    now = b.noDrawingChange !== undefined || b.changeRevisionId !== undefined,
    noChange = now ? b.noDrawingChange === true : q.no_drawing_change === 1,
    changeId = now ? b.changeRevisionId : q.change_revision_id;
  check(q.state === "ANSWERED", 409, "Record the answer first");
  check(
    noChange === !valid(changeId),
    422,
    "Name the revision that carries the answer, or say that no drawing changes",
  );
  const change = noChange ? null : g.s.find(revisions, changeId);
  check(
    noChange || (change?.project_id === g.projectId && maySee(g, change)),
    422,
    "Choose a drawing from the register",
  );
  check(change?.state !== "WITHDRAWN", 422, "This revision was withdrawn");
  return atomic(deps.db, () => {
    g.s.save(
      queries,
      {
        state: "CLOSING",
        sent_back: null,
        change_revision_id: noChange ? null : changeId,
        no_drawing_change: Number(noChange),
      },
      q,
    );
    return sendForApproval(
      g,
      { type: queryCloseType, id: q.id, number: q.reference },
      key,
    );
  });
}
export const queryCloseResolver = (deps) =>
  drawingPaper(deps, {
    type: queryCloseType,
    table: queries,
    right: queryView,
    flag,
    waiting: "CLOSING",
    link,
    approved(g, row) {
      const at = instant(g.deps);
      g.s.save(queries, { state: "CLOSED", closed_at: at }, row);
      emit(g.deps, g.actor, "engg.tq.closed", {
        projectId: g.projectId,
        docId: row.id,
        docNo: row.reference,
        changeRevisionId: row.change_revision_id,
      });
    },
    returned: (g, row, words) =>
      g.s.save(queries, { state: "ANSWERED", sent_back: words }, row),
    send: closeQuery,
  });
