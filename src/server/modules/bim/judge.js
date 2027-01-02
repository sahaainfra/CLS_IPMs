// What the reading of a file means for its version: the lines of the requirements sheet
// that the file itself can answer, and what the designer should send better. The other
// lines of the sheet (levels, one material, steel) stay with a person.
import { markRequirement, notNeeded, sheetOn } from "./requirements.js";
const same = (x) => x.trim().toLowerCase().replace(/\s+/g, " ");
const share = (n, all) => `${n.toLocaleString("en-IN")} / ${all.toLocaleString("en-IN")}`;
/** The report of the version before this one, and how many elements are the same. */
function before(g, version) {
  const old = g.s.one(
    `SELECT v.id,v.version_no no FROM bim_model_versions v JOIN bim_version_reports r ON r.version_id=v.id AND r.deleted_at IS NULL
     WHERE v.company_id=? AND v.model_id=? AND v.version_no<? AND v.deleted_at IS NULL ORDER BY v.version_no DESC LIMIT 1`,
    g.s.c,
    version.model_id,
    version.version_no,
  );
  if (!old) return null;
  const { n } = g.s.one(
    `SELECT count(*) n FROM bim_elements a JOIN bim_elements b ON b.version_id=? AND b.guid=a.guid AND b.deleted_at IS NULL WHERE a.version_id=? AND a.deleted_at IS NULL`,
    old.id,
    version.id,
  );
  return { versionNo: old.no, same: n };
}
export function judge(g, version, found) {
  const all = found.elements,
    places = g.s.all("SELECT name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL", g.s.c, g.projectId),
    known = new Set(places.map((p) => same(p.name))),
    strange = [...new Set(found.storeys.filter((n) => !known.has(same(n))))],
    last = before(g, version),
    marks = [
      ["SCHEMA", /^IFC(4|2X3)/.test(found.schema ?? ""), found.schema],
      ["QUANTITIES", found.stated === all, share(found.stated, all)],
      ["STOREYS", found.onStorey === all && found.storeys.length > 0 && !strange.length, strange.join(", ").slice(0, 300) || share(found.onStorey, all)],
      ["TAGS", found.tagged === all, share(found.tagged, all)],
      ["PROPERTIES", found.described === all, share(found.described, all)],
      // Codes only where the designer agreed: without any the line stays with a person.
      ...(found.coded ? [["BOQ_CODES", found.coded === all, share(found.coded, all)]] : []),
      ["SAME_GUID", !found.repeatedCount && (!last || last.same > 0), last ? share(last.same, all) : null],
      ["ONE_FILE", found.buildings.length < 2, null],
    ].map(([code, done, note]) => ({ code, state: done ? "DONE" : "NOT_DONE", note })),
    asked = sheetOn(g.s);
  if (asked) for (const m of marks) markRequirement(g, version, m.code, m.state, m.note);
  const free = asked ? notNeeded(g) : [],
    wrong = asked && marks.some((m) => m.state === "NOT_DONE" && !free.includes(m.code));
  return { state: wrong ? "CHECK" : "READY", marks, strangeStoreys: strange, ourPlaces: places.map((p) => p.name), before: last };
}
