// The approved daily labour of Site work is the diary of the subcontractors: the
// people of each trade come from it, checked by the site, and nobody types them a
// second time.
import { labourFlag as flag, labourOption } from "../../../shared/labour.js";
import { on } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
import { store } from "../updates/store.js";
import "../site/events.js";
import { firmsHere, writeDay } from "./labour.js";
import { ctrOption } from "./values.js";
on("site.labour.approved", (p, actor, deps) => {
  const s = store(deps, actor),
    g = { deps, actor, s, projectId: p.projectId };
  if (
    !isEnabled(deps.db, flag, deps.config.mode, actor.companyId) ||
    !ctrOption(s, p.projectId, labourOption)
  )
    return;
  for (const id of p.firms) {
    const [firm] = firmsHere(g, id),
      rows = p.gangs
        .filter((x) => x.subcontractorId === id)
        .map(({ trade, workers }) => ({ trade, workers })),
      there = s.all(
        "SELECT trade,workers FROM ctr_labour_days WHERE company_id=? AND project_id=? AND subcontractor_id=? AND day=? AND deleted_at IS NULL",
        s.c,
        p.projectId,
        id,
        p.day,
      ),
      same =
        there.length === rows.length &&
        rows.every((x) =>
          there.some((o) => o.trade === x.trade && o.workers === x.workers),
        );
    // The Site Engineer may have written the same day on the page of Subcontracts.
    if (firm && !same) writeDay(deps, actor, g, firm, p.day, rows);
  }
});
