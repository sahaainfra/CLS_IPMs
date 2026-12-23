import { revLabel, openRevision } from "../../platform/revision/labels.js";
export { revLabel, openRevision };
export const reasonFrom = (text) => text.split(":")[0].trim();
export function revisionAction(d) {
  const open = openRevision(d.versions);
  return open
    ? "Continue " + revLabel(open)
    : d.waitingChange
      ? "Finish " + d.waitingChange + " first"
      : "Revise budget";
}
