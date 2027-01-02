import { login } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Dashboard comparisons use approved project scope", async () => {
  const get = await login("sravani.t");
  for (const module of ["pay", "mdm", "plant", "rmc", "est", "proj", "plan"])
    for (const projectId of ["LVR-A", "NH44-B"]) {
      const data = await get(
        "bud/compare?module=" + module + "&projectId=" + projectId,
      );
      assert.ok(
        data.rows.every(
          (r) =>
            r.projectId === projectId &&
            r.balance === r.budget - r.committed - r.actual,
        ),
      );
      // The orders placed before the ERP, the purchase and service orders and the indents without an order are committed.
      const orders = { "LVR-A": 14180010000 + 162400000 - 80649000 + 395520000 + 147290000, "NH44-B": 994980000 + 292608000 };
      // The Item Master compares materials. The load test of the bridge is a service.
      if (projectId === "NH44-B" && module !== "mdm") orders[projectId] += 48000000;
      // The open value of the work orders placed before the ERP is no material.
      if (module !== "mdm")
        orders[projectId] += projectId === "LVR-A" ? 527730000 : 361230000;
      assert.equal(
        data.rows.reduce((n, r) => n + r.committed, 0),
        ["mdm", "est", "proj", "plan"].includes(module) ? orders[projectId] : 0,
        module,
      );
      // Two loads of 20 mm aggregate were received.
      assert.equal(
        data.rows.reduce((n, r) => n + r.actual, 0),
        projectId === "LVR-A" && ["mdm", "est", "proj", "plan"].includes(module)
          // The first aid of a closed incident of the demo (ERP-123) is no material.
          ? 80649000 + (module === "mdm" ? 0 : 45000)
          : 0,
        module,
      );
    }
  await (
    await login("ramesh.p")
  )("bud/compare?module=proj&projectId=NH44-B", "GET", undefined, 403);
});

test("Lakeview concrete costs reconcile across Estimate, Budget and the ledger", async () => {
  const est = await login("lakshmi.k"),
    bud = await login("sravani.t");
  const scope = "?projectId=LVR-A",
    wbs = "LVR-A.03.004";
  const rev = (await est("est/estimates" + scope)).rows.find(
    (r) => r.code === "EST-0012" && r.revision === 3,
  );
  const boq = await est("est/estimates/" + rev.id + "/items" + scope);
  const slab = boq.sections.flatMap((r) => r.items).find((r) => r.wbs === wbs);
  const cost = Math.round((slab.quantity * slab.cost) / 1000);
  assert.equal(cost, 10875880800);
  // The placing by a subcontractor is budgeted beside the concrete.
  const placing = 838800000;
  assert.equal(
    (await bud("bud/budgets/BUD-0007/views?by=wbs")).tree[wbs].cost,
    cost + placing,
  );
  assert.equal(
    (await bud("bud/ledger" + scope)).rows.find((r) => r.code === wbs).budget,
    cost + placing,
  );
  const site = await login("kiran.j");
  for (const module of ["pay", "mdm", "plant", "rmc", "est", "proj", "plan"])
    await site(
      "bud/compare" + scope + "&module=" + module,
      "GET",
      undefined,
      403,
    );
});
