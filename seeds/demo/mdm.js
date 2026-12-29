import {bulkItems} from "./rmc-materials.js";
import { assignWork, writePage } from "../../src/server/modules/mdm/pages.js";
import { categories } from "../../src/shared/mdmPages.js";
import { master, withMdm } from "../../src/server/modules/mdm/index.js";
import { ensureSeries } from "../../src/server/modules/core/numbering/service.js";
import { identity } from "../../src/server/platform/authz/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
export function seedMdmRows(db, config) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withMdm({ db, config }),
    protocol = workflow(deps);
  const actor = (login) =>
    identity(
      db,
      db
        .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
        .get(login),
    );
  const [gopal, padma, admin, ravi, manager, cfo] = [
    "gopal.r",
    "padma.l",
    "admin.cls",
    "ravi.s",
    "lakshmi.v",
    "suresh.b",
  ].map(actor);
  for (const [prefix, next_no] of [
    ["BLK", 128],
    ["BRG", 12],
    ["ITM", 6421],
  ])
    ensureSeries(db, {
      companyId: "CLS",
      series: "item:" + prefix,
      createPermission: "mdm.item.create",
      next_no,
    });
  for (const a of [true, false]) {
    const projectId = a ? "LVR-A" : "NH44-B",
      items = master(deps, gopal, projectId),
      suppliers = master(deps, padma, projectId);
    for (const [key, fields] of [
      ["uom", { code: "NOS", name: "Numbers" }],
      ["uom", { code: "KG", name: "Kilogram" }],
      ["uom", { code: "BAG", name: "Bag" }],
      ...[
        ["TS", "Telangana", "36"],
        ["AP", "Andhra Pradesh", "37"],
        ["KA", "Karnataka", "29"],
      ].map(([code, name, gstState]) => [
        "states",
        {
          code,
          name,
          gstState,
          site: code === (a ? "TS" : "AP") ? "Yes" : "No",
        },
      ]),
      ...["0", "5", "18", "40", "12", "28"].map((rate) => {
        const closed = ["12", "28"].includes(rate);
        return [
          "gst-rates",
          {
            code: "GST" + rate,
            rate,
            effective: closed || rate === "18" ? "2017-07-01" : "2025-09-22",
            until: closed ? "2025-09-21" : "",
          },
        ];
      }),
      [
        "hsn-sac",
        {
          code: "2523",
          name: "Cement",
          gst: "GST28",
          effective: "2017-07-01",
          until: "2025-09-21",
        },
      ],
      [
        "hsn-sac",
        {
          code: "7214",
          name: "TMT bars",
          gst: "GST18",
          effective: "2025-09-22",
        },
      ],
      [
        "hsn-sac",
        {
          code: "9954",
          name: "Construction services",
          gst: "GST18",
          effective: "2025-09-22",
        },
      ],
      [
        "rates",
        {
          code: a ? "CEM-00019" : "ITM-06000",
          name: a ? "Cement OPC 53 grade" : "Precast unit 2020",
          unit: a ? "BAG" : "NOS",
          price: a ? "420" : "180",
          effective: "2025-01-01",
          source: "Market survey",
        },
      ],
      [
        "hsn-sac",
        { code: "6810", name: "Articles of cement or concrete", gst: "GST18" },
      ],
      [
        "hsn-sac",
        { code: "2523", name: "Cement", gst: "GST18", effective: "2025-09-22" },
      ],
      ...[
        [
          "CEM",
          "Cement",
          "Civil materials",
          "KG",
          "2523",
          "Grade||33,43,53|required\nPack size|KG||required",
        ],
        ["BLK", "Blocks", "Civil materials", "NOS", "6810", "Size|||required"],
        ["BRG", "Bearings", "Plant spares", "NOS", "", "Make|||optional"],
        ["CBL", "Cables", "Electrical", "NOS", "", "Make|||optional"],
        ["PIP", "Pipes", "Plumbing", "NOS", "", "Size|||optional"],
        ["STL", "Steel", "Civil materials", "KG", "7214", "Grade|||optional"],
        ["AGG", "Aggregate and sand", "Civil materials", "KG", "", "Size|||optional"],
        ["WPR", "Waterproofing", "Civil materials", "NOS", "", "Make|||optional"],
        ["HIR", "Equipment hire", "Plant spares", "NOS", "", "Capacity|||optional"],
        ["SRV", "Services", "Civil materials", "NOS", "", "Scope|||optional"],
      ].map(([code, name, category, unit, hsn, template]) => [
        "categories",
        {
          code,
          name,
          category,
          unit,
          hsn,
          gst: hsn ? "GST18" : "",
          template,
          steward: padma.userId,
        },
      ]),
      [
        "rates",
        {
          code: a ? "CEM" : "FE550",
          name: a ? "Cement OPC 53" : "Fe 550D steel",
          unit: "KG",
          price: a ? "7.50" : "62.40",
          effective: "2027-01-01",
          source: "Supplier quotation",
        },
      ],
      [
        "partners",
        {
          code: a ? "TILES" : "PILING",
          name: a ? "Sri Balaji Tiles" : "Krishna Piling",
          kind: a ? "Supplier" : "Subcontractor",
          city: a ? "Hyderabad" : "Kurnool",
        },
      ],
      // The registrations are invented demo data.
      ...(a
        ? [
            ["GCA", "Godavari Cement Agencies", "Hyderabad"],
            ["KCD", "Krishna Cement Distributors", "Hyderabad"],
            ["NCT", "Nalgonda Cement Traders", "Nalgonda"],
            ["DTT", "Deccan TMT Traders", "Hyderabad"],
            ["SKA", "Sai Krishna Aggregates", "Hyderabad"],
            ["SRW", "Shield Roof Waterproofing", "Hyderabad"],
            ["BHC", "Bhavani Constructions", "Hyderabad", "Subcontractor"],
            ["SSE", "Sri Sai Electricals", "Hyderabad", "Subcontractor"],
            ["VEW", "Vijaya Electrical Works", "Hyderabad", "Subcontractor"],
            ["BES", "Bharat Electro Services", "Secunderabad", "Subcontractor"],
            ["SSC", "Sai Structural Consultants", "Hyderabad", "Consultant"],
            ["SSTL", "Sri Sai Testing Laboratory", "Hyderabad"],
          ]
        : [
            ["RSS", "Rayalaseema Steel Stockists", "Kurnool"],
            ["ABJ", "Andhra Bearings and Joints", "Kurnool"],
            ["KEH", "Kurnool Equipment Hire", "Kurnool"],
            ["SVT", "Sri Venkateswara Testing Services", "Kurnool"],
            ["SGE", "Sri Ganga Earthworks", "Kurnool", "Subcontractor"],
            ["GBE", "Godavari Bridge Erectors", "Rajahmundry", "Subcontractor"],
            ["CCE", "Coastal Cranes and Erectors", "Visakhapatnam", "Subcontractor"],
            ["DBD", "Deccan Bridge Designs", "Hyderabad", "Consultant"],
            ["GPC", "Godavari Proof Consultants", "Hyderabad", "Consultant"],
          ]
      ).map(([code, name, city, kind = "Supplier"], n) => [
        "partners",
        {
          code,
          name,
          kind,
          city,
          // Made up: no telephone has this number.
          phone: "00000 0" + (a ? "36" : "37") + String(n + 1).padStart(2, "0"),
          gstin:
            // Krishna Piling already holds 37DEMOB0008A1Z1, so the consultants count from 21.
            (a ? "36DEMOA" : "37DEMOB") +
            String(n + 1 + (kind === "Consultant" ? 20 : 0)).padStart(4, "0") +
            "A1Z1",
        },
      ]),
      [
        "approvals",
        {
          partner: a ? "TILES" : "PILING",
          lastFour: a ? "0012" : "0045",
          bank: "Demo Bank",
          reason: "Confirm supplier bank change",
        },
      ],
      [
        "migration",
        {
          code: a ? "LEG-00001" : "LEG-00002",
          name: a ? "Concrete cover block" : "Bridge bearing pad",
          unit: "NOS",
          category: "Civil materials",
          source: "Legacy materials register",
        },
      ],
    ]) {
      const id = [
        "CLS",
        projectId,
        key,
        fields.code || fields.partner,
        ...(fields.effective && ["gst-rates", "hsn-sac"].includes(key)
          ? [fields.effective]
          : []),
      ].join(":");
      if (
        db
          .prepare(
            "SELECT 1 FROM mdm_changes WHERE id=? UNION ALL SELECT 1 FROM mdm_catalog WHERE id=? UNION ALL SELECT 1 FROM mdm_states WHERE id=?",
          )
          .get(id, id, id)
      )
        continue;
      const draft = writePage(
        deps,
        gopal,
        key,
        { projectId, fields },
        "create",
        id,
      );
      if (key === "migration") continue;
      const first = writePage(deps, gopal, key, draft, "submit");
      const last = protocol.transition(
        manager,
        first.taskId,
        "act",
        { action: "approve" },
        id + "-check",
      );
      protocol.transition(
        cfo,
        last.taskId,
        "act",
        { action: "approve" },
        id + "-final",
      );
    }
    const itemCode = (i) =>
      a && i <= 2
        ? i === 1
          ? "CEM-00004"
          : "CEM-00019"
        : "ITM-" + String((a ? 0 : 3980) + i).padStart(5, "0");
    for (let i = 1; i <= (a ? 3980 : 2440); i++) {
      const bulk = [...bulkItems, "TMT Fe550D · Reinforcement"][i-120];
      const equipment = (
        a
          ? {
              3501: "Tower crane",
              3502: "Site equipment",
              3503: "Concrete pump",
              126: "APP waterproofing membrane 4 mm",127: "Shuttering plywood 12 mm",128: "TMT scrap and cut pieces",3504: "Hoist",3505:"Transit mixer",3506:"Diesel generator",
            }
          : {
              2001: "Excavator",
              2002: "Tipper",
              2003: "Piling rig",
              2004: "Site equipment",2005:"Transit mixer",2006:"Concrete pump",2007:"Diesel generator",
              126: "HSD diesel",127: "GI pipe 50 mm",128: "TMT scrap and cut pieces",
            }
      )[i];
      const missing = i <= (a ? 15 : 8);
      items.importItem({
        code: itemCode(i),
        machineType: (a
          ? { 3501: "CRN", 3502: "MCH", 3503: "CPM", 3504: "CRN",3505:"TMX",3506:"DGS" }
          : { 2001: "EXC", 2002: "TIP", 2003: "MCH", 2004: "MCH",2005:"TMX",2006:"CPM",2007:"DGS" })[i],
        previousDemoName: bulk || equipment
          ? "Precast unit " + i
          : a && i === 1
            ? "Cement OPC 53 grade"
            : undefined,
        category:
          categories[
            i <= (a ? 1840 : 1210)
              ? 0
              : i <= (a ? 2760 : 1450)
                ? 1
                : i <= (a ? 3370 : 1630)
                  ? 2
                  : 3
          ],
        unit: i === 125 ? "MT" : bulk ? "KG" : "NOS",
        name: bulk || equipment
          ? bulk || equipment
          : a && i <= 2
            ? i === 1
              ? "OPC 53 Grade Cement 50 kg"
              : "Cement OPC 53 grade"
            : "Precast unit " + (i <= (a ? 18 : 10) ? Math.ceil(i / 2) : i),
        hsn: missing && i % 2 ? null : a && i <= 2 ? "2523" : "6810",
        gst: missing && !(i % 2) ? null : "GST18",
      });
    }
    function add(service, entry) {
      const step = service.submit(entry);
      if (
        !/^(new|pair)\d+$/.test(entry.key) ||
        entry.key === "new0" ||
        (a && entry.key === "pair0")
      )
        assignWork(deps, gopal, ["CLS", projectId, entry.key].join(":"));
      if (!step) return;
      const key = "mdm-" + projectId + entry.key;
      const checked = protocol.transition(
        manager,
        step.taskId,
        "act",
        { action: "approve" },
        key + "-check",
      );
      if (["supplier", "rate", "bank"].includes(entry.kind))
        protocol.transition(
          cfo,
          checked.taskId,
          "act",
          entry.kind === "bank"
            ? { action: "return", comment: entry.reference }
            : { action: "approve" },
          key + "-decision",
        );
    }
    for (let i = 0; i < (a ? 5 : 3); i++)
      add(items, {
        key: "new" + i,
        kind: "request",
        title:
          "New item: " +
          (i
            ? "Precast channel " + i
            : a
              ? "AAC block 600 × 200 × 150"
              : "elastomeric bearing 500 × 400"),
        series: a ? "item:BLK" : "item:BRG",
        reference: a ? "asked by stores" : "for MR-0207",
        due: i ? "2026-12-24" : a ? "2026-12-19" : "2026-12-20",
        owner: gopal,
      });
    for (let i = 0; i < (a ? 9 : 5); i++) {
      const code = itemCode(i * 2 + 1),
        duplicate = itemCode(i * 2 + 2);
      add(items, {
        key: "pair" + i,
        kind: "duplicate",
        title:
          "Duplicate: " +
          (a && !i ? "Cement OPC 53 grade" : "Precast unit " + (i + 1)),
        code,
        duplicate,
        reference: code + " and " + duplicate,
        due: i ? "2026-12-26" : "2026-12-15",
        owner: admin,
      });
    }
    if (a)
      add(suppliers, {
        key: "tiles",
        kind: "supplier",
        title: "Supplier: Sri Balaji Tiles",
        reference: "GST and bank checked",
        gstChecked: 1,
        bankChecked: 1,
        due: "2026-12-17",
        owner: padma,
      });
    else {
      add(suppliers, {
        key: "change",
        kind: "bank",
        title: "Supplier bank change: Krishna Piling",
        reference: "Needs 2 people to check",
        checks: 2,
        due: "2026-12-21",
        owner: padma,
      });
      add(items, {
        key: "steel",
        kind: "rate",
        title: "Rate update: Fe 550D steel",
        reference: "₹62,400 per t from 1 Jan · quotation",
        rate: 6240000,
        effective: "2027-01-01",
        due: "2026-12-16",
        owner: ravi,
      });
    }
  }
}
