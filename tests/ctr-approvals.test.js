import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import {
  bridge,
  decide,
  inside,
  key,
  lake,
  moment,
  refuses,
  row,
} from "./helpers/receipts.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { files } from "../src/server/modules/core/files/service.js";
import {
  listSubApprovals,
  subApprovalRules,
} from "../src/server/modules/ctr/approvals.js";
import { acknowledge, dispute } from "../src/server/modules/ctr/debitAnswer.js";
import {
  getPaper,
  rtr,
  sad,
  submitPaper,
} from "../src/server/modules/ctr/financePapers.js";
import { scheduledDebitNotes } from "../src/server/modules/ctr/debitNotes.js";
import { ctrNeeds } from "../src/server/modules/ctr/home.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { sign } from "../src/server/modules/ctr/jmsSignature.js";
import { startReview } from "../src/server/modules/ctr/jmsReview.js";
import { context } from "../src/server/modules/ctr/measurements.js";
import { subMyDay } from "../src/server/modules/ctr/myDay.js";
import { limitsOf } from "../src/server/modules/ctr/protocol.js";
import { eligibility } from "../src/server/modules/ctr/registrationLife.js";
import { signPeople } from "../src/server/modules/ctr/protocolPrint.js";
import { ctrRoutes } from "../src/server/modules/ctr/routes.js";
import { chainContext } from "../src/server/modules/ctr/service.js";
import { myDay } from "../src/server/modules/ui/myDay.js";
import { store } from "../src/server/modules/updates/store.js";
import { applies } from "../src/server/platform/workflow/chains.js";
import { stepsOfChain } from "../src/server/platform/workflow/paperFacts.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { subPapers as papers } from "../src/shared/subApprovals.js";
const at = (time) => withCtr(moment(time)),
  now = at("2026-12-18T06:30:00Z"),
  s = store(now, actor("ramesh.p"));
seedMaterial(now);
const idOf = (docType, reference) =>
  docType === "CTR_WO_CHANGE"
    ? row(
        "SELECT r.id FROM ctr_wo_revisions r JOIN ctr_work_orders o ON o.id=r.work_order_id WHERE o.reference=? ORDER BY rev_no DESC",
        reference,
      ).id
    : docType === "CTR_SUB_REG"
      ? row("SELECT doc_id AS id FROM wf_instances WHERE doc_no=?", reference)
          .id
      : row(
          `SELECT id FROM ${papers[docType].entity} WHERE reference=? AND company_id='CLS'`,
          reference,
        ).id;
const read = (docType, reference, who = "mahesh.r", deps = now) =>
  workflow(deps).protocol(actor(who), {
    docType,
    docId: idOf(docType, reference),
  });
const dayOf = (time) =>
  time
    ? new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    : "";
// A step in short: who, what became of it, when, and why.
const steps = (p) =>
  p.steps.map((x) =>
    [
      x.kind,
      x.code,
      x.state,
      x.by ?? x.names?.join("/") ?? "",
      x.on ?? dayOf(x.at),
      x.reason ?? x.words ?? "",
    ].join("|"),
  );
const call = (method, path) =>
  ctrRoutes.find((r) => r[0] === method && r[1] === path)[3];
const stand = (id, role, from, to) =>
  db
    .prepare(
      "INSERT INTO wf_delegations(id,company_id,role,user_id,delegate_id,starts_at,ends_at,created_by,updated_by,created_at,updated_at) VALUES (?,'CLS',?,?,?,'2000','9999','test','test','2026','2026')",
    )
    .run(id, role, "CLS:" + from, "CLS:" + to);
const sendBack = (who, docType, reference, comment, deps = now) =>
  workflow(deps).transition(
    actor(who),
    read(docType, reference, who, deps).taskId,
    "act",
    { action: "return", comment },
    key(),
  );

