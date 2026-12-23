export function revLabel(version) {
  return (
    "Rev " +
    (typeof version === "number"
      ? version - 1
      : (version.revision ?? version.versionNo - 1))
  );
}
export const reasonFrom = (text) => text.split(":")[0].trim();
export const openRevision = (rows) =>
  rows.find((r) => ["DRAFT", "RETURNED", "SUBMITTED"].includes(r.state));
export function revisionAction(d) {
  const open = openRevision(d.versions);
  return open
    ? "Continue " + revLabel(open)
    : d.waitingChange
      ? "Finish " + d.waitingChange + " first"
      : "Revise budget";
}
