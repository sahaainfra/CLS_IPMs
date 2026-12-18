import { identity } from "../../src/server/platform/authz/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
export function seedWorkflow(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const actor = (login) =>
    identity(
      db,
      db
        .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
        .get(login),
    );
  const service = workflow({ db, config });
  const maker = actor("kavitha.n");
  for (const [projectId, pm] of [
    ["LVR-A", "ramesh.p"],
    ["NH44-B", "venkat.s"],
  ]) {
    const docId = projectId + "-001";
    if (
      db
        .prepare(
          "SELECT id FROM wf_instances WHERE company_id='CLS' AND doc_type='TEST_DOC' AND doc_id=?",
        )
        .get(docId)
    )
      continue;
    const first = service.submit(
      maker,
      {
        docType: "TEST_DOC",
        docId,
        projectId,
        docNo: "REQ-" + docId,
        amount: 12500000,
      },
      docId,
    );
    const second = service.transition(
      actor(pm),
      first.taskId,
      "act",
      { action: "approve" },
      docId + "-pm",
    );
    service.transition(
      actor("lakshmi.v"),
      second.taskId,
      "act",
      { action: "return", comment: "Please attach the revised cost estimate." },
      docId + "-fin",
    );
    service.transition(
      maker,
      first.instanceId,
      "resubmit",
      {},
      docId + "-again",
    );
  }
}
