// The gate without signal. The phone keeps the list of the workers while its page is
// open, in memory only, and answers from it. The reading goes into the queue of the
// phone with that answer, and the server judges it again when it comes.
import { useEffect } from "react";
import { api } from "../../platform/api/client";
// Of one person: who signs in after them on this phone gets a list of their own.
let kept = { owner: "", lists: new Map() };
export function useGateList(actor, project, enabled, refresh) {
  if (kept.owner !== actor.userId) kept = { owner: actor.userId, lists: new Map() };
  useEffect(() => {
    if (!project || !enabled) return;
    api("hse/gate/list", { query: { projectId: project } })
      .then((list) => {
        if (kept.owner === actor.userId) kept.lists.set(project, list);
      })
      .catch(() => {});
  }, [actor.userId, project, enabled, refresh]);
}
export const cardCode = (text) => text.trim().toUpperCase().split(":").at(-1);
// What the phone says by itself. A card that is not in its list is refused, as the
// server refuses it.
export function answerFrom(project, code) {
  const list = kept.lists.get(project);
  if (!list) return null;
  const row = list.rows.find((x) => x.worker.code === code);
  return {
    at: new Date().toISOString(),
    code,
    listAt: list.at,
    ...(row ?? {
      result: "REFUSED",
      reasons: [{ code: "UNKNOWN", words: "This card is not known at this site" }],
      marks: [],
      worker: null,
      next: null,
    }),
  };
}
