import { can } from "../../platform/authz/index.js";
import {
  companyPaper,
  filedUnder,
  sendPaper,
} from "../../platform/workflow/companyPapers.js";
import {
  profileKinds,
  profileType,
  rateView,
} from "../../../shared/rateSchedules.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { rateRight } from "./books.js";
import { rateGate } from "./rates.js";
// Overheads, contractor's profit and every other percentage of a tender. A
// costing reads a released profile; no percentage is written in the program.
// Percentages are in thousandths of a per cent. A line works on the direct cost
// or on the running total of the lines before it.
const edit = "est.settings.edit",
  open = ["DRAFT", "SUBMITTED", "RETURNED"];
const linesOf = (s, id) =>
  s.all(
    "SELECT kind,name,basis,pct_milli,note FROM ra_ohp_lines WHERE company_id=? AND profile_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
// The version in force, with its lines, or null.
export function releasedProfile(s, code) {
  const row = s.one(
    "SELECT * FROM ra_ohp_profiles WHERE company_id=? AND code=? AND state='APPROVED' AND deleted_at IS NULL",
    s.c,
    code,
  );
  return row ? { ...row, lines: linesOf(s, row.id) } : null;
}
export function saveProfile(deps, a, b) {
  const s = rateRight(deps, a, edit);
  check(
    /^[A-Z]{2,6}-\d{2,4}$/.test(b?.code ?? "") &&
      [b.name, b.usedFor, b.reason].every((v) => valid(v) && v.length <= 200) &&
      (!b.sourceNote || (valid(b.sourceNote) && b.sourceNote.length <= 200)),
    422,
    "Check the code, the name and the reason of the profile",
  );
  check(
    Array.isArray(b.lines) &&
      b.lines.length > 0 &&
      b.lines.length <= 40 &&
      b.lines.every(
        (l) =>
          Object.hasOwn(profileKinds, l?.kind ?? "") &&
          valid(l.name) &&
          l.name.length <= 80 &&
          ["DIRECT", "RUNNING"].includes(l.basis) &&
          Number.isSafeInteger(l.pctMilli) &&
          l.pctMilli >= 0 &&
          l.pctMilli <= 100000,
      ),
    422,
    "Check the lines of the profile",
  );
  return atomic(deps.db, () => {
    const versions = s.all(
      "SELECT * FROM ra_ohp_profiles WHERE company_id=? AND code=? ORDER BY revision DESC",
      s.c,
      b.code,
    );
    check(
      !versions.some((v) => open.includes(v.state) && !v.deleted_at),
      409,
      "A version of this profile is open",
    );
    const id = s.save("ra_ohp_profiles", {
      code: b.code,
      revision: (versions[0]?.revision ?? 0) + 1,
      name: b.name.trim(),
      used_for: b.usedFor.trim(),
      reason: b.reason.trim(),
      source_note: b.sourceNote?.trim() || null,
      filed_under: filedUnder(s),
      state: "DRAFT",
    });
    b.lines.forEach((l, i) =>
      s.save("ra_ohp_lines", {
        profile_id: id,
        position: i + 1,
        kind: l.kind,
        name: l.name.trim(),
        basis: l.basis,
        pct_milli: l.pctMilli,
        note: l.note || null,
      }),
    );
    return { id };
  });
}
export function submitProfile(deps, a, id, key) {
  const s = rateRight(deps, a, edit),
    row = s.find("ra_ohp_profiles", id);
  check(row, 404, "Profile unavailable");
  return sendPaper(
    deps,
    a,
    {
      type: profileType,
      id,
      docNo: row.code + " v" + row.revision,
      projectId: row.filed_under,
    },
    key,
  );
}
export const profileResolver = (deps) =>
  companyPaper(deps, {
    type: profileType,
    table: "ra_ohp_profiles",
    canView: (a) => rateGate(deps, a.companyId) && can(a, rateView),
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find("ra_ohp_profiles", d.doc_id);
      return {
        profile: [r.code, r.revision, r.name, r.used_for, r.reason],
        lines: linesOf(s, r.id).map(Object.values),
      };
    },
    onApproved(s, row) {
      const old = releasedProfile(s, row.code);
      if (old)
        s.save(
          "ra_ohp_profiles",
          { state: "SUPERSEDED" },
          s.find("ra_ohp_profiles", old.id),
        );
      return { released_on: today(deps) };
    },
  });
