import { check } from "../eng/validators.js";
import {
  inForce,
  keptOf,
  linesOf,
  ohpEnabled,
  projectProfile,
} from "../mdm/ohpProfiles.js";
import { today } from "../updates/store.js";
import { withChanges } from "../mdm/ohpMath.js";
// Analyses and estimates read their percentages from the released profile of
// overheads and profit, and keep its version. What was approved keeps its figures.
// Until a company releases its first profile, the older company setting counts.
export const profileOf = (g, project, day) =>
  ohpEnabled(g.deps, g.s.c) ? projectProfile(g.s, project, day) : null;
export const hasProfile = (g, day) =>
  ohpEnabled(g.deps, g.s.c) && inForce(g.s, day).length > 0;
// The versions that a person may choose: those in force, and the one kept.
export function profileChoices(g, day, kept) {
  if (!ohpEnabled(g.deps, g.s.c)) return [];
  const rows = inForce(g.s, day),
    own = kept && !rows.some((r) => r.id === kept.profileId);
  if (own) rows.push(g.s.find("ra_ohp_profiles", kept.profileId));
  return rows.map((r) => ({
    id: r.id,
    name: r.code + " v" + r.revision + " · " + r.name,
  }));
}
// What an analysis keeps: the version, and each percentage that differs from it
// with its reason.
export function profileFor(g, project, day, { id, prior, fresh, changes }) {
  const chosen = id || prior?.profileId,
    row = chosen
      ? g.s.find("ra_ohp_profiles", chosen)
      : fresh
        ? profileOf(g, project, day)
        : null;
  if (!chosen && !row) return null;
  check(
    row &&
      (chosen === prior?.profileId ||
        (ohpEnabled(g.deps, g.s.c) &&
          [day, today(g.deps)].some((d) =>
            inForce(g.s, d).some((r) => r.id === row.id),
          ))),
    422,
    "Choose a released profile",
  );
  const kept = keptOf({ ...row, lines: linesOf(g.s, row.id) });
  return { ...kept, lines: withChanges(kept.lines, changes) };
}
// The add-ons of an estimate that a profile gives.
export function costDefaults(profile) {
  const of = (kind) =>
    profile.lines.find((l) => l.kind === kind)?.pctMilli ?? 0;
  return {
    overhead: of("HEAD_OFFICE"),
    contingency: of("CONTINGENCY"),
    escalation: of("ESCALATION"),
    profit: of("PROFIT"),
  };
}