test("every demo paper says who made it, who checked, who approved and what was skipped", () => {
  const expected = {
    "CTR_SUB_REG SCR-0005": [
      ["Sunil T", "2026-12-12"],
      "CHECK|STEWARD|APPROVED|Padma L|2026-12-13|",
      "CHECK|BANK|APPROVED|Gopal R|2026-12-13|",
      "CHECK|HRMGR|APPROVED|Suresh K|2026-12-15|",
      "APPROVE|PM|APPROVED|Ramesh P|2026-12-16|",
      "APPROVE|COMMGR|APPROVED|Anil M|2026-12-16|",
      "FINANCE|FIN|WAITING|Lakshmi V||",
      "APPROVE|DIR|SKIPPED|||Not class A",
    ],
    "CTR_WORK_CS CS-0024": [
      ["Anand K", "2026-12-10"],
      "CHECK|COMMGR|APPROVED|Anil M|2026-12-10|",
      "APPROVE|PROCMGR|APPROVED|Rajesh B|2026-12-10|",
      "APPROVE|PM|APPROVED|Venkat S|2026-12-10|",
      "FINANCE|FIN|APPROVED|Lakshmi V|2026-12-10|",
      "APPROVE|PD|APPROVED|Mahesh R|2026-12-10|",
      "APPROVE|DIR|SKIPPED|||below ₹5,00,00,000.00, no negative margin",
    ],
    "CTR_WO WO-0005": [
      ["Anand K", "2026-12-15"],
      "CHECK|COMMGR|APPROVED|Anil M|2026-12-15|",
      "APPROVE|PROCMGR|APPROVED|Rajesh B|2026-12-15|",
      "APPROVE|PM|APPROVED|Venkat S|2026-12-16|",
      "FINANCE|FIN|APPROVED|Lakshmi V|2026-12-17|",
      "APPROVE|PD|WAITING|Mahesh R||Beyond CS-0024 · Mobilisation advance · 10 %",
      "APPROVE|DIR|SKIPPED|||below ₹5,00,00,000.00, no negative margin",
    ],
    "CTR_WO_CHANGE WOP-0002": [
      ["Anand K", "2026-12-16"],
      "CHECK|COMMGR|APPROVED|Anil M|2026-12-16|",
      "APPROVE|PROCMGR|APPROVED|Rajesh B|2026-12-16|",
      "APPROVE|PM|APPROVED|Venkat S|2026-12-17|",
      "FINANCE|FIN|WAITING|Lakshmi V||",
      "APPROVE|PD|SKIPPED|||change below ₹25,00,000.00",
      "APPROVE|DIR|SKIPPED|||change below ₹5,00,00,000.00, no negative margin",
    ],
    "CTR_JMS JMS-0003": [
      ["Gopal K", "2026-12-18"],
      "CHECK|QS|PENDING|Mounika S||",
      "CHECK|PM|PENDING|Venkat S||",
    ],
    "CTR_JMS JMS-0001": [
      ["Kiran J", "2026-12-17"],
      "CHECK|QS|APPROVED|Pavan R|2026-12-18|",
      "CHECK|PM|APPROVED|Ramesh P|2026-12-18|Slab 13 RCC, 0.10 %",
    ],
    "CTR_SUB_BILL SRA-0001": [
      ["Pavan R", "2026-12-18"],
      "CHECK|SE|APPROVED|Kiran J|2026-12-18|",
      "CHECK|SACC|SKIPPED|||no Site Accountant on this project",
      "APPROVE|PM|APPROVED|Ramesh P|2026-12-18|",
      "FINANCE|FIN|WAITING|Lakshmi V||",
      "APPROVE|PD|SKIPPED|||below ₹25,00,000.00",
    ],
    "CTR_SUB_BILL SRA-0002": [
      ["Mounika S", "2026-12-15"],
      "CHECK|SE|APPROVED|Gopal K|2026-12-15|",
      "CHECK|SACC|SKIPPED|||no Site Accountant on this project",
      "APPROVE|PM|APPROVED|Venkat S|2026-12-16|",
      "FINANCE|FIN|APPROVED|Lakshmi V|2026-12-17|",
      "APPROVE|PD|SKIPPED|||below ₹25,00,000.00",
    ],
    "CTR_MAT_RECON SMR-0001": [
      ["Naresh P", "2026-12-18"],
      "CHECK|SE|APPROVED|Kiran J|2026-12-18|",
      "APPROVE|PM|APPROVED|Ramesh P|2026-12-18|",
      "FINANCE|FIN|APPROVED|Lakshmi V|2026-12-18|",
      "APPROVE|PD|SKIPPED|||below ₹1,00,000.00",
    ],
    "CTR_DEBIT_NOTE SDN-0003": [
      ["Kiran J", "2026-12-18"],
      "APPROVE|PM|WAITING|Ramesh P||",
      "APPROVE|PD|SKIPPED|||below ₹1,00,000.00",
    ],
    "CTR_NO_DUES NDC-0001": [
      ["Mounika S", "2026-12-18"],
      "CHECK|SK|APPROVED|Yadagiri M|2026-12-18|",
      "CHECK|PMSUP|APPROVED|Srinu M|2026-12-18|",
      "CHECK|HSEE|APPROVED|Rafi K|2026-12-18|",
      "CHECK|HRMGR|APPROVED|Suresh K|2026-12-18|",
      "CHECK|QCE|WAITING|Deepa S/Rajesh V||",
      "APPROVE|PM|PENDING|Venkat S||",
      "FINANCE|FIN|PENDING|Lakshmi V||",
    ],
    "CTR_ADVANCE SAD-0001": [
      ["Mounika S", "2026-12-18"],
      "CHECK|GUARANTEE|PENDING|Naveen K||",
      "APPROVE|PM|PENDING|Venkat S||",
      "FINANCE|FIN|PENDING|Lakshmi V||",
      "APPROVE|PD|SKIPPED|||below ₹10,00,000.00",
    ],
    "CTR_RET_RELEASE RTR-0001": [
      ["Mounika S", "2026-12-18"],
      "CHECK|SE|PENDING|Gopal K||",
      "CHECK|QCE|PENDING|Deepa S/Rajesh V||",
      "APPROVE|PM|PENDING|Venkat S||",
      "FINANCE|FIN|PENDING|Lakshmi V||",
      "APPROVE|PD|SKIPPED|||below ₹5,00,000.00",
    ],
  };
  for (const [name, [maker, ...lines]] of Object.entries(expected)) {
    const p = read(...name.split(" "));
    assert.deepEqual(
      [p.generatedBy.name, dayOf(p.generatedBy.at)],
      maker,
      name,
    );
    assert.ok(p.generatedBy.designation, name);
    assert.deepEqual(steps(p), lines, name);
  }
});
test("one plain line says what is blocked and who it waits with", () => {
  const line = (docType, reference) => read(docType, reference).blocked;
  assert.deepEqual(
    [
      line("CTR_SUB_BILL", "SRA-0001"),
      line("CTR_SUB_REG", "SCR-0005"),
      line("CTR_WO", "WO-0005"),
      line("CTR_WO_CHANGE", "WOP-0002"),
      line("CTR_JMS", "JMS-0003"),
      line("CTR_JMS", "JMS-0001"),
      line("CTR_MAT_RECON", "SMR-0001"),
      line("CTR_ADVANCE", "SAD-0001"),
    ],
    [
      "Not payable until Lakshmi V approves",
      "Not chosen for any work until Lakshmi V approves",
      "Not issued and not measured until Mahesh R approves",
      "The change does not count until Lakshmi V approves",
      "Not billed until Ramakrishna P signs",
      null,
      null,
      "Not payable until Mounika S sends it",
    ],
  );
  assert.match(
    line("CTR_SUB_BILL", "SRA-0002"),
    /^Approved, payment on hold: bank change not checked/,
  );
});
test("the subcontractor signs, answers and accepts outside the chain, and never approves", () => {
  const before = (docType, reference) =>
    read(docType, reference).before.map((x) =>
      [x.label, x.state, x.word ?? "", x.by ?? x.names?.join() ?? ""].join("|"),
    );
  assert.deepEqual(before("CTR_JMS", "JMS-0003"), [
    "Signature of the subcontractor|WAITING||Ramakrishna P",
  ]);
  assert.deepEqual(before("CTR_JMS", "JMS-0001"), [
    "Signature of the subcontractor|ACKNOWLEDGED|Signed|Srinivas B",
  ]);
  assert.deepEqual(before("CTR_DEBIT_NOTE", "SDN-0003"), [
    "Answer of the subcontractor|ACKNOWLEDGED|Disputed|Srinivas B",
  ]);
  // No representative is a person of the ERP, and no step has their role.
  for (const name of ["Ramakrishna P", "Srinivas B"])
    assert.equal(row("SELECT 1 FROM iam_users WHERE name=?", name), undefined);
  for (const docType of Object.keys(papers))
    for (const x of stepsOfChain(s, docType)) assert.ok(x.role, docType);
  // A signature only opens the check of the Quantity Surveyor.
  inside(() => {
    const g = context(now, actor("gopal.k"), idOf("CTR_JMS", "JMS-0003"));
    refuses(
      () => sign(g, { submitForReview: true }, key()),
      409,
      /Check measurement status/,
    );
    s.save(
      "ctr_measurements",
      {
        state: "TO_CHECK",
        signed_at: "2026-12-18T06:20:00.000Z",
        signed_by: "Ramakrishna P",
        sign_check: null,
      },
      g.m,
    );
    startReview(context(now, actor("gopal.k"), g.m.id), key());
    const p = read("CTR_JMS", "JMS-0003");
    assert.deepEqual(
      [p.status, p.waitingWith.names.join(), p.before[0].word],
      ["SUBMITTED", "Mounika S", "Signed"],
    );
  });
});
test("each step starts at its exact amount, and a project may set its own", () =>
  inside(() => {
    const run = (docType, amountPaise, more = {}) => {
      const x = {
        amount: amountPaise,
        makerRole: null,
        ...chainContext(s, lake, docType, { amountPaise, ...more }),
      };
      return stepsOfChain(s, docType)
        .filter((step) => applies(step, x))
        .map((step) => step.code)
        .join();
    };
    const order = "COMMGR,PROCMGR,PM,FIN";
    for (const [docType, paise, below, from, more] of [
      ["CTR_WORK_CS", 250000000, order, order + ",PD"],
      ["CTR_WORK_CS", 5000000000, order + ",PD", order + ",PD,DIR"],
      ["CTR_WO", 250000000, order, order + ",PD"],
      ["CTR_WO", 5000000000, order + ",PD", order + ",PD,DIR"],
      ["CTR_SUB_BILL", 250000000, "SE,PM,FIN", "SE,PM,FIN,PD"],
      ["CTR_ADVANCE", 100000000, "GUARANTEE,PM,FIN", "GUARANTEE,PM,FIN,PD"],
      ["CTR_DEBIT_NOTE", 10000000, "PM", "PM,PD"],
      [
        "CTR_MAT_RECON",
        10000000,
        "SE,PM,FIN",
        "SE,PM,FIN,PD",
        { recovery: true },
      ],
      ["CTR_RET_RELEASE", 50000000, "SE,QCE,PM,FIN", "SE,QCE,PM,FIN,PD"],
    ])
      assert.deepEqual(
        [run(docType, paise - 1, more), run(docType, paise, more)],
        [below, from],
        docType + " " + paise,
      );
    // What the paper is counts as much as its amount.
    assert.equal(run("CTR_WO", 100, { belowCost: true }), order + ",DIR");
    assert.equal(run("CTR_SUB_BILL", 100, { final: true }), "SE,PM,FIN,PD");
    assert.equal(
      run("CTR_SUB_BILL", 100, { siteAccountant: true }),
      "SE,SACC,PM,FIN",
    );
    assert.equal(run("CTR_MAT_RECON", 0), "SE,PM");
    s.save("ctr_options", {
      project_id: lake,
      key: "ctr.limits.bill_pd",
      value: "5000000",
      reason: "This project asks earlier",
    });
    assert.equal(limitsOf(s, lake, "CTR_SUB_BILL").PD, 5000000);
    assert.equal(limitsOf(s, bridge, "CTR_SUB_BILL").PD, 250000000);
    assert.equal(run("CTR_SUB_BILL", 5000000), "SE,PM,FIN,PD");
    const rule = subApprovalRules(now, {
      actor: actor("deepa.s"),
      query: { projectId: bridge },
    }).rules.find((r) => r.docType === "CTR_SUB_BILL");
    assert.equal(
      rule.steps.at(-1).when,
      "from ₹25,00,000.00, and for a final bill",
    );
    // A bill on its way keeps the amounts it was sent with.
    assert.equal(
      read("CTR_SUB_BILL", "SRA-0001").steps.at(-1).reason,
      "below ₹25,00,000.00",
    );
  }));
