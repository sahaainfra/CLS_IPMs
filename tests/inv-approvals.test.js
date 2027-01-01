import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login, startAt } from "./helpers/catchup.js";
import {
  decide,
  inside,
  itemRow,
  key,
  lake,
  moment,
  refuses,
  row,
  stock,
  storeId,
} from "./helpers/receipts.js";
import {
  approvalRules,
  listApprovals,
} from "../src/server/modules/inv/approvals.js";
import {
  createGatePass,
  returnGatePass,
} from "../src/server/modules/inv/gatePasses.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { myStoresDay } from "../src/server/modules/inv/myDay.js";
import { post } from "../src/server/modules/inv/posting.js";
import { limitsOf } from "../src/server/modules/inv/protocol.js";
import {
  approvalsOf,
  makerOf,
} from "../src/server/modules/inv/protocolPrint.js";
import { allocate } from "../src/server/modules/inv/requisitions.js";
import { stepsOfChain } from "../src/server/modules/inv/transferRead.js";
import { dispatchTransfer } from "../src/server/modules/inv/transfers.js";
import { myDay } from "../src/server/modules/ui/myDay.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { channelOf, verifyAudit } from "../src/server/platform/audit/index.js";
import { applies } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { papers } from "../src/shared/stores.js";
startAt("2027-01-02T06:00:00Z");
const now = moment("2026-12-18T06:00Z"),
  adjust = "INV_ADJUST",
  s = store(now, actor("ramesh.p"));
const idOf = (docType, reference) =>
  row(
    `SELECT id FROM ${papers[docType].entity} WHERE reference=? AND company_id='CLS'`,
    reference,
  ).id;
const read = (docType, reference, who = "ramesh.p", deps = now) =>
  workflow(deps).protocol(actor(who), {
    docType,
    docId: idOf(docType, reference),
  });
// A step in short: who, what became of it, and why.
const steps = (p) =>
  [...p.steps, ...p.after].map((x) =>
    [
      x.kind,
      x.label,
      x.state,
      x.by ?? x.names?.join("/") ?? "",
      x.reason ?? x.words ?? "",
    ].join("|"),
  );
const adj = () => idOf(adjust, "ADJ-0001");

