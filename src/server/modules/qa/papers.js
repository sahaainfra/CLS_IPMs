// The papers of Quality in the one approval engine. The resolver is the one of
// Drawings; a paper of Quality adds what must be true at the moment of a step.
import { check } from "../eng/validators.js";
import { workflow } from "../../platform/workflow/service.js";
import { instanceOf, paperResolver, sendForApproval } from "../engg/papers.js";
export { instanceOf, sendForApproval };
// before(g, row, { step, action, body }): stops a step that may not be taken yet.
// It runs for a press on the record's own page and for one in My approvals alike.
export function qaPaper(deps, { before, context, ...paper }) {
  const base = paperResolver(deps, paper);
  const facts = (actor, projectId, id) => ({
    ...base.submitContext(actor, projectId, id),
    ...context?.(actor, projectId, id),
  });
  return {
    ...base,
    // What the steps of the chain ask of a record that is not sent yet.
    draftContext: (actor, projectId, id) => context?.(actor, projectId, id) ?? {},
    submitContext: facts,
    resubmitContext: (actor, d) => facts(actor, d.project_id, d.doc_id),
    beforeAction(actor, x, task, action, body) {
      base.beforeAction(actor, x, task, action, body);
      const g = paper.scope(deps, actor, x.project_id);
      before?.(g, g.s.find(paper.table, x.doc_id), {
        step: task.role,
        action,
        body,
      });
    },
  };
}
// One step of a paper by this person. The engine checks who may take it.
export function act(g, docType, id, { action, comment }, key) {
  const paper = instanceOf(g, docType, id),
    flow = workflow(g.deps),
    { taskId } = paper ? flow.protocol(g.actor, { docType, docId: id }) : {};
  check(taskId, 409, "This paper waits for nobody");
  return flow.transition(
    g.actor,
    taskId,
    "act",
    { action, ...(comment && { comment }) },
    key,
  );
}
// The names of the people who have a paper now.
export const waitingWith = (g, docType, id) =>
  workflow(g.deps).waitingNames(g.actor, docType, id);