test("the rules name every kind of paper, for everyone who takes part", () => {
  const of = (who) =>
    subApprovalRules(now, { actor: actor(who), query: {} }).rules;
  const rules = of("deepa.s");
  assert.deepEqual(
    [...new Set(rules.map((r) => r.docType))].sort(),
    [...Object.keys(papers), "CTR_SUB_CHANGE"].sort(),
  );
  assert.ok(rules.every((r) => r.maker && r.stops && r.steps.length));
  const kinds = (docType) =>
    rules
      .find((r) => r.docType === docType)
      .steps.map((x) => x.kind)
      .join();
  assert.equal(
    kinds("CTR_SUB_REG"),
    "CHECK,CHECK,CHECK,APPROVE,APPROVE,FINANCE,APPROVE",
  );
  assert.equal(kinds("CTR_JMS"), "OUTSIDE,CHECK,CHECK");
  assert.equal(kinds("CTR_WO").endsWith("OUTSIDE"), true);
  for (const who of ["padma.l", "suresh.k", "rafi.k", "kiran.j"])
    assert.equal(of(who).length, rules.length, who);
  refuses(() => of("kavitha.n"), 403, /./);
});
test("the maker never decides, and one person takes one step, with the reason", () =>
  inside(() => {
    const bill = idOf("CTR_SUB_BILL", "SRA-0001"),
      note = idOf("CTR_DEBIT_NOTE", "SDN-0003");
    refuses(
      () => decide(now, "pavan.r", "CTR_SUB_BILL", bill),
      403,
      /The maker does not check or approve their own paper/,
    );
    refuses(
      () => decide(now, "kiran.j", "CTR_DEBIT_NOTE", note),
      403,
      /The maker does not check or approve their own paper/,
    );
    // Even as the stand-in of the next person.
    stand("two", "ACCMGR", "lakshmi.v", "ramesh.p");
    refuses(
      () => decide(now, "ramesh.p", "CTR_SUB_BILL", bill),
      403,
      /One person takes one step only/,
    );
    refuses(() => decide(now, "suresh.b", "CTR_SUB_BILL", bill), 403, /./);
    assert.equal(
      decide(now, "lakshmi.v", "CTR_SUB_BILL", bill).status,
      "APPROVED",
    );
  }));
