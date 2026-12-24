import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  createChange,
  withdrawChange,
  withFinance,
} from "../../src/server/modules/fin/changes.js";
import { provisionFinance } from "../../src/server/modules/fin/service.js";
import { kinds } from "../../src/server/modules/fin/kinds.js";
import { proposeCodes } from "../../src/server/modules/fin/wbsMapping.js";
import {
  budgetScope,
  createBudgetService,
  current,
  documents,
  effective,
  mapping,
  submit,
  withBudget,
} from "../../src/server/modules/bud/service.js";
import { changeType } from "../../src/shared/finance.js";
// Every number, rate and registration here is invented demo data.
const both = { PROJECT: "MANDATORY", WBS: "MANDATORY" };
const tds = (code, section, nature, individualMilli, otherMilli, more) => [
  "TDS_SECTION",
  code,
  {
    section,
    // The Act of 2025 puts tax deducted at source in section 393. The entry in
    // its tables is for the tax adviser to fill in.
    section2025: more?.law === "GST" ? "" : "393",
    nature,
    individualMilli,
    otherMilli,
    effectiveFrom: "2026-04-01",
    ...more,
  },
];
const opening = [
  tds("194C", "194C", "Contractors", 1000, 2000),
  tds("194J-PROF", "194J", "Professional fees", 10000, 10000),
  tds("194J-TECH", "194J", "Technical services", 2000, 2000),
  tds("194I-PLANT", "194I", "Rent of plant and machinery", 2000, 2000),
  tds("194I-LAND", "194I", "Rent of land and building", 10000, 10000),
  tds("194Q", "194Q", "Purchase of goods", 100, 100, {
    thresholdPaise: 500000000,
  }),
  tds("194H", "194H", "Commission", 2000, 2000),
  tds("GST-TDS", "GST TDS", "Deducted by government clients", 2000, 2000, {
    law: "GST",
  }),
  // Form numbers of the Income-tax Rules, 2026, for the tax adviser to confirm.
  ...[
    ["130", "16", "Salary certificate", "CERTIFICATE"],
    ["131", "16A", "Certificate for payments other than salary", "CERTIFICATE"],
    ["138", "24Q", "Quarterly statement for salaries", "STATEMENT"],
    [
      "140",
      "26Q",
      "Quarterly statement for payments to residents",
      "STATEMENT",
    ],
    [
      "144",
      "27Q",
      "Quarterly statement for payments to non-residents",
      "STATEMENT",
    ],
    ["143", "27EQ", "Quarterly statement of tax collected", "STATEMENT"],
    [
      "141",
      "26QB, 26QC, 26QD, 26QE",
      "Challan and statement for single payments",
      "CHALLAN",
    ],
  ].map(([code, oldCode, name, kind]) => [
    "TDS_FORM",
    code,
    { name, kind, oldCode, effectiveFrom: "2026-04-01" },
  ]),
  ["CURRENCY", "INR", { name: "Indian rupee", base: true }],
  ["CURRENCY", "USD", { name: "US dollar" }],
  ["CURRENCY", "EUR", { name: "Euro" }],
  [
    "EXCHANGE_RATE",
    "USD 2026-12-18",
    { ratePaise: 8462, source: "Demo rate, entered by hand" },
  ],
  [
    "EXCHANGE_RATE",
    "EUR 2026-12-18",
    { ratePaise: 8810, source: "Demo rate, entered by hand" },
  ],
  [
    "BANK",
    "HDFC0DEMO01",
    { bank: "HDFC Bank", branch: "Hyderabad", city: "Hyderabad" },
  ],
  [
    "BANK",
    "SBIN0DEMO02",
    { bank: "State Bank of India", branch: "Kurnool", city: "Kurnool" },
  ],
  [
    "BANK",
    "ICIC0DEMO03",
    { bank: "ICICI Bank", branch: "Hyderabad", city: "Hyderabad" },
  ],
  [
    "BANK_ACCOUNT",
    "HDFC-MAIN",
    {
      ifsc: "HDFC0DEMO01",
      type: "CURRENT",
      number: "00000000000417",
      account: "150002",
      main: true,
      projects: [],
    },
  ],
  [
    "BANK_ACCOUNT",
    "SBI-NH44",
    {
      ifsc: "SBIN0DEMO02",
      type: "CASH_CREDIT",
      number: "00000002290",
      account: "150002",
      projects: ["NH44-B"],
    },
  ],
  [
    "GST_SETTING",
    "36AAKCC4821M1Z3",
    {
      stateName: "Telangana",
      address: "Head office and Lakeview Residency, Hyderabad",
      projects: ["LVR-A"],
      worksGstCode: "GST18",
      effectiveFrom: "2025-04-01",
    },
  ],
  [
    "GST_SETTING",
    "37AAKCC4821M1Z1",
    {
      stateName: "Andhra Pradesh",
      address: "NH-44 site, Kurnool",
      projects: ["NH44-B"],
      worksGstCode: "GST18",
      clientTdsProjects: ["NH44-B"],
      effectiveFrom: "2025-04-01",
    },
  ],
  // The main entry of each document that waits in the posting queue today.
  ...[
    ["bill.client.certified", "Client bill certified", "140001", "400001"],
    ["fin.receipt.posted", "Receipt from a client", "150002", "140001"],
    ["fin.payment.posted", "Payment to a supplier", "230001", "150002"],
    ["pay.run.approved", "Salary run approved", "530001", "240002"],
    ["plant.hire.approved", "Plant hire bill approved", "560002", "230004"],
    [
      "plant.service_bill.approved",
      "Service bill of a machine approved",
      "560006",
      "230001",
    ],
    [
      "proj.advance.received",
      "Mobilisation advance received",
      "150002",
      "240001",
    ],
    [
      "proj.advance.recovered",
      "Mobilisation advance recovered",
      "240001",
      "140001",
    ],
  ].map(([event, name, debit, credit]) => [
    "POSTING_RULE",
    event,
    { name, debit, credit },
  ]),
  [
    "PAYMENT_TERM",
    "SUP-45",
    {
      name: "Supplier 45 days from goods received",
      days: 45,
      fromEvent: "GOODS_RECEIVED",
    },
  ],
  [
    "PAYMENT_TERM",
    "SUB-RA30",
    {
      name: "Subcontractor RA bill 30 days from certification",
      days: 30,
      fromEvent: "CERTIFICATION",
    },
  ],
  [
    "PAYMENT_TERM",
    "MOB-10",
    {
      name: "Mobilisation advance 10 % against a bank guarantee",
      fromEvent: "GUARANTEE",
      advanceMilli: 10000,
    },
  ],
  [
    "PAYMENT_TERM",
    "RET-5",
    {
      name: "Retention 5 %, released after the defects liability period",
      fromEvent: "DEFECTS_PERIOD",
      retentionMilli: 5000,
    },
  ],
  [
    "PAYMENT_TERM",
    "CLIENT-RA30",
    {
      name: "Client RA bill 30 days",
      days: 30,
      fromEvent: "CERTIFICATION",
    },
  ],
];
export function seedFinSetupRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-01T05:00:00Z";
    const deps = withBudget(
        withFinance({ db, config, clock: () => Date.parse(at) }),
      ),
      s = store(deps, { companyId: "CLS" }),
      person = (login) => s.person("CLS:" + login),
      f = workflow(deps);
    const count = () => s.one("SELECT total_changes() n").n,
      before = count();
    const [lakshmi, suresh, naveen, sravani, kavitha] = [
      "lakshmi.v",
      "suresh.b",
      "naveen.k",
      "sravani.t",
      "kavitha.n",
    ].map(person);
    provisionFinance(deps, lakshmi, opening);
    // The section each vendor falls under, and the term of the client contracts.
    const save = store(deps, lakshmi);
    for (const [code, tds] of [
      ["PILING", "194C"],
      ["TILES", "194Q"],
    ])
      for (const r of s.all(
        "SELECT * FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND COALESCE(json_extract(details,'$.tds'),'')=''",
        s.c,
        code,
      ))
        save.save(
          "mdm_catalog",
          { details: JSON.stringify({ ...JSON.parse(r.details), tds }) },
          r,
        );
    for (const r of s.all(
      "SELECT * FROM proj_contracts WHERE company_id=? AND payment_term IS NULL",
      s.c,
    ))
      save.save("proj_contracts", { payment_term: "CLIENT-RA30" }, r);
    // The categories of the Item Master of the demo.
    for (const [mapping, itemCategories] of [
      ["CEMENT", ["CEM"]],
      ["BLOCKS", ["BLK"]],
      ["SPARES", ["BRG"]],
      ["CONSUMABLE", ["CBL", "PIP", "WPR"]],
      ["STEEL", ["STL"]],
      ["AGGREGATE", ["AGG"]],
      ["EQUIPMENT", ["HIR"]],
      ["SERVICES", ["SRV"]],
    ]) {
      const kind = kinds.CATEGORY_MAPPING,
        old = kind.read(s, mapping);
      if (!old.itemCategories.length)
        kind.write(save, mapping, { ...old, itemCategories });
    }
    // The walk of the module makes the change requests itself.
    if (config.skipFinance) return count() - before;
    const change = (n, day, maker, body) => {
      at = "2026-12-" + day + "Z";
      return createChange(deps, maker, body, "demo-FMC-" + n);
    };
    const act = (day, who, c, action = "approve", comment = "Checked") => {
      at = "2026-12-" + day + "Z";
      const { taskId } = f.protocol(who, { docType: changeType, docId: c.id });
      f.transition(
        who,
        taskId,
        "act",
        { action, comment },
        "demo-" + c.reference + "-" + who.userId,
      );
    };
    const approve = (c, checked, approved) => {
      act(checked, lakshmi, c);
      act(approved, suresh, c, "approve", "Approved");
    };
    if (!s.one("SELECT 1 FROM fin_changes WHERE company_id=? LIMIT 1", s.c)) {
      const rules = (key, values) => ({ kind: "DIMENSIONS", key, values });
      approve(
        change(1, "02T04:30:00", naveen, {
          title: "Dimension rules on the cost accounts",
          reason: "Every site cost needs its project and WBS",
          items: [
            "510001",
            "530002",
            "560001",
            "560002",
            "560003",
            "560004",
          ].map((key) => rules(key, both)),
        }),
        "02T06:00:00",
        "02T09:00:00",
      );
      approve(
        change(2, "02T05:00:00", naveen, {
          title: "Dimension rules on salaries and head office overheads",
          reason: "Head office cost stays with its department",
          items: [
            rules("530001", { DEPARTMENT: "MANDATORY" }),
            rules("560005", {
              DEPARTMENT: "MANDATORY",
              PROJECT: "NOT_ALLOWED",
            }),
          ],
        }),
        "02T06:10:00",
        "02T09:10:00",
      );
      approve(
        change(3, "11T05:00:00", sravani, {
          title: "New cost code MAT-RMC, Concrete from own plant",
          reason: "Concrete from our own plant needs its own cost code",
          items: [
            {
              kind: "COST_HEAD",
              key: "1.6",
              values: {
                name: "Plant concrete",
                parent: "1",
                costClass: "DIRECT",
              },
            },
            {
              kind: "COST_CODE",
              key: "MAT-RMC",
              values: {
                name: "Concrete from own plant",
                head: "1.6",
                account: "510001",
              },
            },
          ],
        }),
        "12T05:00:00",
        "16T05:00:00",
      );
      const form = change(4, "15T05:00:00", sravani, {
        title: "New cost code SUB-FORM, Formwork subcontract",
        reason: "Formwork subcontract to be seen separately",
        items: [
          {
            kind: "COST_CODE",
            key: "SUB-FORM",
            values: {
              name: "Formwork subcontract",
              head: "4.1",
              account: "560001",
            },
          },
        ],
      });
      const ready = change(5, "16T06:00:00", naveen, {
        title: "Concrete from our plant maps to MAT-RMC",
        reason: "The new cost code MAT-RMC is approved",
        items: [
          {
            kind: "CATEGORY_MAPPING",
            key: "PLANT_CONCRETE",
            values: {
              name: "Concrete from our plant",
              inventoryAccount: "130001",
              expenseAccount: "510001",
              costCode: "MAT-RMC",
              words: "own plant",
            },
          },
        ],
      });
      approve(ready, "17T05:00:00", "17T07:00:00");
      act(
        "17T05:30:00",
        lakshmi,
        form,
        "return",
        "Use SUB-CIV with the WBS code; a separate code splits the same cost two ways",
      );
      at = "2026-12-17T08:00:00Z";
      withdrawChange(
        deps,
        sravani,
        form.id,
        { reason: "SUB-CIV with the WBS code is used" },
        "demo-FMC-4-withdraw",
      );
      change(6, "18T05:00:00", naveen, {
        projectId: "NH44-B",
        title: "New account 560007 for the NH-44 extension of time",
        reason: "Site overheads during the extension of time, BL/00004",
        items: [
          {
            kind: "ACCOUNT",
            key: "560007",
            values: {
              name: "Prolongation site overheads (time extension)",
              group: "5600",
            },
          },
          rules("560007", both),
        ],
      });
    }
    // The NH-44 budget moves to the approved cost codes. No amount changes.
    const g = budgetScope(deps, kavitha, "NH44-B"),
      budget = current(g);
    if (
      budget &&
      !documents(g, "BUDGET").some((d) => d.reason_type === mapping)
    ) {
      at = "2026-12-18T04:35:00Z";
      const service = createBudgetService(g);
      const draft = service.amend(budget, {
        reasonType: mapping,
        reason: "Cost code mapping, total unchanged",
      });
      submit(
        g,
        service.mapCodes(
          draft,
          proposeCodes(deps, kavitha, effective(g, draft))
            .filter((l) => l.changes)
            .map((l) => ({ id: l.id, costCode: l.to })),
        ),
        "demo-NH44-mapping",
      );
    }
    return count() - before;
  });
}
