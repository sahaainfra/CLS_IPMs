// After a lost-time injury or a fatality the work at the place stands still: no permit is
// asked for, issued, extended or taken up again there, and the gate passes none, until the
// Safety Manager lifts the stop after the first investigation. No option switches it off.
import { lostTimeKinds } from "../../../shared/hseIncidents.js";
const kinds = JSON.stringify(lostTimeKinds);
export const stopAt = (g, locationKey) =>
  g.s.one(
    "SELECT id,reference,cause FROM hse_incidents WHERE company_id=? AND project_id=? AND location_key=? AND kind IN (SELECT value FROM json_each(?)) AND lifted_at IS NULL AND deleted_at IS NULL ORDER BY happened_at LIMIT 1",
    g.s.c,
    g.projectId,
    locationKey,
    kinds,
  ) ?? null;
export const stopWords = (x) => `Work stands still here after ${x.reference}. The Safety Manager lifts the stop`;
