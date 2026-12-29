import { store } from "../../src/server/modules/updates/store.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { orderScope } from "../../src/server/modules/ctr/closureFacts.js";
import {
  startNoDues,
  submitNoDues,
} from "../../src/server/modules/ctr/noDues.js";
import { closureMake } from "../../src/shared/closure.js";
const at = (time) => Date.parse("2026-12-18T" + time + ":00.000Z");
// NDC-0001: Sri Ganga Earthworks, whose order was closed before the ERP.
// Stores, Plant, Safety and HR have answered; Quality and Finance have not.
export function seedClosure(deps) {
  const base = store(deps, { companyId: "CLS", userId: "seed" });
  const order = base.one(
    "SELECT id FROM ctr_work_orders WHERE company_id='CLS' AND reference='WOP-0003' AND deleted_at IS NULL",
  );
  if (
    !order ||
    base.one(
      "SELECT 1 FROM ctr_closures WHERE company_id='CLS' AND work_order_id=?",
      order.id,
    )
  )
    return;
  const on = (time) =>
      withCtr({ ...deps, deliver: () => {}, clock: () => at(time) }),
    person = (login) => base.person("CLS:" + login),
    maker = person("mounika.s");
  const id = startNoDues(
    orderScope(on("03:45"), maker, order.id, closureMake),
    "demo-no-dues",
    "NDC-0001",
  );
  submitNoDues(
    on("03:50"),
    { actor: maker, params: { id } },
    "demo-no-dues-submit",
  );
  for (const [login, time, comment] of [
    ["yadagiri.m", "04:05", ""],
    ["srinu.m", "04:20", ""],
    ["rafi.k", "04:35", ""],
    ["suresh.k", "05:00", "Labour dues, PF and ESI paid to June 2026"],
  ]) {
    const d = on(time),
      who = person(login),
      flow = workflow(d);
    flow.transition(
      who,
      flow.protocol(who, { docType: "CTR_NO_DUES", docId: id }).taskId,
      "act",
      { action: "approve", comment },
      "demo-no-dues-" + login,
    );
  }
}
