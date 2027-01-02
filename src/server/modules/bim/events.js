// What BIM tells the other modules. Every event is emitted inside the save that
// it belongs to and names the project, the model and the version.
import { defineEvent } from "../../platform/events/index.js";
const version = ["projectId", "modelId", "versionId", "versionNo"];
for (const [name, fields] of Object.entries({
  "version.added": version,
  "version.state_changed": [...version, "from", "state"],
  // The elements of the file are read. state: Ready to release or In check.
  "version.ready": [...version, "state", "elements"],
  "version.failed": [...version, "reason"],
  // supersedes: the version that was released before, or null.
  "version.released": [...version, "supersedes", "releasedAt"],
}))
  defineEvent("bim." + name, { module: "bim", fields });
export const versionFields = (v) => ({
  projectId: v.project_id,
  modelId: v.model_id,
  versionId: v.id,
  versionNo: v.version_no,
});