test("every demo paper says who made it, who acted and what was skipped", () => {
  const expected = {
    "INV_OPENING OPS-0001": [
      "CHECK|Project Manager check|APPROVED|Ramesh P|",
      "FINANCE|Finance|APPROVED|Lakshmi V|",
      "APPROVE|Project Director|SKIPPED||below ₹1,00,00,000.00",
    ],
    "INV_GRN GRN-0002": [
      "CHECK|Site Engineer check|APPROVED|Kiran J|measured 276.200 m³",
      "CHECK|Quality release|SKIPPED||No item on quality hold",
    ],
    "INV_GRN GRN-0003": ["CHECK|Site Engineer check|PENDING|Harish M/Kiran J|"],
    "INV_REQ SRQ-0014": [
      "CHECK|Storekeeper check|APPROVED|Naresh P|11.620 MT allocated",
      "APPROVE|Project Manager|APPROVED|Ramesh P|",
    ],
    "INV_TRANSFER STO-0001": [
      "APPROVE|Project Manager, sending|APPROVED|Venkat S|",
      "APPROVE|Project Manager, receiving|APPROVED|Ramesh P|",
      "FINANCE|Finance|APPROVED|Lakshmi V|",
      "APPROVE|Project Director|SKIPPED||below ₹5,00,000.00",
      "CHECK|Dispatch|APPROVED|Yadagiri M|",
      "CHECK|Site Engineer check, receiving|WAITING|Harish M/Kiran J|",
    ],
    "INV_GATEPASS GP-0001": [
      "APPROVE|Project Manager|APPROVED|Ramesh P|",
      "FINANCE|Finance|SKIPPED||No sale value",
      "CHECK|Gate, out|APPROVED||",
      "CHECK|Gate, back|WAITING||",
    ],
    "INV_ADJUST ADJ-0001": [
      "CHECK|Site Accountant check|SKIPPED||no Site Accountant on this project",
      "CHECK|Quality check|SKIPPED||Not past its shelf life",
      "APPROVE|Project Manager|WAITING|Ramesh P|",
      "FINANCE|Finance|PENDING|Lakshmi V|",
      "APPROVE|Project Director|SKIPPED||below ₹1,00,000.00",
      "APPROVE|Director|SKIPPED||below ₹10,00,000.00",
    ],
    "INV_COUNT CNT-0001": [
      "CHECK|Second counter check|SKIPPED||no Site Accountant on this project",
    ],
    "INV_ISSUE ISS-0001": [
      "APPROVE|Project Manager|SKIPPED||No free issue",
      "CHECK|Receiver check|APPROVED|Kiran J|",
    ],
  };
  for (const [name, lines] of Object.entries(expected))
    assert.deepEqual(steps(read(...name.split(" "))), lines, name);
  const ops = read("INV_OPENING", "OPS-0001"),
    maker = ops.generatedBy;
  assert.deepEqual(
    [maker.name, maker.designation, maker.at],
    ["Naresh P", "Storekeeper", "2026-12-01T03:30:00.000Z"],
  );
  assert.equal(ops.steps[0].tookMs, 2 * 3600000);
  assert.equal(
    read("INV_GRN", "GRN-0003").blocked,
    "Waiting for the challan photo",
  );
  assert.equal(
    read(adjust, "ADJ-0001").blocked,
    "Stock and cost do not change until Lakshmi V approves",
  );
  assert.equal(read("INV_COUNT", "CNT-0001").goesOnAs, "ADJ-0001");
  // The other project does not open it.
  refuses(() => read(adjust, "ADJ-0001", "venkat.s"), 403, /./);
  refuses(() => read("INV_GRN", "GRN-0003", "venkat.s"), 404, /./);
});
test("each step starts at its exact amount, and a project may set its own", () =>
  inside(() => {
    const run = (docType, context) =>
      stepsOfChain(s, docType)
        .filter((x) =>
          applies(x, { ...context, limits: limitsOf(s, lake, docType) }),
        )
        .map((x) => x.code);
    for (const [docType, field, more, paise, below, from] of [
      ["INV_OPENING", "amount", {}, 1000000000, "PM,FIN", "PM,FIN,PD"],
      [
        "INV_GRN_EXCEPTION",
        "financePaise",
        {},
        1000000,
        "PM,PROCMGR",
        "PM,PROCMGR,FIN",
      ],
      ["INV_RETURN", "damagedPaise", {}, 2500000, "SK", "SK,PM"],
      [
        "INV_TRANSFER",
        "betweenPaise",
        { betweenProjects: true },
        50000000,
        "PMFROM,PMTO,FIN",
        "PMFROM,PMTO,FIN,PD",
      ],
      ["INV_ADJUST", "amount", {}, 10000000, "PM,FIN", "PM,FIN,PD"],
      ["INV_ADJUST", "amount", {}, 100000000, "PM,FIN,PD", "PM,FIN,PD,DIR"],
      ["INV_VALUE_REDUCTION", "amount", {}, 10000000, "PM,FIN", "PM,FIN,CFO"],
      [
        "INV_RECON",
        "excessPaise",
        { makerRole: "SK" },
        10000000,
        "SE,PM",
        "SE,PM,PD",
      ],
    ]) {
      const at = (n) => run(docType, { ...more, [field]: n }).join();
      assert.deepEqual([at(paise - 1), at(paise)], [below, from], docType);
    }
    db.prepare(
      "INSERT INTO core_parameters(id,company_id,project_id,code,setting_value,state,created_at,created_by,updated_at,updated_by) VALUES('limit','CLS',?,'inv.limits.adjustment_pd','500000','Live','2026','test','2026','test')",
    ).run(lake);
    assert.equal(limitsOf(s, lake, adjust).PD, 500000);
    assert.equal(limitsOf(s, "NH44-B", adjust).PD, 10000000);
    assert.equal(
      run(adjust, { amount: 928000 }).join(),
      "PM,FIN,PD",
      "the setting counts at once",
    );
    // A paper that is on its way keeps the amounts it was sent with.
    assert.equal(
      steps(read(adjust, "ADJ-0001")).at(-2),
      "APPROVE|Project Director|SKIPPED||below ₹1,00,000.00",
    );
    const rule = approvalRules(now, actor("kiran.j"), {
      projectId: lake,
    }).rules.find((r) => r.docType === adjust);
    assert.equal(rule.steps[4].when, "from ₹5,000.00");
  }));
