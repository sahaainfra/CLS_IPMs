import { seedOrderTerms, seedTermsLibrary } from "./procTerms.js";
import { logFollowUp } from "../../src/server/modules/proc/followUps.js";
import { readFileSync } from "node:fs";
import { saveProfile } from "../../src/server/modules/core/signatures.js";
import { signatureOption } from "../../src/shared/signatures.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import {
  importOpening,
  listOpening,
} from "../../src/server/modules/proc/openingOrders.js";
import {
  addLine,
  generatePlan,
  submitPlan,
} from "../../src/server/modules/proc/plans.js";
import {
  changeIndent,
  createIndent,
  splitIndent,
  submitIndent,
} from "../../src/server/modules/proc/indents.js";
import {
  changeOrder,
  createOrder,
  issueOrder,
  ordersFromComparison,
  saveTerms,
  submitOrder,
} from "../../src/server/modules/proc/orders.js";
import { amendOrder } from "../../src/server/modules/proc/orderRevisions.js";
import {
  createComparison,
  submitComparison,
} from "../../src/server/modules/proc/comparisons.js";
import {
  addQuote,
  closeRfq,
  createRfq,
  sendRfq,
} from "../../src/server/modules/proc/rfqs.js";
import {
  approveVendor,
  vendorByCode,
} from "../../src/server/modules/proc/vendors.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  comparisonType,
  indentType,
  openingType,
  orderPrefix,
  orderType,
  planType,
  releaseType,
  revisionType,
} from "../../src/shared/procurement.js";
import { repository } from "../../src/server/modules/core/numbering/repository.js";
// The approved vendor list: the categories each vendor supplies.
const approved = {
  CEM: ["GCA", "KCD", "NCT"],
  STL: ["DTT", "RSS"],
  AGG: ["SKA"],
  WPR: ["SRW"],
  BRG: ["ABJ"],
  HIR: ["KEH"],
  SRV: ["SVT"],
};
// Every quantity, rate and date here is invented demo data.
const tmt = "TMT Fe550D · Reinforcement";
const opening = [
  {
    projectId: "LVR-A",
    vendor: "DTT",
    wbs: "LVR-A.04.002",
    quantity: "2118.000",
    rate: "66950.00",
    orderedOn: "2026-04-06",
    open: "0",
    dueOn: "2026-11-30",
  },
  {
    projectId: "NH44-B",
    vendor: "RSS",
    wbs: "NH44-B.02",
    quantity: "161.000",
    rate: "61800.00",
    orderedOn: "2026-07-06",
    // The last lorry was due on 10 Dec and has not come.
    open: "12.000",
    dueOn: "2026-12-10",
  },
];
// The purchase plans of January 2027. Cement is planned in bags, the unit of
// the budget: 640 t are 12,800 bags of 50 kg and 161.280 t are 3,225.600 bags.
const plans = [
  {
    projectId: "LVR-A",
    maker: "sunil.t",
    approvals: [
      ["rajesh.b", "2026-12-12T04:00:00Z"],
      ["ramesh.p", "2026-12-15T05:00:00Z"],
    ],
    lines: [
      ["LVR-A.01", "Cement OPC 53 grade", 12800000, "2027-01-04", "CEM"],
      ["LVR-A.04.002", tmt, 46800, "2027-01-06", "STL"],
      ["LVR-A.01", "20 mm aggregate", 200000, "2027-01-02", "AGG"],
      ["LVR-A.01", "M-sand", 860000, "2027-01-01", "AGG"],
      [
        "LVR-A.05.007",
        "APP waterproofing membrane 4 mm",
        1850000,
        "2027-01-25",
        "WPR",
        "m²",
      ],
    ],
  },
  {
    projectId: "NH44-B",
    maker: "anand.k",
    approvals: [["rajesh.b", "2026-12-14T06:00:00Z"]],
    lines: [
      ["NH44-B.02", tmt, 46080, "2027-01-05", "STL"],
      ["NH44-B.01", "Bulk cement", 3225600, "2027-01-05", "CEM"],
      [
        "NH44-B.05",
        "Elastomeric bearing 500 × 400",
        40000,
        "2027-02-15",
        "BRG",
        "no.",
      ],
      ["NH44-B.04.001", "Concrete pump", 1000, "2027-01-05", "HIR"],
    ],
  },
];
// The company's standard terms of a purchase order: heading, then its clauses.
const standardTerms = [
  "Quality",
  "The goods follow the description, the grade and the standard written on this order.",
  "A test certificate comes with every lot.",
  "",
  "Delivery",
  "The goods come on the dates of the delivery schedule. The site is told one day before.",
  "Quantity and quality are checked at the site. A difference is told to the vendor on the same day.",
  "",
  "Bills",
  "Each bill names this order and the delivery note.",
].join("\n");
// Vendor, rate, freight and days of credit. Cement is bought in bags of 50 kg:
// 20 bags are a tonne, so ₹309.00 a bag is ₹6,180.00 a tonne.
const twoSteel = "Only two approved steel vendors",
  requests = [
    // The aggregate of November, for the order of 2 December.
    {
      n: 27,
      projectId: "LVR-A",
      buyer: "sunil.t",
      indent: "MR-0181",
      sent: "2026-11-16",
      closed: "2026-11-20",
      days: 7,
      reason: "Only one approved aggregate vendor",
      quotes: [["SKA", 145000, 0, 45]],
      statement: {
        n: 16,
        made: "2026-11-23",
        approvals: [
          ["rajesh.b", "2026-11-24T05:00:00Z"],
          ["ramesh.p", "2026-11-24T10:00:00Z"],
          ["lakshmi.v", "2026-11-25T06:00:00Z"],
        ],
      },
      order: {
        n: 398,
        made: "2026-12-01T06:00:00Z",
        sent: "2026-12-01T07:00:00Z",
        approvals: [
          ["rajesh.b", "2026-12-01T10:00:00Z"],
          ["lakshmi.v", "2026-12-02T05:00:00Z"],
        ],
        milli: 280000,
        days: ["2026-12-05", "2026-12-12", "2026-12-19", "2026-12-26"],
      },
    },
    {
      n: 31,
      projectId: "LVR-A",
      buyer: "sunil.t",
      indent: "MR-0198",
      sent: "2026-12-12",
      closed: "2026-12-15",
      days: 14,
      quotes: [
        ["GCA", 30900, 0, 45],
        ["KCD", 30750, 450, 30],
        ["NCT", 31050, 0, 45],
      ],
      statement: {
        n: 18,
        made: "2026-12-15",
        approvals: [
          ["rajesh.b", "2026-12-16T04:30:00Z"],
          ["ramesh.p", "2026-12-16T06:00:00Z"],
          ["lakshmi.v", "2026-12-16T08:00:00Z"],
          ["mahesh.r", "2026-12-16T11:00:00Z"],
        ],
      },
      // 160.000 t a week are 3,200 bags.
      order: {
        n: 412,
        made: "2026-12-17T04:00:00Z",
        sent: "2026-12-17T04:15:00Z",
        approvals: [
          ["rajesh.b", "2026-12-17T06:00:00Z"],
          ["lakshmi.v", "2026-12-17T09:30:00Z"],
        ],
        issued: "2026-12-17T11:00:00Z",
        milli: 3200000,
        days: ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"],
      },
    },
    {
      n: 32,
      projectId: "LVR-A",
      buyer: "sunil.t",
      indent: "MR-0203",
      sent: "2026-12-15",
      closed: "2026-12-16",
      days: 10,
      reason: twoSteel,
      terms: "TMT bars of a primary maker",
      quotes: [
        ["DTT", 6990000, 0, 45],
        ["RSS", 7045000, 60000, 45],
      ],
      statement: {
        n: 19,
        made: "2026-12-16",
        approvals: [
          ["rajesh.b", "2026-12-17T04:30:00Z"],
          ["ramesh.p", "2026-12-17T06:30:00Z"],
          ["lakshmi.v", "2026-12-17T09:00:00Z"],
        ],
      },
      // A draft: it waits for Rev 1 of the budget.
      order: { n: 415, made: "2026-12-17T10:00:00Z" },
    },
    {
      n: 34,
      projectId: "NH44-B",
      buyer: "anand.k",
      indent: "MR-0210",
      sent: "2026-12-14",
      closed: "2026-12-16",
      days: 10,
      reason: twoSteel,
      terms: "Delivered to Kurnool",
      quotes: [
        ["RSS", 6240000, 0, 45],
        ["DTT", 6190000, 135000, 45],
      ],
      statement: {
        n: 21,
        made: "2026-12-16",
        approvals: [["rajesh.b", "2026-12-17T05:00:00Z"]],
      },
    },
  ];