test("Finance sees the approved bills that cannot be paid, a QS does not", () => {
  const of = (who) =>
    listSubApprovals(now, { actor: actor(who), query: { projectId: bridge } })
      .held;
  const [bill, ...more] = of("lakshmi.v");
  assert.equal(more.length, 0);
  assert.equal(bill.reference, "SRA-0002");
  assert.equal(bill.firm, "Krishna Piling");
  assert.match(bill.hold, /bank change/i);
  assert.deepEqual(of("mounika.s"), []);
});
test("a stand-in decides, and the protocol says for whom", () =>
  inside(() => {
    stand("away", "ACCMGR", "lakshmi.v", "suresh.b");
    assert.deepEqual(
      { ...read("CTR_SUB_BILL", "SRA-0001").waitingWith.cover },
      { holder: "Lakshmi V", cover: "Suresh B" },
    );
    const { approve } = listSubApprovals(now, {
      actor: actor("suresh.b"),
      query: { projectId: lake },
    });
    assert.ok(approve.some((r) => r.reference === "SRA-0001"));
    const done = decide(
      now,
      "suresh.b",
      "CTR_SUB_BILL",
      idOf("CTR_SUB_BILL", "SRA-0001"),
    );
    assert.equal(done.steps[3].by, "Suresh B");
  }));
test("sent back, corrected and sent again: cycle 2 keeps cycle 1", () =>
  inside(() => {
    const flow = workflow(now),
      words = "Add Bhavani's invoice date",
      maker = actor("pavan.r");
    refuses(
      () => sendBack("lakshmi.v", "CTR_SUB_BILL", "SRA-0001", ""),
      422,
      /./,
    );
    sendBack("lakshmi.v", "CTR_SUB_BILL", "SRA-0001", words);
    const back = read("CTR_SUB_BILL", "SRA-0001", "pavan.r");
    assert.deepEqual(
      [
        back.status,
        back.canResubmit,
        back.blocked,
        row("SELECT state FROM ctr_bills WHERE reference='SRA-0001'").state,
      ],
      ["RETURNED", true, "Not payable until Pavan R sends it again", "DRAFT"],
    );
    assert.deepEqual(
      subMyDay(now, { actor: maker, query: { projectId: lake } })
        .sections.filter((x) => x.rows.length)
        .map((x) => [x.key, x.rows[0].title]),
      [["returned", "SRA-0001"]],
    );
    refuses(
      () =>
        flow.transition(
          actor("mounika.s"),
          back.instanceId,
          "resubmit",
          {},
          key(),
        ),
      403,
      /./,
    );
    // The same request twice sends it once.
    const again = key();
    for (let n = 0; n < 2; n++)
      flow.transition(maker, back.instanceId, "resubmit", {}, again);
    const p = read("CTR_SUB_BILL", "SRA-0001");
    assert.deepEqual(
      [
        p.cycle,
        p.waitingWith.names.join(),
        p.history.find((h) => h.cycle === 1 && h.action === "return").remark,
        p.history.filter((h) => h.action === "resubmit").length,
      ],
      [2, "Harish M,Kiran J", words, 1],
    );
    // Withdrawn only before the first decision.
    decide(now, "kiran.j", "CTR_SUB_BILL", idOf("CTR_SUB_BILL", "SRA-0001"));
    refuses(
      () => flow.transition(maker, back.instanceId, "withdraw", {}, key()),
      403,
      /./,
    );
    for (const who of ["ramesh.p", "lakshmi.v"])
      decide(now, who, "CTR_SUB_BILL", idOf("CTR_SUB_BILL", "SRA-0001"));
    assert.equal(read("CTR_SUB_BILL", "SRA-0001").status, "APPROVED");
  }));
