// Technical queries (TQ): a question of the site to the designer, its answer,
// and the revision that carries the answer. On the pages this is never an RFI:
// that word is the Request for Inspection.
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
import { check, valid } from "../eng/validators.js";
import { atomic, instant, offset } from "../updates/store.js";
import { checkDrawingRefs } from "./drawingRefs.js";
import { optionOf } from "./options.js";
import { paperResolver, sendForApproval } from "./papers.js";
import {
  dayOf,
  enggScope,
  nextNumber,
  partnerOf,
  recordScope,
  revisions,
  textOf,
} from "./service.js";
import { registerDrawingUseSource } from "./uses.js";
export const queries = "engg_rfis";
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
    link: ({ docId, projectId }) =>
      "/engg/rfis?id=" + docId + "&project=" + projectId,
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
// Raised at the site: it goes to the Design Coordinator, who sends it to the
// designer.
export function raiseQuery(deps, r, key) {
  const { actor, body: b } = r,
    g = enggScope(deps, actor, b?.projectId, queryCreate, flag),
    designer = partnerOf(g, b.designerId, "Choose the designer", "Consultant");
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
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "ENGG_TQ", key),
      days = optionOf(g.s, g.projectId, "engg.tq_sla_days"),
      id = g.s.save(queries, {
        project_id: g.projectId,
        reference,
        question: textOf(b.question, "Write the question", {
          needed: true,
          most: 2000,
        }),
        proposal: textOf(b.proposal, "The proposal is too long", { most: 2000 }),
        wbs_code: b.wbsCode || null,
        location: textOf(b.location, "Check the place"),
        activity_code: b.activityCode || null,
        priority: b.priority,
        holds_activity: Number(b.holdsActivity === true),
        designer_id: designer?.id ?? null,
        raised_on: g.day,
        due_on: offset(g.day, days[b.priority]),
        state: "SUBMITTED",
      });
    const refs = checkDrawingRefs({
      deps,
      actor,
      projectId: g.projectId,
      refs: b.drawingRefs ?? [],
      source: { module: "engg", docType: "ENGG_TQ", docId: id, docNo: reference, fresh: true },
    });
    g.s.save(
      queries,
      { drawing_refs_json: JSON.stringify(refs) },
      g.s.find(queries, id),
    );
    sendForApproval(
      g,
      { type: queryIssueType, id, number: reference },
      key ? key + "-issue" : "issue-" + id,
    );
    return id;
  });
}
function sendAgain(deps, r, key) {
  const g = scopeOf(deps, r, queryCreate);
  check(g.q.state === "DRAFT", 409, "Choose a query that came back");
  check(g.q.created_by === g.actor.userId, 403, "Only the maker can do this");
  return atomic(deps.db, () => {
    g.s.save(queries, { state: "SUBMITTED", sent_back: null }, g.q);
    return sendForApproval(
      g,
      { type: queryIssueType, id: g.q.id, number: g.q.reference },
      key,
    );
  });
}
const link = (x) => "/engg/rfis?id=" + x.doc_id + "&project=" + x.project_id;
export const queryIssueResolver = (deps) =>
  paperResolver(deps, {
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
  });
// The answer of the designer, as it came.
export function recordAnswer(deps, r) {
  const g = scopeOf(deps, r, queryAnswer),
    b = r.body ?? {};
  check(g.q.state === "WITH_DESIGNER", 409, "This query does not wait for an answer");
  g.s.save(
    queries,
    {
      state: "ANSWERED",
      answer: textOf(b.answer, "Write the answer", { needed: true, most: 4000 }),
      answered_on: dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
      answered_by: textOf(b.by, "Check the name"),
    },
    g.q,
  );
  return g.q.id;
}
// The Design Coordinator says what the answer changes: a revision of a drawing,
// or no drawing. The Construction Manager then closes it.
export function closeQuery(deps, r, key) {
  const g = scopeOf(deps, r, queryClose),
    b = r.body ?? {},
    { q } = g,
    noChange = b.noDrawingChange ?? q.no_drawing_change === 1,
    changeId = b.changeRevisionId ?? q.change_revision_id;
  check(q.state === "ANSWERED", 409, "Record the answer first");
  check(
    noChange === !valid(changeId),
    422,
    "Name the revision that carries the answer, or say that no drawing changes",
  );
  check(
    noChange || g.s.find(revisions, changeId)?.project_id === g.projectId,
    422,
    "Choose a drawing from the register",
  );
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
  paperResolver(deps, {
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
// ERP-085 adds the list, the raise form, the constraints and the thread here.
export const routes = [];