test("the rules name every kind of paper", () => {
  const { rules } = approvalRules(now, actor("naresh.p"));
  assert.deepEqual(
    rules.map((r) => r.docType).sort(),
    Object.keys(papers).sort(),
  );
  const of = (docType) => {
    const r = rules.find((x) => x.docType === docType);
    return [r.maker, r.stops, r.steps.map((x) => x.kind).join()];
  };
  assert.deepEqual(of("INV_TRANSFER"), [
    "Storekeeper or Site Engineer",
    "Not dispatched",
    "APPROVE,APPROVE,FINANCE,APPROVE,CHECK",
  ]);
  assert.deepEqual(of("INV_GRN_CLOSE"), [
    "Procurement In-charge",
    "The supplier's bill is not paid",
    "APPROVE,APPROVE,FINANCE,APPROVE",
  ]);
  refuses(() => approvalRules(now, actor("kavitha.n")), 403, /./);
});
test("the maker never decides, and one person decides one step", () =>
  inside(() => {
    refuses(() => decide(now, "naresh.p", adjust, adj()), 403, /./);
    decide(now, "ramesh.p", adjust, adj());
    refuses(() => decide(now, "ramesh.p", adjust, adj()), 403, /./);
    // Even as the stand-in of the next person.
    db.prepare(
      `INSERT INTO wf_delegations(id,company_id,role,user_id,delegate_id,starts_at,ends_at,created_by,updated_by,created_at,updated_at) VALUES ('two','CLS','ACCMGR','CLS:lakshmi.v','CLS:ramesh.p','2000','9999','test','test','2026','2026')`,
    ).run();
    refuses(() => decide(now, "ramesh.p", adjust, adj()), 403, /./);
    refuses(() => decide(now, "suresh.b", adjust, adj()), 403, /./);
    assert.equal(decide(now, "lakshmi.v", adjust, adj()).status, "APPROVED");
  }));
test("a stand-in decides, and the protocol says for whom", () =>
  inside(() => {
    db.prepare(
      `INSERT INTO wf_delegations(id,company_id,role,user_id,delegate_id,starts_at,ends_at,created_by,updated_by,created_at,updated_at) VALUES ('away','CLS','PM','CLS:ramesh.p','CLS:mahesh.r','2000','9999','test','test','2026','2026')`,
    ).run();
    const p = read(adjust, "ADJ-0001");
    assert.deepEqual(
      { ...p.waitingWith.cover },
      {
        holder: "Ramesh P",
        cover: "Mahesh R",
      },
    );
    assert.equal(
      decide(now, "mahesh.r", adjust, adj()).steps[2].by,
      "Mahesh R",
    );
  }));
test("sent back, corrected and sent again: cycle 2 keeps cycle 1", () =>
  inside(() => {
    const words = "Measure the stack again with the SE",
      flow = workflow(now),
      pm = actor("ramesh.p");
    flow.transition(
      pm,
      read(adjust, "ADJ-0001").taskId,
      "act",
      { action: "return", comment: words },
      key(),
    );
    const back = read(adjust, "ADJ-0001", "naresh.p");
    assert.equal(back.status, "RETURNED");
    assert.equal(
      back.blocked,
      "Stock and cost do not change until Naresh P sends it again",
    );
    const maker = actor("naresh.p");
    flow.transition(maker, back.instanceId, "resubmit", {}, key());
    const again = read(adjust, "ADJ-0001");
    assert.deepEqual(
      [
        again.cycle,
        again.history.find((h) => h.cycle === 1 && h.remark).remark,
      ],
      [2, words],
    );
    // Withdrawn only before the first decision.
    decide(now, "ramesh.p", adjust, adj());
    refuses(
      () => flow.transition(maker, back.instanceId, "withdraw", {}, key()),
      403,
      /./,
    );
    decide(now, "lakshmi.v", adjust, adj());
    assert.equal(stock("LVR-YD", "20 mm aggregate")[0], 161800);
  }));