test("every other paper goes again through its own checks, and a withdrawal ends it", () => {
  for (const [docType, reference, decides, maker] of [
    ["CTR_SUB_REG", "SCR-0005", "lakshmi.v", "sunil.t"],
    ["CTR_WO", "WO-0005", "mahesh.r", "anand.k"],
    ["CTR_WO_CHANGE", "WOP-0002", "lakshmi.v", "anand.k"],
    ["CTR_NO_DUES", "NDC-0001", "deepa.s", "mounika.s"],
  ])
    inside(() => {
      const flow = workflow(now);
      sendBack(decides, docType, reference, "Correct this paper");
      const { instanceId } = read(docType, reference, maker);
      flow.transition(actor(maker), instanceId, "resubmit", {}, key());
      const p = read(docType, reference, maker);
      assert.deepEqual([p.status, p.cycle], ["SUBMITTED", 2], docType);
      flow.transition(actor(maker), instanceId, "withdraw", {}, key());
      assert.equal(
        read(docType, reference, maker).status,
        "WITHDRAWN",
        docType,
      );
    });
  // A disputed note is answered again: it does not go back by itself.
  inside(() => {
    sendBack("ramesh.p", "CTR_DEBIT_NOTE", "SDN-0003", "Show the NCR photo");
    assert.equal(
      read("CTR_DEBIT_NOTE", "SDN-0003", "kiran.j").canResubmit,
      false,
    );
  });
});
test("the server refuses what waits for its last step", () => {
  const ask = (method, path, who, params, body = {}) =>
    call(method, path)(
      now,
      { actor: actor(who), params, body, query: {} },
      key(),
    );
  const held = (who, orderId, lineIds = []) =>
    ask(
      "post",
      "/ctr/sub-bills",
      who,
      {},
      {
        workOrderId: orderId,
        kind: "RA",
        billedOn: "2026-12-18",
        lineIds,
      },
    );
  // A subcontractor whose registration waits is in no comparison and no order.
  assert.equal(
    eligibility(
      s,
      row("SELECT * FROM ctr_subcontractors WHERE reference='SCR-0005'"),
      lake,
      "2026-12-18",
      "order",
    ),
    "Registration: Waiting for approval",
  );
  // An order before its last approval is neither measured nor billed.
  const waiting = idOf("CTR_WO", "WO-0005");
  refuses(
    () =>
      ask(
        "post",
        "/ctr/measurements",
        "gopal.k",
        {},
        {
          workOrderId: waiting,
          projectId: bridge,
        },
      ),
    422,
    /Choose an approved work order/,
  );
  refuses(
    () => held("mounika.s", waiting),
    422,
    /Choose an approved work order/,
  );
  // An approved order is billed only after the subcontractor accepted it.
  inside(() => {
    decide(now, "mahesh.r", "CTR_WO", waiting);
    refuses(
      () => held("mounika.s", waiting),
      409,
      /Not billed until the subcontractor accepts the work order/,
    );
    assert.deepEqual(
      read("CTR_WO", "WO-0005").after.map((x) => [x.label, x.state]),
      [["Acceptance of the subcontractor", "PENDING"]],
    );
  });
  // A measurement that is not approved is in no bill.
  const sheet = row(
    "SELECT l.id,m.work_order_id FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE m.reference='JMS-0003' LIMIT 1",
  );
  inside(() =>
    refuses(() => held("mounika.s", sheet.work_order_id, [sheet.id]), 422, /./),
  );
  // An advance without its guarantee does not leave its maker.
  const send = (kind, id) =>
    submitPaper(kind)(
      now,
      { actor: actor("mounika.s"), params: { id }, body: {} },
      key(),
    );
  inside(() => refuses(() => send(sad, "SAD-0001"), 409, /guarantee/i));
  // A release stops at the Project Manager until the no-dues is there.
  inside(() => {
    const id = send(rtr, "RTR-0001").id;
    for (const who of ["gopal.k", "deepa.s"])
      decide(now, who, "CTR_RET_RELEASE", id);
    refuses(
      () => decide(now, "venkat.s", "CTR_RET_RELEASE", id),
      409,
      /Waiting for the no-dues/,
    );
  });
  // With it, Finance still waits for the day it is due.
  inside(() => {
    db.prepare(
      "UPDATE ctr_closures SET state='APPROVED' WHERE reference='NDC-0001'",
    ).run();
    const id = send(rtr, "RTR-0001").id;
    for (const who of ["gopal.k", "deepa.s", "venkat.s"])
      decide(now, who, "CTR_RET_RELEASE", id);
    refuses(
      () => decide(now, "lakshmi.v", "CTR_RET_RELEASE", id),
      409,
      /Defect liability period ends 31 Dec 2026/,
    );
  });
  assert.equal(
    getPaper(rtr)(now, {
      actor: actor("mounika.s"),
      params: { id: "RTR-0001" },
    }).state,
    "DRAFT",
  );
  // A bill of a registered firm is not approved without its invoice.
  inside(() => {
    db.prepare(
      "UPDATE ctr_bills SET invoice_no=NULL WHERE reference='SRA-0001'",
    ).run();
    refuses(
      () =>
        decide(
          now,
          "lakshmi.v",
          "CTR_SUB_BILL",
          idOf("CTR_SUB_BILL", "SRA-0001"),
        ),
      422,
      /Enter the tax invoice number and date/,
    );
  });
  // A firm on hold: the payment check answers no, with its reason.
  refuses(
    () =>
      ask("get", "/ctr/sub-bills/:id/payment-check", "lakshmi.v", {
        id: "SRA-0002",
      }),
    409,
    /[Bb]ank change not checked/,
  );
  // Nothing closes while something is open.
  const open = row(
    "SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'",
  ).id;
  inside(() =>
    refuses(
      () => ask("post", "/ctr/work-orders/:id/close", "pavan.r", { id: open }),
      409,
      /./,
    ),
  );
});
test("the approvals of a person come in three groups with the fact that decides", () =>
  inside(() => {
    const of = (who, projectId = "all", deps = now) =>
        listSubApprovals(deps, { actor: actor(who), query: { projectId } }),
      names = (rows) => rows.map((r) => r.reference).sort(),
      facts = (r) =>
        Object.fromEntries(
          r.parts.map((x) => [x.label, x.paise ?? x.milli ?? x.text ?? x.day]),
        );
    const fin = of("lakshmi.v");
    assert.deepEqual(names(fin.approve), ["SCR-0005", "SRA-0001", "WOP-0002"]);
    assert.deepEqual([fin.check, fin.decide], [[], []]);
    const bill = fin.approve.find((r) => r.reference === "SRA-0001");
    assert.deepEqual(facts(bill), {
      Gross: 32485000,
      GST: 5847300,
      Deductions: 10995851,
      "Net payable": 27336449,
    });
    assert.deepEqual(
      [bill.firm, bill.order, bill.kind, bill.onPaper, bill.hold],
      ["Bhavani Constructions", "WOP-0001", "FINANCE", false, null],
    );
    const change = fin.approve.find((r) => r.reference === "WOP-0002");
    assert.deepEqual(
      [change.gate, change.parts[0].paise, change.parts[1].from],
      ["Within budget", 86400000, 160000],
    );
    const [order] = of("mahesh.r").approve;
    assert.deepEqual(
      [order.reference, order.words, order.gate],
      [
        "WO-0005",
        "Beyond CS-0024 · Mobilisation advance · 10 %",
        "Within budget",
      ],
    );
    assert.equal(facts(order)["Order value"], 828000000);
    const [note] = of("ramesh.p").decide;
    assert.deepEqual(
      [note.reference, note.answer.words, note.onPaper],
      ["SDN-0003", "Concrete came stiff from your plant", true],
    );
    const [dues] = of("deepa.s").check;
    assert.deepEqual(
      [dues.reference, dues.onPaper, facts(dues)["Open items"]],
      ["NDC-0001", true, "Nil"],
    );
    // One project at a time, and never the project of someone else.
    assert.deepEqual(names(of("lakshmi.v", bridge).approve), ["WOP-0002"]);
    refuses(() => of("ramesh.p", bridge), 403, /./);
    refuses(() => of("kavitha.n"), 403, /./);
    // A Site Engineer checks the bill without its amounts.
    sendBack("lakshmi.v", "CTR_SUB_BILL", "SRA-0001", "Check the bill again");
    workflow(now).transition(
      actor("pavan.r"),
      read("CTR_SUB_BILL", "SRA-0001", "pavan.r").instanceId,
      "resubmit",
      {},
      key(),
    );
    const [site] = of("kiran.j", lake).check;
    assert.deepEqual(
      [site.reference, site.cycle, site.parts],
      ["SRA-0001", 2, []],
    );
    // Finance sees the hold beside the figures, and the open invoice on the bill.
    db.prepare(
      "UPDATE ctr_bills SET hold_words='Bank change not checked' WHERE reference='SRA-0001'",
    ).run();
    decide(now, "kiran.j", "CTR_SUB_BILL", idOf("CTR_SUB_BILL", "SRA-0001"));
    decide(now, "ramesh.p", "CTR_SUB_BILL", idOf("CTR_SUB_BILL", "SRA-0001"));
    assert.match(
      of("lakshmi.v", lake).approve.find((r) => r.reference === "SRA-0001")
        .hold,
      /Bank change not checked/,
    );
  }));
