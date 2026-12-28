import { say } from "../../../shared/words/say.js";
import { revLabel, openRevision } from "../../platform/revision/labels.js";
export { revLabel, openRevision };
export const reasonFrom = (text) => text.split(":")[0].trim();
export function revisionAction(d, word = (key, values = {}) => say("en", key, values)) {
  const open = openRevision(d.versions);
  return open
    ? word("Continue {revision}", { revision: revLabel(open) })
    : d.waitingChange
      ? word("Finish {change} first", { change: d.waitingChange })
      : word("Revise budget");
}
