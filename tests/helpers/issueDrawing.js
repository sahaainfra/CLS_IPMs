// A new revision goes the whole way through the services: the file, the check,
// the approvals and the release of the Project Manager.
import { files } from "../../src/server/modules/core/files/service.js";
import { releaseRevision, submitForIssue } from "../../src/server/modules/engg/issue.js";
import { addRevision } from "../../src/server/modules/engg/register.js";
import { store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
const key = () => crypto.randomUUID();
// Answers the release as a call of its own, so that a test can wait before it.
export function approveRevision(deps, number, revision) {
  const { db } = deps,
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    who = (login) => s.person("CLS:" + login),
    maker = who("swathi.k"),
    drawing = db.prepare("SELECT * FROM engg_drawings WHERE drawing_no=?").get(number),
    pm = who(drawing.project_id === "LVR-A" ? "ramesh.p" : "venkat.s"),
    find = () =>
      db
        .prepare("SELECT * FROM engg_drawing_revisions WHERE drawing_id=? AND revision=?")
        .get(drawing.id, revision),
    id =
      find()?.id ??
      addRevision(deps, maker, { drawingId: drawing.id, revision, statusCode: "IFR", receivedOn: "2026-12-18" });
  if (!find().file_id) {
    // One real page: a replaced file is given out with a band on every page.
    const pdf = Buffer.from(
        "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] >>\nendobj\ntrailer\n<< /Size 4 /Root 1 0 R >>\n%%EOF\n",
      ),
      f = files(deps).generatedPdf(maker, { projectId: drawing.project_id, name: revision + ".pdf" }, pdf, key());
    files(deps).attach(maker, { entityType: "engg_drawing_revisions", entityId: id, fileId: f.id, kind: "DRAWING" }, key());
    s.save("engg_drawing_revisions", { file_id: f.id }, find());
  }
  if (find().state === "DRAFT") submitForIssue(deps, { actor: maker, params: { id } }, key());
  for (const person of [who("arvind.s"), pm]) {
    const flow = workflow(deps),
      { taskId } = flow.protocol(person, { docType: "ENGG_DRAWING_IFC", docId: id });
    flow.transition(person, taskId, "act", { action: "approve" }, key());
  }
  return () => releaseRevision(deps, { actor: pm, params: { id }, body: { scope: "PROJECT" } });
}