test("a test-check stays blind in the list", () =>
  inside(() => {
    const g = context(now, actor("kiran.j"), idOf("CTR_JMS", "JMS-0001")),
      review = JSON.parse(g.m.review_json);
    db.prepare(
      "UPDATE ctr_measurements SET state='TO_CHECK',review_json=NULL WHERE id=?",
    ).run(g.m.id);
    startReview(context(now, actor("kiran.j"), g.m.id), key());
    db.prepare(
      "UPDATE ctr_measurements SET state='CHECKED',review_json=? WHERE id=?",
    ).run(
      JSON.stringify({ ...review, selected: ["one"], tests: undefined }),
      g.m.id,
    );
    db.prepare(
      "UPDATE wf_tasks SET seq=2,role='PM' WHERE instance_id=(SELECT id FROM wf_instances WHERE doc_id=?) AND action IS NULL",
    ).run(g.m.id);
    const [sheet] = listSubApprovals(now, {
      actor: actor("ramesh.p"),
      query: { projectId: lake },
    }).check;
    assert.deepEqual(
      [sheet.reference, sheet.onPaper, sheet.parts.some((x) => x.milli)],
      ["JMS-0001", true, false],
    );
    refuses(
      () =>
        files(now).history(actor("ramesh.p"), {
          entityType: "ctr_measurements",
          entityId: g.m.id,
        }),
      403,
      /Complete the test-check/,
    );
  }));