test("the maker takes a paper back before the first decision", () =>
  inside(() => {
    const flow = workflow(now),
      p = read(adjust, "ADJ-0001", "naresh.p");
    assert.equal(p.canWithdraw, true);
    assert.equal(
      flow.transition(actor("naresh.p"), p.instanceId, "withdraw", {}, key())
        .status,
      "WITHDRAWN",
    );
    assert.equal(stock("LVR-YD", "20 mm aggregate")[0], 168200);
  }));
test("the server refuses what waits, in the words of the protocol", () => {
  // No service writes stock for a paper that is not decided.
  refuses(
    () =>
      atomic(db, () =>
        post(
          { deps: now, actor: actor("naresh.p"), s, projectId: lake },
          {
            docType: adjust,
            docId: adj(),
            docNo: "ADJ-0001",
            movedOn: "2026-12-18",
            lines: [
              {
                lineId: key(),
                storeId: storeId("LVR-YD"),
                itemId: itemRow("20 mm aggregate").id,
                outMilli: 6400,
              },
            ],
          },
        ),
      ),
    422,
    /^Stock and cost do not change until Lakshmi V approves$/,
  );
  inside(() => {
    const pass = createGatePass(
      now,
      actor("naresh.p"),
      {
        storeId: storeId("LVR-MS"),
        kind: "RETURNABLE",
        partyName: "Sample Workshop",
        reason: "Repair",
        lines: [
          {
            description: "Concrete pump",
            quantityMilli: 1000,
            valuePaise: 5000000,
            expectedBackOn: "2026-12-20",
          },
        ],
      },
      key(),
    );
    assert.equal(pass.state, "SUBMITTED");
    refuses(
      () => returnGatePass(now, actor("naresh.p"), pass.id, {}),
      422,
      /^Not allowed out until Ramesh P approves$/,
    );
  });
  for (const [docType, reference, run] of [
    [
      "INV_REQ",
      "SRQ-0014",
      (id) =>
        allocate(now, actor("naresh.p"), id, {
          lines: [{ lineId: "x", quantityMilli: 1 }],
        }),
    ],
    [
      "INV_TRANSFER",
      "STO-0001",
      (id) => dispatchTransfer(now, actor("yadagiri.m"), id, {}, key()),
    ],
  ])
    inside(() => {
      const id = idOf(docType, reference);
      // The paper as it was one step before its last approval.
      db.prepare(
        "UPDATE wf_instances SET status='RETURNED' WHERE doc_id=? AND doc_type=?",
      ).run(id, docType);
      refuses(
        () => run(id),
        422,
        /^Not (allocated|dispatched).* sends it again$/,
      );
    });
});
test("a late step is told: the person, and after two days the next one up", () =>
  inside(() => {
    const at = (time) => moment(time),
      told = (who, deps, project = lake) =>
        invNeeds(deps, actor(who), project)
          .filter((r) => r.id.startsWith("inv-late:"))
          .map((r) => [r.title, r.detail]);
    // The step waits since 18 Dec, 7 am.
    assert.equal(
      read(adjust, "ADJ-0001").waitingWith.dueBy,
      "2026-12-19T01:30:00.000Z",
    );
    assert.deepEqual(told("mahesh.r", at("2026-12-20T01:29:59Z")), []);
    const late = at("2026-12-20T01:30:00Z"),
      line = [
        "ADJ-0001 · Waiting 2 days",
        "Adjustment or write-off · With Ramesh P",
      ];
    assert.deepEqual(told("mahesh.r", late), [line]);
    for (const who of ["ramesh.p", "naresh.p", "suresh.b", "kiran.j"])
      assert.deepEqual(told(who, late), [], who);
    // Finance has a step of its own: the CFO is told, without the paper.
    decide(late, "ramesh.p", adjust, adj());
    const later = at("2026-12-22T01:30:00Z");
    assert.deepEqual(told("mahesh.r", later), []);
    assert.deepEqual(told("suresh.b", later), [
      ["ADJ-0001 · Waiting 2 days", "Adjustment or write-off · With Lakshmi V"],
    ]);
  }));
