import { loadConfig } from "../../src/server/platform/config/index.js";
import { createChange } from "../../src/server/modules/fin/changes.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { acceptConflict } from "../../src/server/modules/fin/sod.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { changeType } from "../../src/shared/finance.js";
import { protocolLimitKind } from "../../src/shared/finProtocol.js";
import { approveInDemo } from "./approve.js";
// The approval protocol of Accounts in the demo: the dated limits of the CFO,
// asked by Naveen K and approved by Lakshmi V and Suresh B, and the written
// acceptance of Ravi S that one Accounts Manager makes and checks payments.
// The other conflict of the demo stays open. It runs once, through the services.
const limits = {
  "FIN_VOUCHER:CFO": 50000000,
  "FIN_AP_DIRECT:CFO": 20000000,
  "FIN_CLIENT_CREDIT:CFO": 50000000,
};
export function seedProtocol(db, config = loadConfig(process.env)) {
  return atomic(db, () => {
    let at = "2026-12-18T06:30:00Z";
    const deps = withFinance({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_protocol_limits WHERE company_id=? LIMIT 1", s.c))
      return 0;
    const change = createChange(
      deps,
      person("naveen.k"),
      {
        title: "The limits of the CFO in the approval protocol",
        reason: "Limits of the approval protocol of Accounts, from 18 Dec 2026",
        items: Object.entries(limits).map(([key, amountPaise]) => ({
          kind: protocolLimitKind,
          key,
          values: { amountPaise, effectiveFrom: "2026-12-18", state: "ACTIVE" },
        })),
      },
      "demo-FMC-protocol-limits",
    );
    for (const who of ["lakshmi.v", "suresh.b"])
      approveInDemo(
        deps,
        person(who),
        { docType: changeType, docId: change.id },
        "Checked",
        "demo-protocol-" + who,
      );
    at = "2026-12-18T07:00:00Z";
    acceptConflict(deps, person("ravi.s"), {
      userId: "CLS:lakshmi.v",
      pair: "PAYMENT",
      reason: "The company has one Accounts Manager. The ERP stops the same person on the same run",
    });
    return count() - before;
  });
}
