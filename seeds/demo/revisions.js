import { identity } from "../../src/server/platform/authz/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { revisions } from "../../src/server/platform/revisions/index.js";
import {
  revisionDemo,
  withDemoRevisions,
} from "../../src/server/modules/core/revisionDemo.js";
export function seedRevisions(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withDemoRevisions({ db, config });
  const { create } = revisionDemo(deps);
  const service = revisions(deps),
    protocol = workflow(deps);
  const actor = (login) =>
    identity(
      db,
      db
        .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
        .get(login),
    );
  const maker = actor("kavitha.n");
  for (const [projectId, pm] of [
    ["LVR-A", "ramesh.p"],
    ["NH44-B", "venkat.s"],
  ]) {
    const entityType = "TEST_REVISION",
      entityKey = projectId;
    if (service.history(maker, { entityType, entityKey }).length) continue;
    for (const n of [0, 1]) {
      const recordId = projectId + "-EST-" + n;
      const lines = n
        ? [
            { lineKey: "WBS-01", name: "Earthwork", amount: 14500000 },
            { lineKey: "WBS-03", name: "Reinforcement", amount: 6000000 },
          ]
        : [
            { lineKey: "WBS-01", name: "Earthwork", amount: 12500000 },
            { lineKey: "WBS-02", name: "Temporary works", amount: 3000000 },
          ];
      const amount = lines.reduce((sum, l) => sum + l.amount, 0);
      create(maker, recordId, { projectId, lines, amount });
      const input = { entityType, entityKey, projectId, recordId };
      let id;
      if (n === 0)
        id = service.submitBaseline(maker, input, recordId).instanceId;
      else {
        const r = service.openRevision(
          maker,
          {
            ...input,
            reasonType: "SCOPE_CHANGE",
            reason:
              "Update earthwork rates and replace temporary works with reinforcement.",
          },
          recordId,
        );
        id = service.submit(
          maker,
          r.id,
          recordId + "-submit",
        ).workflowInstanceId;
      }
      for (const login of n && projectId === "NH44-B"
        ? [pm]
        : [pm, "lakshmi.v", "mahesh.r"]) {
        const user = actor(login);
        protocol.transition(
          user,
          protocol.describe(user, id).taskId,
          "act",
          { action: "approve" },
          recordId + login,
        );
      }
    }
  }
}
