import { digest } from "../../src/server/platform/auth/crypto.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { store } from "../../src/server/modules/updates/store.js";
// An approval of the demo. Where the paper asks for a code, the seed gives it
// itself, in a session of its own. Nobody can use that session.
export function approveInDemo(deps, who, { docType, docId }, comment, key) {
  const flow = workflow(deps),
    { taskId, review } = flow.protocol(who, { docType, docId }),
    session = review?.stepUp ? "demo-seed" : undefined;
  if (session)
    store(deps, who).save("wf_factor_checks", {
      task_id: taskId,
      session_ref: digest(session),
      passed: 1,
    });
  return flow.transition(who, taskId, "act", { action: "approve", comment }, key, session);
}
