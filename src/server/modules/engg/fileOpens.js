import { atomic, instant } from "../updates/store.js";
// The reader of a browser asks for a file more than once, so the same person
// within a minute is one opening.
export function noteOpening(g, revision) {
  const at = instant(g.deps);
  if (
    g.s.one(
      "SELECT 1 FROM engg_file_opens WHERE company_id=? AND revision_id=? AND created_by=? AND created_at>?",
      g.s.c,
      revision.id,
      g.actor.userId,
      new Date(Date.parse(at) - 60000).toISOString(),
    )
  )
    return;
  atomic(g.deps.db, () =>
    g.s.save("engg_file_opens", {
      project_id: revision.project_id,
      revision_id: revision.id,
    }),
  );
}
