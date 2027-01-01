import { digest } from "../../src/server/platform/auth/crypto.js";
import { store } from "../../src/server/modules/updates/store.js";
// The code of the authenticator, given for one task. A test that calls the
// services has a session of its own; a person who is signed in has real ones.
const ofTest = "a session of the test";
const give = (deps, who, task, session) =>
  store(deps, who).save("wf_factor_checks", {
    task_id: task,
    session_ref: digest(session),
    passed: 1,
  });
/** The session for an approval, with its code where the paper asks for one. */
export function sessionFor(deps, who, { taskId, review }) {
  if (!review?.stepUp) return undefined;
  give(deps, who, taskId, ofTest);
  return ofTest;
}
/** The same for a person who is signed in and approves over the network. */
export function codeOnline(deps, who, { taskId, review }) {
  if (!review?.stepUp) return;
  for (const { id } of deps.db
    .prepare("SELECT id FROM iam_sessions WHERE user_id=? AND deleted_at IS NULL")
    .all(who.userId))
    give(deps, who, taskId, id);
}