test("the day of the Site Engineer and of the Quantity Surveyor", () => {
  const day = (who, projectId, deps = now) => {
    const x = subMyDay(deps, { actor: actor(who), query: { projectId } });
    return Object.fromEntries(
      x.sections
        .filter((g) => g.rows.length)
        .map((g) => [
          g.key,
          g.rows.map((r) => [r.title, r.who ?? r.days ?? r.due]),
        ]),
    );
  };
  assert.deepEqual(day("kiran.j", lake), {
    disputed: [["SDN-0003", "Ramesh P"]],
  });
  assert.deepEqual(day("gopal.k", bridge), {
    sign: [["JMS-0003", "Ramakrishna P"]],
  });
  assert.deepEqual(day("pavan.r", lake), {
    waiting: [["SRA-0001", "Lakshmi V"]],
  });
  assert.deepEqual(day("mounika.s", bridge), {
    retention: [["RTR-0001", "2026-12-31"]],
    guarantees: [["Krishna Piling", 72]],
  });
  const buttons = (who, projectId) => {
    const x = subMyDay(now, { actor: actor(who), query: { projectId } });
    return [x.canMeasure, x.canBill, x.canDebit];
  };
  assert.deepEqual(buttons("kiran.j", lake), [true, false, true]);
  assert.deepEqual(buttons("pavan.r", lake), [false, true, true]);
  refuses(() => day("kiran.j", bridge), 403, /./);
  refuses(() => day("deepa.s", bridge), 403, /./);
  inside(() => {
    // A sheet that the subcontractor did not agree to waits for its maker.
    db.prepare(
      "UPDATE ctr_measurements SET state='NOT_AGREED',remark='Two piles less' WHERE reference='JMS-0003'",
    ).run();
    assert.deepEqual(Object.keys(day("gopal.k", bridge)), ["refused"]);
    db.prepare(
      "UPDATE ctr_measurements SET state='APPROVED' WHERE reference='JMS-0003'",
    ).run();
    assert.deepEqual(
      day("mounika.s", bridge).bill,
      [["JMS-0003", null]].map(([a]) => [a, undefined]),
    );
  });
  const part = (who) =>
    myDay(now, actor(who), "all").sections.find((x) => x.code === "ctr");
  assert.deepEqual(
    [
      part("mounika.s").title,
      part("mounika.s").count,
      part("mounika.s").rows.map((r) => r.title),
      part("mounika.s").link,
    ],
    [
      "Subcontracts",
      2,
      ["RTR-0001", "Krishna Piling"],
      "/ctr/my-day?project=NH44-B",
    ],
  );
  assert.equal(part("deepa.s"), undefined);
});
test("what waits too long is told: the person, and after two days the next one up", () =>
  inside(() => {
    const told = (who, deps, project) =>
      ctrNeeds(deps, actor(who), project)
        .filter((r) => r.id.startsWith("ctr-approval-"))
        .map((r) => [r.title, r.detail]);
    // SRA-0001 waits with Finance since 18 Dec, 12:00.
    const before = at("2026-12-20T06:29:59Z"),
      after = at("2026-12-20T06:30:00Z"),
      line = ["SRA-0001 · Waiting over 48 hours", "Lakshmi V"];
    assert.ok(
      !told("suresh.b", before, lake).some(([title]) => /SRA/.test(title)),
    );
    assert.ok(
      told("suresh.b", after, lake).some(
        ([a, b]) => a === line[0] && b === line[1],
      ),
    );
    // The disputed note waits with the Project Manager: the Director is told.
    assert.deepEqual(told("mahesh.r", after, lake), [
      ["SDN-0003 · Waiting over 48 hours", "Ramesh P"],
    ]);
    for (const who of ["lakshmi.v", "ramesh.p", "pavan.r", "kiran.j"])
      assert.deepEqual(told(who, after, lake), [], who);
    // The person has it in the inbox, late after a day.
    assert.equal(
      read("CTR_SUB_BILL", "SRA-0001").waitingWith.dueBy,
      "2026-12-19T06:30:00.000Z",
    );
    const titles = (who, deps, project) =>
      ctrNeeds(deps, actor(who), project).map((r) => r.title);
    assert.ok(
      titles("gopal.k", at("2026-12-19T12:00:00Z"), bridge).includes(
        "JMS-0003 · Not signed for a day",
      ),
    );
    assert.ok(
      titles("lakshmi.v", at("2027-01-14T06:30:00Z"), bridge).some((x) =>
        x.startsWith("SRA-0002 · "),
      ),
    );
    // A note that nobody answers goes to the Project Manager after its days.
    const id = idOf("CTR_DEBIT_NOTE", "SDN-0002");
    db.prepare(
      "UPDATE wf_instances SET doc_id=doc_id||'-before' WHERE doc_id=?",
    ).run(id);
    db.prepare(
      "UPDATE ctr_debit_notes SET state='SENT',answer=NULL,answered_at=NULL,sent_by=created_by,sent_at='2026-12-15T06:00:00.000Z',answer_due_at='2026-12-18T06:00:00.000Z',bill_id=NULL WHERE id=?",
    ).run(id);
    scheduledDebitNotes(now);
    assert.deepEqual(read("CTR_DEBIT_NOTE", "SDN-0002").waitingWith.names, [
      "Ramesh P",
    ]);
  }));
// ---------- the audit trail, the prints and the two scopes ----------
const trail = (who, entityType, entityId, deps = now) =>
  files(deps).history(actor(who), { entityType, entityId, size: "100" }).data;
test("the audit trail keeps every act with the values before and after", () =>
  inside(() => {
    const id = idOf("CTR_SUB_BILL", "SRA-0001"),
      words = "Add Bhavani's invoice date";
    sendBack("lakshmi.v", "CTR_SUB_BILL", "SRA-0001", words);
    workflow(now).transition(
      actor("pavan.r"),
      read("CTR_SUB_BILL", "SRA-0001", "pavan.r").instanceId,
      "resubmit",
      {},
      key(),
    );
    const acts = trail("pavan.r", "ctr_bills", id),
      of = (action) => acts.filter((x) => x.action === action);
    assert.ok(of("submit").length && of("approve").length >= 2);
    const [back] = of("return");
    assert.deepEqual(
      [
        back.by,
        back.designation,
        back.after.event.comment ?? back.after.event.remark,
      ],
      ["Lakshmi V", back.designation, words],
    );
    assert.ok(back.designation && back.at);
    assert.equal(of("resubmit").length, 1);
    // The bill itself says what changed.
    const states = acts
      .filter((x) => x.entityType === "ctr_bills" && x.before && x.after)
      .map((x) => [x.before.state, x.after.state]);
    assert.ok(
      states.some(([a, b]) => a === "SUBMITTED" && b === "DRAFT") &&
        states.some(([a, b]) => a === "DRAFT" && b === "SUBMITTED"),
    );
    // No working data, and no code, is in it.
    assert.doesNotMatch(
      JSON.stringify(acts),
      /bill_json|sign_check|code_check|accountNumber|\battempts\b/,
    );
  }));
