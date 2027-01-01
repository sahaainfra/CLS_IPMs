import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { digest } from "../../src/server/platform/auth/crypto.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import { withMdm } from "../../src/server/modules/mdm/service.js";
import { withPlant } from "../../src/server/modules/plant/index.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import { createBill, submitBill } from "../../src/server/modules/fin/ap.js";
import { enterCash, payByBank } from "../../src/server/modules/fin/cashLimit.js";
import { createChange } from "../../src/server/modules/fin/changes.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { sealNumber } from "../../src/server/modules/fin/kinds.js";
import { markCritical } from "../../src/server/modules/fin/payments.js";
import {
  changeLine,
  clearLine,
  propose,
  releaseRun,
  submitRun,
} from "../../src/server/modules/fin/paymentRuns.js";
import { saveBank } from "../../src/server/modules/mdm/partnerMaster.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { changeType } from "../../src/shared/finance.js";
import { billEntity } from "../../src/shared/payables.js";
import { caseKind, limitKind, runType } from "../../src/shared/payments.js";
// Payments of the demo on 18 Dec 2026, through the services. The limits stand
// in the master by a change request. The account numbers are invented. Bills of
// the head office without an order carry the story, because the demo has no
// steel order of crores. Nothing here pays anybody.
const picture = readFileSync(new URL("./challan.png", import.meta.url));
// Demo limits. The Accounts Manager confirms the real ones with the tax adviser.
const limits = {
  CASH_PAYMENT: 1000000,
  CASH_TRANSPORT: 3500000,
  CASH_RECEIPT: 20000000,
  BAND_CFO: 100000000,
  BAND_DIR: 1000000000,
};
const cases = {
  BANK_CLOSED: "The banks were closed on that day for a holiday or a strike",
  NO_BANK: "The place of the payment has no bank",
};
const accounts = {
  SKA: ["Sai Krishna Aggregates", "000000118801"],
  DTT: ["Deccan TMT Traders", "000000118802"],
  RSS: ["Rayalaseema Steel Stockists", "000000118803"],
  SVT: ["Sri Venkateswara Testing Services", "000000118804"],
  KEH: ["Kurnool Equipment Hire", "000000118805"],
};
export function seedPayments(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-18T05:55:00Z";
    const deps = [
        withFinance,
        withPlant,
        withMdm,
        withBudget,
        withProc,
        withInv,
        withCtr,
      ].reduceRight((d, add) => add(d), {
        db,
        config,
        clock: () => Date.parse(at),
      }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_pay_runs WHERE company_id=? LIMIT 1", s.c))
      return 0;
    const naveen = person("naveen.k"),
      lakshmi = person("lakshmi.v"),
      suresh = person("suresh.b"),
      ravi = person("ravi.s"),
      ramya = person("ramya.k"),
      flow = workflow(deps);
    let n = 0;
    // The code of the approval is given by the seed itself, in a session of its
    // own. Nobody can use that session.
    function approve(who, docType, docId, code = false) {
      const { taskId } = flow.protocol(who, { docType, docId }),
        session = code ? "demo-seed" : undefined;
      if (code)
        store(deps, who).save("wf_factor_checks", {
          task_id: taskId,
          session_ref: digest(session),
          passed: 1,
        });
      flow.transition(who, taskId, "act", { action: "approve", comment: "Checked" }, "demo-payments-" + ++n, session);
    }
    const change = createChange(
      deps,
      naveen,
      {
        title: "The limits of payments and of cash",
        reason: "The bands of approval and the limits on cash, from 1 Apr 2026",
        items: [
          ...Object.entries(limits).map(([key, amountPaise]) => ({
            kind: limitKind,
            key,
            values: { amountPaise, effectiveFrom: "2026-04-01", state: "ACTIVE" },
          })),
          ...Object.entries(cases).map(([key, name]) => ({
            kind: caseKind,
            key,
            values: { name, state: "ACTIVE" },
          })),
        ],
      },
      "demo-FMC-pay-limits",
    );
    approve(lakshmi, changeType, change.id);
    approve(suresh, changeType, change.id);
    // The accounts that the suppliers gave in November, checked with the bank.
    at = "2026-11-05T05:30:00Z";
    for (const [code, [holder, number]] of Object.entries(accounts))
      saveBank(
        { s: store(deps, lakshmi), deps, actor: lakshmi },
        code,
        {
          action: "ADD",
          primary: true,
          holder,
          ifsc: "HDFC0DEMO01",
          bank: "HDFC Bank",
          branch: "Hyderabad main",
          type: "CURRENT",
          sealed: sealNumber(deps, number),
          last4: number.slice(-4),
          check: { state: "NAME_MATCHES", name: holder, by: lakshmi.userId, on: "2026-11-05" },
        },
        { reference: "Bank letter of Nov 2026", day: "2026-11-05", projectId: "LVR-A", source: "ACCOUNTS" },
      );
    // A bill of the head office: entered, photographed, sent and approved.
    at = "2026-12-18T06:00:00Z";
    function bill(supplier, invoiceNo, invoiceDate, description, amountPaise, dueOn) {
      const b = createBill(
          deps,
          naveen,
          {
            projectId: "LVR-A",
            kind: "DIRECT",
            supplier,
            invoiceNo,
            invoiceDate,
            dueOn,
            expenseHead: "SITE",
            place: "HO",
            department: "Procurement",
            tdsCode: "",
            lines: [{ description, costCode: "HOH-ADMIN", amountPaise }],
            totalPaise: amountPaise,
          },
          "demo-pay-" + invoiceNo,
        ),
        service = files(deps),
        f = service.generatedSitePhoto(
          naveen,
          { projectId: "LVR-A", name: "invoice.png", purpose: "OTHER" },
          picture,
          "demo-pay-photo-" + invoiceNo,
        );
      service.attach(
        naveen,
        {
          entityType: billEntity,
          entityId: b.id,
          fileId: f.id,
          kind: "PROOF",
          caption: invoiceNo,
          purpose: "OTHER",
        },
        "demo-pay-attach-" + invoiceNo,
      );
      submitBill(deps, naveen, b.id, "demo-pay-send-" + invoiceNo);
      for (const who of [ravi, lakshmi, suresh]) approve(who, b.docType, b.id);
      return b;
    }
    bill("TILES", "SBT/077", "2026-11-20", "Tiles for the sample flat of the head office", 4800000, "2026-12-15");
    bill("DTT", "DTT/PD/26", "2026-11-28", "Price difference of steel, April to October 2026", 125000000, "2026-12-27");
    bill("RSS", "RSS/OCT/3", "2026-11-18", "Loading and cutting charges of October", 6430000, "2026-12-18");
    bill("SVT", "SVT/CT/112", "2026-12-02", "Cube tests of November", 12600000, "2026-12-17");
    bill("PILING", "KP/MOB/1", "2026-12-04", "Shifting of the rig between two sites", 3846500, "2026-12-19");
    // A small run is paid: Naveen K made it, Lakshmi V approved it, and Suresh B
    // released it. The steel, cubes and loading wait for the run of 19 Dec.
    const main = s.one(
        "SELECT id FROM fin_bank_accounts WHERE company_id=? AND is_main=1 AND deleted_at IS NULL",
        s.c,
      ).id,
      first = propose(
        deps,
        naveen,
        { payOn: "2026-12-18", limitPaise: 5000000, projectId: "all", bankAccountId: main },
        "demo-PRP-1",
      );
    submitRun(deps, naveen, first.id, "demo-PRP-1-send");
    at = "2026-12-18T06:10:00Z";
    approve(lakshmi, runType, first.id, true);
    at = "2026-12-18T06:15:00Z";
    const paid = releaseRun(deps, suresh, first.id);
    clearLine(deps, naveen, paid.lines[0].id, { reference: "DEMOUTR0000118", day: "2026-12-18" });
    // The run of 19 Dec: MSME first, then the steel that slab 14 waits for.
    at = "2026-12-18T06:20:00Z";
    markCritical(deps, naveen, {
      projectId: "LVR-A",
      partnerCode: "DTT",
      reason: "Steel for slab 14, the next lorry waits for this payment",
      endsOn: "2026-12-31",
    });
    const run = propose(
        deps,
        naveen,
        { payOn: "2026-12-19", limitPaise: 250000000, projectId: "all", bankAccountId: main },
        "demo-PRP-2",
      ),
      steel = run.lines.find((l) => l.partnerCode === "DTT");
    changeLine(deps, naveen, run.id, steel.id, {
      amountPaise: 90000000,
      about: "Part, steel for slab 14",
    });
    submitRun(deps, naveen, run.id, "demo-PRP-2-send");
    at = "2026-12-18T06:25:00Z";
    approve(lakshmi, runType, run.id, true);
    // The cement came in after the proposal.
    at = "2026-12-18T06:28:00Z";
    bill("GCA", "GCA/FR/41", "2026-11-25", "Freight of cement, November", 4218500, "2026-12-10");
    // Cash of the site on 17 Dec.
    at = "2026-12-17T08:30:00Z";
    const cash = (payee, amountPaise, purpose, more = {}) =>
      enterCash(
        deps,
        ramya,
        {
          projectId: "LVR-A",
          kind: "IMPREST",
          day: "2026-12-17",
          imprestNo: "IMP-0031",
          payee,
          purpose,
          amountPaise,
          ...more,
        },
        "demo-cash-" + ++n,
      );
    cash("Site canteen", 240000, "Tea and water for the night pour");
    const gang = cash("Mallesh (labour gang)", 1450000, "Shifting of material, gang of eight", {
      kind: "WAGES",
    });
    payByBank(deps, ramya, gang.id);
    cash("Yadaiah", 980000, "Hire of a tractor for two days", { phone: "9000000031" });
    cash("Yadaiah", 470000, "Hire of a tractor, the rest", { phone: "9000000031" });
    at = "2026-12-18T06:30:00Z";
    postWaiting(deps, { companyId: "CLS", userId: "system" });
    return count() - before;
  });
}
