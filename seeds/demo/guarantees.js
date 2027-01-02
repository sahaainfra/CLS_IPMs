// Guarantees and EMD (ERP-171): the limit that SBI sanctioned, and the earnest money of a
// bid from before the ERP that was not won and did not come back yet, and the guarantee of
// Bhavani Constructions on an order from before the ERP. Every other guarantee
// of the demo comes from its own module and takes its number here by itself.
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { guaranteeAction } from "../../src/server/modules/ctr/guarantees.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { completeGuarantees, moneyTable, table } from "../../src/server/modules/fin/guarantees/register.js";
import { enterGuarantee, enterLimit } from "../../src/server/modules/fin/guarantees/pages.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { moneyType } from "../../src/shared/finGuarantees.js";
const paper = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
const allowed = (config) => {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
};
export function seedGuaranteeNumbers(db, config) {
  allowed(config);
  const before = db.prepare("SELECT total_changes() n").get().n;
  completeGuarantees({ db, config });
  return db.prepare("SELECT total_changes() n").get().n - before;
}
export function seedGuarantees(db, config = loadConfig(process.env)) {
  allowed(config);
  return atomic(db, () => {
    let at = "2026-04-01T05:30:00Z";
    const deps = withFinance({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_guarantee_limits WHERE company_id=? LIMIT 1", s.c)) return 0;
    enterLimit(deps, person("suresh.b"), { bank: "SBI", names: ["State Bank of India"], limitPaise: 300000000 * 100, from: "2026-04-01", sanction: "SBI/CB/HYD/2026/118" }, "demo-limit-sbi");
    at = "2026-10-12T06:00:00Z";
    const naveen = person("naveen.k"),
      project = s.one("SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code LIMIT 1", s.c).code,
      file = files(deps).generatedPdf(naveen, { projectId: project, name: "demand-draft.pdf" }, paper, "demo-emd-paper"),
      account = s.one("SELECT id FROM fin_bank_accounts WHERE company_id=? AND is_main=1 AND deleted_at IS NULL", s.c),
      { id } = enterGuarantee(
        deps,
        naveen,
        {
          holder: "OTHER",
          direction: "GIVEN",
          kind: "EMD",
          form: "DEMAND_DRAFT",
          party: "PTC Shivpuri",
          about: "PTC Shivpuri, sandbox bid",
          nitNo: "33/EEPCD/BPL/26-27",
          number: "DD-004418",
          amountPaise: 8865700 * 100,
          issuedOn: "2026-10-12",
          bankAccountId: account.id,
          bankRef: "DD-004418",
          fileId: file.id,
          overReason: "The bid was not won",
        },
        "demo-emd-shivpuri",
      ),
      row = s.find(table, id);
    // Number 4 of the year stands free in the demo: Tenders drew it on 1 April.
    s.save(table, { number: "EMD-0004" }, row);
    const entry = s.one(`SELECT id FROM ${moneyTable} WHERE guarantee_id=?`, id);
    for (const [who, time] of [
      ["lakshmi.v", "2026-10-12T07:00:00Z"],
      ["suresh.b", "2026-10-12T08:00:00Z"],
    ]) {
      at = time;
      const f = workflow(deps),
        { taskId } = f.protocol(person(who), { docType: moneyType, docId: entry.id });
      f.transition(person(who), taskId, "act", { action: "approve", comment: "Checked" }, "demo-emd-" + who);
    }
    // The guarantee of the advance of Bhavani Constructions, on the order from before the ERP.
    at = "2026-12-01T06:00:00Z";
    const order = s.one("SELECT * FROM ctr_work_orders WHERE company_id=? AND reference='WOP-0001' AND deleted_at IS NULL", s.c);
    if (!s.one("SELECT 1 FROM ctr_sub_guarantees WHERE work_order_id=? AND last_four='4471'", order.id)) {
      const copy = files(deps).generatedPdf(naveen, { projectId: order.project_id, name: "guarantee.pdf" }, paper, "demo-bhavani-paper"),
        made = enterGuarantee(
          deps,
          naveen,
          { holder: "SUBCONTRACTOR", direction: "RECEIVED", kind: "ADVANCE", projectId: order.project_id, workOrderId: order.id, bank: "State Bank of India", number: "BG-26-4471", amountPaise: order.advance_paid_paise, validTo: order.guarantee_to, fileId: copy.id },
          "demo-bhavani-guarantee",
        ),
        bg = s.find("ctr_sub_guarantees", s.find(table, made.id).source_id);
      guaranteeAction(deps, { actor: person("lakshmi.v"), params: { id: bg.id }, body: { version: bg.version, action: "CHECK" } });
    }
    at = "2026-12-18T06:50:00Z";
    postWaiting(deps, { companyId: "CLS", userId: "system" });
    return count() - before;
  });
}