test("the approvals of a person come in three groups with the fact that decides", () =>
  inside(() => {
    const of = (who, projectId) =>
      listApprovals(now, actor(who), { projectId });
    const [a] = of("ramesh.p").approve;
    assert.deepEqual(
      [a.reference, a.fact, a.valuePaise, a.photos, a.kind, a.by],
      [
        "ADJ-0001",
        "20 mm aggregate −6.400 m³",
        928000,
        1,
        "APPROVE",
        "Naresh P",
      ],
    );
    assert.deepEqual(of("ramesh.p").check, []);
    assert.deepEqual(of("lakshmi.v").approve, []);
    decide(now, "ramesh.p", adjust, adj());
    assert.equal(of("lakshmi.v").approve[0].kind, "FINANCE");
    // What was handed over waits for the person who got it.
    db.prepare(
      "UPDATE inv_issue_slips SET acknowledged_at=NULL,acknowledged_by=NULL WHERE reference='ISS-0001'",
    ).run();
    const [slip] = of("kiran.j").acknowledge;
    assert.deepEqual(
      [slip.reference, slip.docType, /TMT/.test(slip.fact)],
      ["ISS-0001", "INV_ISSUE", true],
    );
    db.prepare(
      "UPDATE inv_transfers SET state='RECEIVED',received_at='2026-12-18T05:00:00.000Z',received_by='CLS:naresh.p' WHERE reference='STO-0001'",
    ).run();
    assert.deepEqual(
      of("kiran.j").acknowledge.map((r) => r.reference),
      ["ISS-0001", "STO-0001"],
    );
    refuses(() => of("kiran.j", "NH44-B"), 403, /./);
    refuses(() => of("kavitha.n"), 403, /./);
  }));
test("the day of each Storekeeper", () => {
  const day = (who, query) =>
    Object.fromEntries(
      myStoresDay(now, actor(who), query).sections.map((x) => [
        x.key,
        x.rows.map((r) => r.title),
      ]),
    );
  assert.deepEqual(day("naresh.p"), {
    deliveries: [],
    receipts: ["GRN-0003"],
    allocate: ["SRQ-0014"],
    transfers: ["STO-0001"],
    awaited: [],
    passes: ["GP-0001"],
    counts: [],
    out: ["Cement OPC 53 grade", "M-sand"],
  });
  const other = myStoresDay(now, actor("yadagiri.m"));
  assert.equal(other.count, 2);
  const [late] = other.sections[0].rows;
  assert.match(late.detail, /OPN-0002/);
  assert.equal(late.lateDays, 8);
  assert.equal(
    other.sections.find((x) => x.key === "transfers").rows[0].status,
    "Dispatched",
  );
  // One store alone.
  assert.deepEqual(day("naresh.p", { storeId: storeId("LVR-YD") }).out, [
    "M-sand",
  ]);
  assert.deepEqual(day("naresh.p", { storeId: storeId("LVR-YD") }).receipts, [
    "GRN-0003",
  ]);
  refuses(() => day("naresh.p", { storeId: storeId("NH44-MS") }), 403, /./);
  refuses(() => day("kavitha.n"), 403, /./);
  // The same list stands in the person's own day.
  const part = myDay(now, actor("naresh.p"), lake).sections.find(
    (x) => x.code === "inv",
  );
  assert.deepEqual(
    [part.title, part.count, part.rows.length, part.link],
    ["Stores", 6, 5, "/inv/my-day?project=LVR-A"],
  );
  assert.equal(
    myDay(now, actor("kavitha.n"), "all").sections.some(
      (x) => x.code === "inv",
    ),
    false,
  );
});
test("a paper ends with its protocol in print", () =>
  inside(() => {
    const who = actor("ramesh.p"),
      g = { deps: now, actor: who, s, projectId: lake },
      lines = () => approvalsOf(g, [adjust], adj());
    assert.deepEqual(lines()[0], [
      "Generated by",
      "Naresh P, Storekeeper, 18 Dec 2026, 7:00 am",
    ]);
    assert.deepEqual(lines().at(-1), [
      "Not final",
      "Stock and cost do not change until Lakshmi V approves",
    ]);
    // The person who prints it is not its maker.
    assert.deepEqual(makerOf(g, adjust, adj()), {
      name: "Naresh P",
      designation: "Storekeeper",
      at: "18 Dec 2026, 7:00 am",
    });
    decide(now, "ramesh.p", adjust, adj());
    decide(now, "lakshmi.v", adjust, adj());
    assert.deepEqual(
      lines()
        .slice(1, 3)
        .map(([label, text]) => [label, text.split(", ")[0]]),
      [
        ["Approved by", "Ramesh P"],
        ["Approved by", "Lakshmi V"],
      ],
    );
    assert.equal(
      approvalsOf(g, ["INV_GRN"], idOf("INV_GRN", "GRN-0002"))[1].join(" "),
      "Checked by Kiran J, Site Engineer, 12 Dec 2026, 4:30 pm (measured 276.200 m³)",
    );
  }));
