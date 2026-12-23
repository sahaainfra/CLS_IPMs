import { login } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Dashboard comparisons use approved project scope", async () => {
  const get = await login("sravani.t");
  for (const module of ["pay", "mdm", "plant", "rmc", "est", "proj"])
    for (const projectId of ["LVR-A", "NH44-B"]) {
      const data = await get(
        "bud/compare?module=" + module + "&projectId=" + projectId,
      );
      assert.ok(
        data.rows.every(
          (r) =>
            r.projectId === projectId &&
            r.committed === 0 &&
            r.actual === 0 &&
            r.balance === r.budget,
        ),
      );
    }
  await (
    await login("ramesh.p")
  )("bud/compare?module=proj&projectId=NH44-B", "GET", undefined, 403);
});
