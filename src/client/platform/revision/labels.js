export function revLabel(version) {
  return (
    "Rev " +
    (typeof version === "number"
      ? version - 1
      : (version.baseline_no ?? version.revision ?? version.versionNo - 1))
  );
}
export const openRevision = (rows) =>
  rows.find((r) => ["DRAFT", "RETURNED", "SUBMITTED"].includes(r.state));
export function bannerText({ live, open }) {
  const current = live && revLabel(live);
  if (open?.state === "SUBMITTED") {
    const waiting = revLabel(open) + " (" + open.kindLabel + ")";
    return (
      (current
        ? current + " is in force until " + waiting + " is approved"
        : waiting + " submitted") +
      " · waiting with " +
      (open.waiting || "reviewer")
    );
  }
  if (!live) return "No baseline in force";
  const since = new Date(live.since).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  return (
    "Baseline " + current + " in force since " + since + " · " + live.kindLabel
  );
}