test("the routes, the audit trail with web and phone, and the prints", async () => {
  assert.deepEqual(
    ["Mozilla/5.0 (Linux; Android 15) Mobile", "Mozilla/5.0 (X11)", null].map(
      channelOf,
    ),
    ["PHONE", "WEB", "WEB"],
  );
  const [pm, keeper, outsider] = [
      await login("ramesh.p"),
      await login("naresh.p"),
      await login("kavitha.n"),
    ],
    id = adj(),
    query = `docType=${adjust}&docId=${id}`;
  for (const path of [
    "inv/approvals",
    "inv/approval-rules",
    "inv/my-day",
    `inv/adjustments/${id}/print`,
    "workflow/protocol?" + query,
  ])
    await outsider(path, "GET", undefined, 403);
  assert.equal((await pm("inv/approvals")).approve.length, 1);
  assert.equal((await keeper("inv/my-day")).count, 6);
  assert.equal(
    (await pm("workflow/protocol/mine?projectId=" + lake)).some(
      (d) => d.docNo === "ADJ-0001",
    ),
    true,
  );
  const p = await pm("workflow/protocol?" + query);
  assert.equal(p.steps[2].kind, "APPROVE");
  assert.equal(
    (await pm("workflow/protocol/signoff?" + query)).generatedBy.name,
    "Naresh P",
  );
  const act = (caller, body, status) =>
    caller(`workflow/tasks/${p.taskId}/act`, "POST", body, status);
  await act(keeper, { action: "approve" }, 403);
  const back = await act(pm, {
    action: "return",
    comment: "Measure the stack again with the SE",
  });
  assert.equal(back.status, "RETURNED");
  const again = await keeper(
    `workflow/instances/${p.instanceId}/resubmit`,
    "POST",
    {},
  );
  assert.equal(again.cycle, 2);
  const pdf = await pm(`inv/adjustments/${id}/print`);
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  const trail = await pm(
    `core/audit/record?entityType=inv_adjustments&entityId=${id}`,
  );
  const actions = trail.map((r) => r.action);
  for (const word of ["create", "submit", "return", "resubmit", "download"])
    assert.ok(actions.includes(word), word);
  const sent = trail.find((r) => r.action === "return");
  assert.deepEqual(
    [sent.by, sent.designation, sent.channel],
    ["Ramesh P", "Project Manager", "WEB"],
  );
  assert.deepEqual(
    [sent.before.status, sent.after.status],
    ["SUBMITTED", "RETURNED"],
  );
  await outsider(
    `core/audit/record?entityType=inv_adjustments&entityId=${id}`,
    "GET",
    undefined,
    403,
  );
  // A Site Engineer reads the history without the amounts.
  const site = await login("kiran.j"),
    plain = await site(
      `core/audit/record?entityType=inv_adjustments&entityId=${id}`,
    );
  assert.equal(
    plain.some((r) => JSON.stringify(r).includes("_paise")),
    false,
  );
  assert.ok(verifyAudit(db, "CLS"));
});
