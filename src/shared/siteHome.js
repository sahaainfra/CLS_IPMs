// The Site work dashboard (ERP-091): its path, its words and the rules of the
// words that the server and the page share.
export const workHomePath = "/site/work",
  costView = "bud.ledger.view";
export const planWords = {
  AHEAD: "Ahead",
  ON_PLAN: "On plan",
  BEHIND: "Behind",
};
export const compareWays = [
  ["line", "By line"],
  ["activity", "By activity"],
  ["location", "By location"],
];
export const workChips = ["All", "Due today", "Overdue", "Blocked", "Waiting with me"];
// Done against what should be done by now, both as a share of the whole in basis
// points. Within the band of percentage points it is on plan.
export function planWord(doneBp, plannedBp, bandPct) {
  if (doneBp == null || plannedBp == null) return null;
  const apart = doneBp - plannedBp;
  return Math.abs(apart) <= bandPct * 100
    ? "ON_PLAN"
    : apart > 0
      ? "AHEAD"
      : "BEHIND";
}
