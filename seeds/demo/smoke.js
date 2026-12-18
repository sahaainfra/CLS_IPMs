import { revisionDemo } from "../../src/server/modules/core/revisionDemo.js";
import { transaction } from "../../src/server/platform/db/index.js";
import { revisions } from "../../src/server/platform/revisions/index.js";
import { check } from "../../src/server/modules/eng/validators.js";

// A distinct estimate keeps the standard LVR-A revision history untouched.
export function smokeEstimate(deps, actor, key, baseline) {
  const { config, db } = deps;
  check(
    config.demo &&
      config.mode === "test" &&
      actor?.companyId === "CLS" &&
      actor.user === "kavitha.n",
    403,
  );
  const projectId = "LVR-A",
    entityType = "TEST_REVISION",
    entityKey = "LVR-A-SMOKE";
  const recordId = entityKey + (baseline ? "-0" : "-1");
  const input = { entityType, entityKey, recordId, projectId };
  const amount = baseline ? 12500000 : 14500000;
  return transaction(db, () => {
    revisionDemo(deps).create(actor, recordId, {
      projectId,
      amount,
      lines: [{ lineKey: "WBS-01", name: "Earthwork", amount }],
    });
    const service = revisions(deps);
    return baseline
      ? service.submitBaseline(actor, input, key)
      : service.openRevision(
          actor,
          {
            ...input,
            reasonType: "RATE_CHANGE",
            reason: "Reprice earthwork after survey",
          },
          key,
        );
  });
}
export const photoFacts = {
  projectId: "LVR-A",
  lat: 18000000,
  lng: 79000000,
  accuracy_m: 12,
  purpose: "PROGRESS",
  site_id: "east",
};
