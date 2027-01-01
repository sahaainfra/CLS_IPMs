// The papers of Site work in the one approval engine. The resolver is the one of
// Drawings; a paper of the site adds what its chain asks.
import { workflow } from "../../platform/workflow/service.js";
import { instanceOf, paperResolver } from "../engg/papers.js";
import { hasRole } from "./service.js";
// The maker sends a paper, or sends it again after it came back. The paper is on
// its way (state SUBMITTED) before the engine asks for it.
export function sendPaper(g, { type, id, number, amount = 0 }, key) {
  const old = instanceOf(g, type, id),
    flow = workflow(g.deps);
  return old
    ? flow.transition(g.actor, old.id, "resubmit", {}, key)
    : flow.submit(
        g.actor,
        {
          docType: type,
          docId: id,
          docNo: number,
          projectId: g.projectId,
          amount,
        },
        key,
      );
}
export function sitePaper(deps, { context = () => ({}), ...paper }) {
  const base = paperResolver(deps, { waiting: "SUBMITTED", ...paper }),
    facts = (actor, projectId, id) => {
      base.submitContext(actor, projectId, id);
      return {
        makerRole: ["SE", "CM"].find((r) => hasRole(actor, r, projectId)) ?? "",
        ...context(actor, projectId, id),
      };
    };
  return {
    ...base,
    submitContext: facts,
    // What the chain of a draft will ask, for the page of a paper that is not
    // sent yet. The reader is not its maker, so the maker's role counts.
    draftContext: (maker, projectId, id) => ({
      makerRole: ["SE", "CM"].find((r) => hasRole(maker, r, projectId)) ?? "",
      ...context(maker, projectId, id),
    }),
    resubmitContext: (actor, d) => facts(actor, d.project_id, d.doc_id),
  };
}
