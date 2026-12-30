// The withdrawal of a revision that was issued: the Document Controller gives the
// reason, the Design Coordinator and the Project Manager agree. Until then the
// revision stays usable. Nothing is deleted.
import {
  approvalFlag,
  drawingCreate,
  drawingView,
  registerFlag,
  withdrawalType as type,
} from "../../../shared/engg.js";
import { drawingPath } from "../../../shared/enggRegister.js";
import { emit } from "../../platform/events/index.js";
import { check } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { supersedeCopies } from "./copies.js";
import { closeElements } from "./elements.js";
import { drawingFields } from "./events.js";
import { sendForApproval } from "./papers.js";
import { drawingPaper } from "./recorded.js";
import {
  drawings,
  maySee,
  named,
  revisions,
  revisionScope,
  textOf,
} from "./service.js";
export const withdrawals = "engg_withdrawals";
export const withdrawalOf = (g, revisionId) =>
  g.s.one(
    "SELECT * FROM engg_withdrawals WHERE company_id=? AND revision_id=? AND deleted_at IS NULL",
    g.s.c,
    revisionId,
  ) ?? null;
// Only a revision that was issued and not replaced. A draft is no paper yet, and
// a replaced one may not be used anyway.
export const canWithdraw = (g, revision) =>
  revision.state === "APPROVED" &&
  !revision.superseded_at &&
  ["DRAFT", undefined].includes(withdrawalOf(g, revision.id)?.state);
export function withdrawRevision(deps, r, key) {
  const { revision, drawing, ...g } = revisionScope(
      deps,
      r.actor,
      r.params.id,
      drawingCreate,
      approvalFlag,
    ),
    old = withdrawalOf(g, revision.id),
    // Sent again as it was, or with better words.
    reason = textOf(r.body?.reason ?? old?.reason, "Give a reason", {
      needed: true,
      most: 500,
    });
  check(reason.length >= 10, 422, "Give a reason of at least 10 characters");
  check(revision.state === "APPROVED", 409, "Only an issued revision is withdrawn");
  check(!revision.superseded_at, 409, "A newer revision is in use");
  check(
    !old || old.state === "DRAFT",
    409,
    "The withdrawal of this revision already waits",
  );
  return atomic(deps.db, () => {
    const id = g.s.save(
      withdrawals,
      {
        ...(!old && { project_id: g.projectId, revision_id: revision.id }),
        reason,
        state: "SUBMITTED",
        sent_back: null,
      },
      old ?? undefined,
    );
    sendForApproval(g, { type, id, number: named(drawing, revision) }, key);
    return id;
  });
}
function withdrawn(g, row) {
  const revision = g.s.find(revisions, row.revision_id),
    drawing = g.s.find(drawings, revision.drawing_id),
    at = instant(g.deps);
  check(!revision.superseded_at, 409, "A newer revision is in use");
  g.s.save(withdrawals, { state: "APPROVED", approved_at: at }, row);
  g.s.save(
    revisions,
    { state: "WITHDRAWN", withdrawn_at: at, withdrawn_reason: row.reason },
    revision,
  );
  if (drawing.current_revision_id === revision.id)
    g.s.save(drawings, { current_revision_id: null }, drawing);
  // Whoever holds a copy gives it back, and its elements have no drawing now.
  supersedeCopies(g, revision.id, at);
  closeElements(g, revision.id, null, at);
  emit(g.deps, g.actor, "engg.revision.withdrawn", {
    ...drawingFields(drawing, revision),
    reason: row.reason,
    at,
  });
}
export const withdrawalResolver = (deps) =>
  drawingPaper(deps, {
    type,
    table: withdrawals,
    right: drawingView,
    flag: registerFlag,
    waiting: "SUBMITTED",
    sees: (g, row) => maySee(g, g.s.find(revisions, row.revision_id)),
    link(x) {
      const row = store(deps, { companyId: x.company_id }).find(withdrawals, x.doc_id);
      return `${drawingPath}?id=${row.revision_id}&project=${x.project_id}&tab=Approvals`;
    },
    approved: withdrawn,
    returned: (g, row, words) =>
      g.s.save(withdrawals, { state: "DRAFT", sent_back: words }, row),
    send: (d, r, key) =>
      withdrawRevision(
        d,
        {
          ...r,
          params: { id: store(d, r.actor).find(withdrawals, r.params.id).revision_id },
        },
        key,
      ),
  });