// The machine on hire and the test of the bridge, both without a statement.
const outside = [
  {
    n: 9,
    type: "SERVICE",
    vendor: "SVT",
    made: "2026-12-09T05:00:00Z",
    reason: "Only approved testing firm near the pile group",
    line: {
      wbsCode: "NH44-B.03.002",
      resource: "Routine load test on pile",
      detail: "Routine load test on pile P5",
      basis: "LUMP",
      ratePaise: 48000000,
      gstCode: "GST18",
    },
    approvals: [
      ["rajesh.b", "2026-12-09T10:00:00Z"],
      ["venkat.s", "2026-12-10T06:00:00Z"],
      ["lakshmi.v", "2026-12-11T05:00:00Z"],
    ],
  },
  {
    n: 21,
    type: "HIRE",
    vendor: "KEH",
    made: "2026-12-16T05:00:00Z",
    reason: "Only hire firm in Kurnool with a 36 m boom free in January",
    constraint: "Pier P8 shaft: second concrete pump",
    line: {
      wbsCode: "NH44-B.04.001",
      resource: "Concrete boom pump 36 m, hire",
      detail: "Concrete boom pump 36 m",
      basis: "MONTH",
      quantityMilli: 1000,
      ratePaise: 32000000,
      startDate: "2027-01-05",
      operator: true,
      fuelBy: "US",
      gstCode: "GST18",
    },
    // Lakshmi V has not decided yet.
    approvals: [
      ["rajesh.b", "2026-12-16T09:00:00Z"],
      ["venkat.s", "2026-12-17T06:00:00Z"],
    ],
  },
];
// Two people keep a signature that says SAMPLE SIGNATURE. The owner's switch is on in the demo.
function signaturesOf(deps, s, people) {
  if (
    s.one(
      "SELECT 1 FROM ui_options WHERE company_id=? AND code=?",
      s.c,
      signatureOption,
    )
  )
    return;
  store(deps, people["rajesh.b"]).save("ui_options", {
    code: signatureOption,
    enabled: 1,
  });
  for (const [login, actor] of Object.entries(people))
    saveProfile(deps, actor, {
      kind: "DRAWN",
      image: readFileSync(
        new URL("signature-" + login.split(".")[0] + ".png", import.meta.url),
      ),
    });
}
export function seedProcRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-14T05:00:00Z";
    const deps = withBudget(
        withProc({ db, config, clock: () => Date.parse(at) }),
      ),
      s = store(deps, { companyId: "CLS" }),
      person = (login) => s.person("CLS:" + login),
      f = workflow(deps);
    const count = () => s.one("SELECT total_changes() n").n,
      before = count();
    const [rajesh, lakshmi, mahesh] = ["rajesh.b", "lakshmi.v", "mahesh.r"].map(
      person,
    );
    const list = { s: store(deps, rajesh), actor: rajesh };
    for (const [category, codes] of Object.entries(approved))
      for (const code of codes)
        approveVendor(list, {
          vendorId: vendorByCode(s, code).id,
          category,
          termCode: ["CEM", "STL"].includes(category) ? "SUP-45" : "",
        });
    for (const { projectId, ...row } of opening) {
      if (listOpening(deps, rajesh, projectId).rows.length) continue;
      const item = s.one(
        "SELECT code FROM mdm_items WHERE company_id=? AND project_id=? AND name=?",
        s.c,
        projectId,
        tmt,
      );
      at = "2026-12-14T05:00:00Z";
      const answer = importOpening(
        deps,
        rajesh,
        {
          projectId,
          dryRun: false,
          rows: [{ ...row, item: item?.code, unit: "MT" }],
        },
        "demo-OPN-" + projectId,
      );
      for (const [who, time] of [
        [lakshmi, "05:30:00"],
        [mahesh, "09:00:00"],
      ]) {
        at = "2026-12-15T" + time + "Z";
        const { taskId } = f.protocol(who, {
          docType: openingType,
          docId: answer.orders[0].id,
        });
        f.transition(
          who,
          taskId,
          "act",
          { action: "approve", comment: "Checked with the order" },
          "demo-OPN-" + projectId + "-" + who.userId,
        );
      }
    }
    for (const { projectId, maker, approvals, lines } of plans) {
      const buyer = person(maker);
      if (
        s.one(
          "SELECT 1 FROM proc_purchase_plans WHERE company_id=? AND project_id=? AND month='2027-01'",
          s.c,
          projectId,
        )
      )
        continue;
      at = "2026-12-11T05:00:00Z";
      const key = "demo-PPL-" + projectId;
      const { id } = generatePlan(
        deps,
        buyer,
        { projectId, month: "2027-01", empty: true },
        key,
      );
      for (const [
        wbsCode,
        name,
        quantityMilli,
        needBy,
        category,
        unit,
      ] of lines)
        addLine(deps, buyer, id, {
          wbsCode,
          itemCode: s.one(
            "SELECT code FROM mdm_items WHERE company_id=? AND project_id=? AND name=?",
            s.c,
            projectId,
            name,
          )?.code,
          description: unit && name,
          quantityMilli,
          needBy,
          category,
          unit,
        });
      submitPlan(deps, buyer, id, key + "-submit");
      for (const [who, time] of approvals) {
        at = time;
        const { taskId } = f.protocol(person(who), {
          docType: planType,
          docId: id,
        });
        f.transition(
          person(who),
          taskId,
          "act",
          { action: "approve" },
          key + "-" + who,
        );
      }
    }
    const clock = (time) => {
      at = time;
    };
    seedTermsLibrary(deps, person, clock);
    // The numbers of the demo have gaps: other sites used them.
    const number = (prefix, n) => {
      const repo = repository(db, rajesh, new Date(at).toISOString()),
        series = repo.series(prefix),
        counter = repo.counter(series.id, "", "");
      if (counter) repo.advanceCounter(counter, {}, n);
      repo.advanceSeries(series, n);
    };
    if (!s.one("SELECT 1 FROM proc_indents WHERE company_id=? LIMIT 1", s.c)) {
      const planLine = (plan, description) =>
        s.one(
          "SELECT l.id FROM proc_purchase_plan_lines l JOIN proc_purchase_plans p ON p.id=l.plan_id WHERE l.company_id=? AND p.reference=? AND l.description=?",
          s.c,
          plan,
          description,
        ).id;
      const raise = (n, time, who, plan, item, ratePaise) => {
        at = time;
        number("MR", n);
        return createIndent(
          deps,
          person(who),
          { planLineId: planLine(plan, item), ratePaise },
          "demo-MR-" + n,
        );
      };
      const decide = (indent, who, time, comment, action = "approve") => {
        at = time;
        const { taskId } = f.protocol(person(who), {
          docType: indentType,
          docId: indent.id,
        });
        f.transition(
          person(who),
          taskId,
          "act",
          { action, comment },
          "demo-" + indent.reference + "-" + who + "-" + time,
        );
      };
      const send = (indent, who, time) => {
        at = time;
        submitIndent(
          deps,
          person(who),
          indent.id,
          "demo-" + indent.reference + time,
        );
      };
      at = "2026-11-12T06:00:00Z";
      number("MR", 181);
      const stone = createIndent(
        deps,
        person("kiran.j"),
        {
          projectId: "LVR-A",
          needBy: "2026-12-05",
          purpose: "Slabs of December",
          lines: [
            {
              wbsCode: "LVR-A.01",
              itemCode: s.one(
                "SELECT code FROM mdm_items WHERE company_id=? AND project_id='LVR-A' AND name='20 mm aggregate' AND in_use=1",
                s.c,
              ).code,
              quantityMilli: 1120000,
            },
          ],
        },
        "demo-MR-181",
      );
      send(stone, "kiran.j", "2026-11-12T06:05:00Z");
      decide(stone, "ramesh.p", "2026-11-13T05:00:00Z");
      decide(stone, "lakshmi.v", "2026-11-14T05:00:00Z");
      const cement = raise(
        198,
        "2026-12-11T06:00:00Z",
        "kiran.j",
        "PPL-0005",
        "Cement",
      );
      send(cement, "kiran.j", "2026-12-11T06:05:00Z");
      decide(cement, "ramesh.p", "2026-12-12T04:30:00Z");
      decide(cement, "lakshmi.v", "2026-12-12T06:00:00Z");
      // One indent of 46.800 MT. The budget allows 22.000 MT of it now.
      const steel = raise(
        203,
        "2026-12-12T05:00:00Z",
        "kiran.j",
        "PPL-0005",
        tmt,
      );
      splitIndent(
        deps,
        person("kiran.j"),
        steel.id,
        { lineId: steel.lines[0].id, qtyNow: 22000 },
        "demo-MR-204",
      );
      send(steel, "kiran.j", "2026-12-12T05:10:00Z");
      raise(
        205,
        "2026-12-12T07:00:00Z",
        "sunil.t",
        "PPL-0005",
        "APP waterproofing membrane 4 mm",
        20800,
      );
      raise(
        207,
        "2026-12-12T08:00:00Z",
        "gopal.k",
        "PPL-0006",
        "Elastomeric bearing 500 × 400",
      );
      const piers = raise(
        210,
        "2026-12-12T09:00:00Z",
        "gopal.k",
        "PPL-0006",
        tmt,
      );
      send(piers, "gopal.k", "2026-12-12T09:05:00Z");
      decide(piers, "venkat.s", "2026-12-12T11:00:00Z");
      decide(
        piers,
        "lakshmi.v",
        "2026-12-13T05:00:00Z",
        "Split P7 and P8 by delivery date",
        "return",
      );
      at = "2026-12-13T07:00:00Z";
      changeIndent(deps, person("gopal.k"), piers.id, {
        version: s.find("proc_indents", piers.id).version,
        needBy: piers.needBy,
        purpose: "Pier P7 by 5 Jan 2027 · Pier P8 by 12 Jan 2027",
        lines: piers.lines,
      });
      send(piers, "gopal.k", "2026-12-13T07:05:00Z");
      decide(piers, "venkat.s", "2026-12-13T10:00:00Z");
      decide(piers, "lakshmi.v", "2026-12-14T06:00:00Z");
      decide(steel, "ramesh.p", "2026-12-15T06:00:00Z");
      decide(steel, "lakshmi.v", "2026-12-15T08:00:00Z");
    }
    if (!s.one("SELECT 1 FROM proc_rfqs WHERE company_id=? LIMIT 1", s.c))
      for (const r of requests) {
        const buyer = person(r.buyer),
          lines = s.all(
            "SELECT l.id FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id WHERE i.company_id=? AND i.reference=? AND l.deleted_at IS NULL",
            s.c,
            r.indent,
          );
        at = r.sent + "T10:00:00Z";
        number("RFQ", r.n);
        const rfq = createRfq(
          deps,
          buyer,
          {
            projectId: r.projectId,
            lines: lines.map((l) => l.id),
            vendors: r.quotes.map(([code]) => vendorByCode(s, code).id),
            closesOn: r.closed,
            reason: r.reason,
            terms: r.terms,
          },
          "demo-RFQ-" + r.n,
        );
        sendRfq(deps, buyer, rfq.id);
        at = r.closed + "T05:00:00Z";
        for (const [code, ratePaise, freightPaise, creditDays] of r.quotes)
          addQuote(deps, buyer, rfq.id, {
            vendorId: vendorByCode(s, code).id,
            validTo: "2027-01-31",
            creditDays,
            deliveryDays: r.days,
            lines: [
              {
                lineId: rfq.lines[0].id,
                ratePaise,
                freightPaise,
                gstCode: "GST18",
              },
            ],
          });
        closeRfq(deps, buyer, rfq.id);
      }
    at = "2026-12-14T05:00:00Z";
    signaturesOf(deps, s, { "rajesh.b": rajesh, "lakshmi.v": lakshmi });
    for (const { statement: c, n, order, ...r } of requests) {
      const reference = "CS-" + String(c.n).padStart(4, "0"),
        buyer = person(r.buyer),
        key = "demo-" + reference;
      if (
        s.one(
          "SELECT 1 FROM proc_comparisons WHERE company_id=? AND reference=?",
          s.c,
          reference,
        )
      )
        continue;
      at = c.made + "T09:00:00Z";
      number("CS", c.n);
      const { id } = createComparison(
        deps,
        buyer,
        "RFQ-" + String(n).padStart(4, "0"),
        key,
      );
      submitComparison(deps, buyer, id, key + "-submit");
      for (const [who, time] of c.approvals) {
        at = time;
        const { taskId } = f.protocol(person(who), {
          docType: comparisonType,
          docId: id,
        });
        f.transition(
          person(who),
          taskId,
          "act",
          { action: "approve" },
          key + "-" + who,
          // The approver's own act of the story: it places the signature.
          "demo",
        );
      }
    }
    at = "2026-12-01T05:00:00Z";
    if (!s.one("SELECT 1 FROM proc_term_templates WHERE company_id=?", s.c))
      saveTerms(deps, rajesh, { type: "PO", terms: standardTerms });
    for (const { statement: c, order: o, buyer: login } of requests) {
      const reference = o && "PO-" + String(o.n).padStart(4, "0"),
        buyer = person(login),
        key = "demo-" + reference;
      if (
        !o ||
        s.one(
          "SELECT 1 FROM proc_orders WHERE company_id=? AND reference=?",
          s.c,
          reference,
        )
      )
        continue;
      at = o.made;
      number("PO", o.n);
      const {
        orders: [made],
      } = ordersFromComparison(
        deps,
        buyer,
        "CS-" + String(c.n).padStart(4, "0"),
        key,
      );
      if (!o.sent) continue;
      changeOrder(deps, buyer, made.id, {
        version: made.version,
        paymentTermId: made.paymentTerm.id,
        priceBasis: made.priceBasis,
        lines: made.lines.map((l) => ({
          ...l,
          schedule: o.days.map((dueOn) => ({ dueOn, quantityMilli: o.milli })),
        })),
      });
      at = o.sent;
      submitOrder(deps, buyer, made.id, key + "-submit");
      for (const [who, time] of o.approvals) {
        at = time;
        const { taskId } = f.protocol(person(who), {
          docType: releaseType,
          docId: made.id,
        });
        f.transition(
          person(who),
          taskId,
          "act",
          { action: "approve" },
          key + "-" + who,
          "demo",
        );
      }
      if (o.issued) {
        at = o.issued;
        issueOrder(deps, buyer, made.id);
      }
    }
    for (const o of outside) {
      const prefix = orderPrefix[o.type],
        reference = prefix + "-" + String(o.n).padStart(4, "0"),
        key = "demo-" + reference,
        buyer = person("anand.k");
      if (
        s.one(
          "SELECT 1 FROM proc_orders WHERE company_id=? AND reference=?",
          s.c,
          reference,
        )
      )
        continue;
      at = o.made;
      number(prefix, o.n);
      const { id } = createOrder(
        deps,
        buyer,
        {
          projectId: "NH44-B",
          type: o.type,
          vendorId: vendorByCode(s, o.vendor).id,
          reason: o.reason,
          constraintId:
            o.constraint &&
            s.one(
              "SELECT id FROM plan_constraints WHERE company_id=? AND project_id='NH44-B' AND title=? AND deleted_at IS NULL",
              s.c,
              o.constraint,
            )?.id,
          lines: [o.line],
        },
        key,
      );
      submitOrder(deps, buyer, id, key + "-submit");
      for (const [who, time] of o.approvals) {
        at = time;
        const { taskId } = f.protocol(person(who), {
          docType: orderType,
          docId: id,
        });
        f.transition(
          person(who),
          taskId,
          "act",
          { action: "approve" },
          key + "-" + who,
          "demo",
        );
      }
    }
    seedOrderTerms(deps, person, clock);
    // The calls to the vendors: two loads that came, and a late truck.
    for (const [reference, who, dueOn, time, call] of [
      [
        "PO-0398",
        "sunil.t",
        "2026-12-05",
        "2026-12-05T11:30:00Z",
        { note: "Delivered at site", vendorDeliveredQty: 280 },
      ],
      [
        "PO-0398",
        "sunil.t",
        "2026-12-12",
        "2026-12-12T11:30:00Z",
        { note: "Delivered at site", vendorDeliveredQty: 280 },
      ],
      [
        "OPN-0002",
        "anand.k",
        "2026-12-10",
        "2026-12-16T05:30:00Z",
        {
          note: "Truck loaded, promised 19 Dec",
          promisedDate: "2026-12-19",
        },
      ],
    ]) {
      const row = s.one(
        `SELECT s.id,l.order_id FROM proc_order_schedules s JOIN proc_order_lines l ON l.id=s.order_line_id JOIN proc_orders o ON o.id=l.order_id
         WHERE s.company_id=? AND o.reference=? AND s.due_on=? AND s.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM proc_followups f WHERE f.schedule_id=s.id)`,
        s.c,
        reference,
        dueOn,
      );
      if (!row) continue;
      at = time;
      logFollowUp(deps, person(who), row.order_id, {
        scheduleId: row.id,
        ...call,
      });
    }
    // The change that waits for the Project Manager.
    const aggregate = s.one(
      "SELECT * FROM proc_orders WHERE company_id=? AND reference='PO-0398'",
      s.c,
    );
    if (
      !s.one(
        "SELECT 1 FROM proc_order_revisions WHERE company_id=? AND order_id=?",
        s.c,
        aggregate.id,
      )
    ) {
      const buyer = person("sunil.t"),
        key = "demo-PO-0398-rev-1";
      at = "2026-12-16T04:30:00Z";
      const { change, lines } = amendOrder(
        deps,
        buyer,
        aggregate.id,
        {
          reasonType: "QTY_CHANGE",
          reason: "Slabs 12 to 14 Tower B brought forward",
        },
        key,
      );
      const { change: next } = changeOrder(
        deps,
        buyer,
        aggregate.id,
        {
          version: change.version,
          paymentTermId: change.paymentTermId,
          priceBasis: change.priceBasis,
          deliveryTerm: change.deliveryTerm,
          lines: lines.map((l) => ({
            ...l,
            quantityMilli: 1320000,
            schedule: [
              ...l.schedule,
              { dueOn: "2027-01-02", quantityMilli: 200000 },
            ],
          })),
        },
        key + "-lines",
      );
      at = "2026-12-16T05:00:00Z";
      submitOrder(deps, buyer, aggregate.id, key + "-submit");
      at = "2026-12-16T09:00:00Z";
      const { taskId } = f.protocol(rajesh, {
        docType: revisionType,
        docId: next.id,
      });
      f.transition(
        rajesh,
        taskId,
        "act",
        { action: "approve" },
        key + "-rajesh.b",
        "demo",
      );
    }
    return count() - before;
  });
}
