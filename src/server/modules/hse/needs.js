// Which permits a work needs, in one place: its approved HIRA, how high or how deep it is,
// and its machines. The hard gate, the JSA, the list of the next days and the form of a
// permit ask permitNeeds and nothing else.
import { permitCodes } from "../../../shared/hse.js";
import { liftingMachines } from "./checks.js";
import { typeOf } from "./permitTypes.js";
// The approved HIRA of a piece of work: one that names its activity first, then the one
// of the nearest WBS code above it. A HIRA of other activities does not count.
export function hiraOf(g, { activityId, wbsCode }) {
  const wbs =
    wbsCode ??
    (activityId ? g.s.find("plan_activities", activityId)?.wbs_code : null) ??
    "";
  return (
    g.s.one(
      `SELECT * FROM hse_hira WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL
         AND (EXISTS (SELECT 1 FROM json_each(activities_json) WHERE value=?) OR (activity_id IS NULL AND (wbs_code=? OR substr(?,1,length(wbs_code)+1)=wbs_code||'.')))
       ORDER BY activity_id IS NULL,length(wbs_code) DESC,reference LIMIT 1`,
      g.s.c,
      g.projectId,
      activityId ?? "",
      wbs,
      wbs,
    ) ?? null
  );
}
const metres = (milli) => (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
// The machines among these that lift: marked so in Plant, or of a type with a load test.
const lifting = (g, ids) => (ids.length ? liftingMachines(g).filter((m) => ids.includes(m.id)) : []);
// why: [{ code, by: HIRA | HEIGHT | DEPTH | MACHINE, value }], each permit type once.
// A work item brings its height, depth and machines; `item` spares the second reading.
export function permitNeeds(g, { item, ...work }) {
  const thing = item ?? (work.workItemId ? g.s.find("site_work_items", work.workItemId) : null),
    of = {
      activityId: work.activityId ?? thing?.activity_id,
      wbsCode: work.wbsCode ?? thing?.wbs_code,
    },
    hira = hiraOf(g, of),
    machines = [...new Set([...(work.machineIds ?? []), ...JSON.parse(thing?.machine_ids_json ?? "[]")])],
    over = (milli, code) => milli > 0 && milli >= (typeOf(g, code)?.from_milli ?? 0),
    why = [
      ...(hira ? JSON.parse(hira.permit_types_json) : []).map((code) => ({ code, by: "HIRA", value: hira.reference })),
      over(thing?.height_milli, "WAH") && { code: "WAH", by: "HEIGHT", value: metres(thing.height_milli) + " m" },
      over(thing?.depth_milli, "EXC") && { code: "EXC", by: "DEPTH", value: metres(thing.depth_milli) + " m" },
      ...lifting(g, machines).map((m) => ({ code: "LFT", by: "MACHINE", value: m.tag + " · " + m.name })),
    ].filter(Boolean),
    types = Object.keys(permitCodes).filter((code) => why.some((x) => x.code === code));
  return {
    hiraId: hira?.id ?? null,
    hira: hira?.reference ?? null,
    hiraRow: hira,
    types,
    why: types.map((code) => why.find((x) => x.code === code && x.by !== "HIRA") ?? why.find((x) => x.code === code)),
  };
}