test("a signature, a dispute, an acknowledgement and an acceptance are in the trail", () => {
  const act = (id, table) => trail("ramesh.p", table, id).map((x) => x.action);
  inside(() => {
    const id = idOf("CTR_DEBIT_NOTE", "SDN-0003");
    db.prepare(
      "UPDATE wf_instances SET doc_id=doc_id||'-before' WHERE doc_id=?",
    ).run(id);
    db.prepare(
      "UPDATE ctr_debit_notes SET state='SENT',answer=NULL,answered_at=NULL,answered_by=NULL,sent_by=created_by WHERE id=?",
    ).run(id);
    dispute(
      now,
      { actor: actor("kiran.j"), params: { id }, body: { remark: "Not ours" } },
      key(),
    );
    const [line] = trail("ramesh.p", "ctr_debit_notes", id).filter(
      (x) => x.action === "dispute",
    );
    assert.deepEqual(
      [line.by, line.after.event.by, line.after.event.comment],
      ["Kiran J", "Srinivas B", "Not ours"],
    );
    refuses(
      () =>
        acknowledge(
          now,
          { actor: actor("kiran.j"), params: { id }, body: { code: "123456" } },
          key(),
        ),
      409,
      /./,
    );
  });
  inside(() => {
    const id = idOf("CTR_JMS", "JMS-0003");
    sign(
      context(now, actor("gopal.k"), id),
      { notAgreed: true, remark: "Two piles less" },
      key(),
    );
    const [line] = trail("mounika.s", "ctr_measurements", id).filter(
      (x) => x.action === "not agreed",
    );
    assert.equal(line.after.event.by, "Ramakrishna P");
  });
  assert.ok(
    act(idOf("CTR_SUB_BILL", "SRA-0001"), "ctr_bills").includes("create"),
  );
});
test("two unrelated projects never see each other, and a reviewer sees both", () => {
  const asks = [
    ["CTR_SUB_BILL", "SRA-0001", "ctr_bills", "pavan.r", "mounika.s"],
    ["CTR_SUB_BILL", "SRA-0002", "ctr_bills", "mounika.s", "pavan.r"],
    ["CTR_JMS", "JMS-0003", "ctr_measurements", "gopal.k", "kiran.j"],
    ["CTR_DEBIT_NOTE", "SDN-0003", "ctr_debit_notes", "kiran.j", "gopal.k"],
  ];
  const look = () => {
    for (const [docType, reference, table, own, other] of asks) {
      const id = idOf(docType, reference);
      for (const who of [own, "lakshmi.v"]) {
        assert.ok(read(docType, reference, who).steps.length, who + reference);
        assert.ok(trail(who, table, id).length, who + reference);
      }
      assert.throws(
        () => read(docType, reference, other),
        undefined,
        reference,
      );
      assert.throws(() => trail(other, table, id), undefined, reference);
    }
  };
  look();
  // The same after a change of state.
  inside(() => {
    decide(now, "lakshmi.v", "CTR_SUB_BILL", idOf("CTR_SUB_BILL", "SRA-0001"));
    look();
  });
});
test("a paper ends with who generated, checked and approved it", () => {
  const boxes = (docType, reference, guest) =>
    signPeople(
      now,
      actor("lakshmi.v"),
      docType,
      idOf(docType, reference),
      guest,
    ).map((x) => [x.role, x.name, x.state, x.at].join("|"));
  assert.deepEqual(boxes("CTR_SUB_BILL", "SRA-0002"), [
    "Generated by|Mounika S|signed|15 Dec 2026",
    "Checked by|Gopal K|signed|15 Dec 2026",
    "Approved by|Venkat S|signed|16 Dec 2026",
    "Approved by|Lakshmi V|signed|17 Dec 2026",
  ]);
  assert.deepEqual(
    boxes("CTR_SUB_BILL", "SRA-0001").at(-1),
    "Approved by||waiting|",
  );
  assert.deepEqual(
    boxes("CTR_JMS", "JMS-0001", {
      name: "Srinivas B",
      state: "signed",
      at: "",
    }).map((x) => x.split("|").slice(0, 2).join("|")),
    [
      "Generated by|Kiran J",
      "Subcontractor|Srinivas B",
      "Checked by|Pavan R",
      "Checked by|Ramesh P",
    ],
  );
  const people = signPeople(
    now,
    actor("lakshmi.v"),
    "CTR_SUB_BILL",
    idOf("CTR_SUB_BILL", "SRA-0002"),
  );
  assert.ok(people.every((x) => x.designation));
});
test("the routes answer from the real server, and a print is in the trail", async () => {
  const fin = await login("lakshmi.v"),
    qs = await login("pavan.r"),
    out = await login("kavitha.n"),
    id = idOf("CTR_SUB_BILL", "SRA-0001");
  assert.equal(
    (await fin("ctr/sub-approvals?projectId=" + lake)).decide.length,
    0,
  );
  assert.ok((await qs("ctr/approval-rules")).rules.length >= 16);
  assert.equal((await qs("ctr/my-day?projectId=" + lake)).project, lake);
  await out("ctr/sub-approvals", "GET", undefined, 403);
  await out("ctr/approval-rules", "GET", undefined, 403);
  await out("ctr/my-day", "GET", undefined, 403);
  await qs("ctr/my-day?projectId=" + bridge, "GET", undefined, 403);
  assert.ok(
    (await qs("ui/my-day?projectId=" + lake)).sections.some(
      (x) => x.code === "ctr",
    ),
  );
  assert.ok(
    (await qs("workflow/protocol?docType=CTR_SUB_BILL&docId=" + id)).steps
      .length,
  );
  await fin("workflow/protocol/mine?status=waiting");
  await fin("workflow/protocol/signoff?docType=CTR_SUB_BILL&docId=" + id);
  // Every paper of the module prints, with its sign-off.
  for (const [path, reference] of [
    ["ctr/sub-bills/", "SRA-0001"],
    ["ctr/measurements/", idOf("CTR_JMS", "JMS-0001")],
    ["ctr/debit-notes/", "SDN-0002"],
    ["ctr/material-recons/", idOf("CTR_MAT_RECON", "SMR-0001")],
    ["ctr/advances/", "SAD-0001"],
    ["ctr/retention-releases/", "RTR-0001"],
    ["ctr/no-dues/", "NDC-0001"],
    ["ctr/work-orders/", idOf("CTR_WO", "WO-0005")],
  ]) {
    const paper = await fin(path + reference + "/print?format=pdf");
    assert.equal(paper.subarray(0, 4).toString(), "%PDF", path);
  }
  const acts = await qs(
    "core/audit/record?entityType=ctr_bills&entityId=" + id,
  );
  assert.deepEqual(
    [acts[0].action, acts[0].by, acts[0].channel],
    ["download", "Lakshmi V", "WEB"],
  );
  await out(
    "core/audit/record?entityType=ctr_bills&entityId=" + id,
    "GET",
    undefined,
    403,
  );
});
