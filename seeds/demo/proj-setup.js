import { demoParts } from "./proj-billing.js";
import { scheduleTerms } from "../../src/client/modules/proj/billingBasis.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withMdm } from "../../src/server/modules/mdm/index.js";
import { writePage } from "../../src/server/modules/mdm/pages.js";
import {
  access,
  decision,
  rows,
  withProjects,
} from "../../src/server/modules/proj/provision.js";
import { saveRecord } from "../../src/server/modules/proj/service.js";
import { contractVersion } from "../../src/server/modules/proj/contracts.js";
import { openingAdvances } from "../../src/server/modules/proj/advances.js";
import { requestChange } from "../../src/server/modules/proj/amendments.js";
import {
  saveSetup,
  baseline,
  options,
} from "../../src/server/modules/proj/setup.js";
import {
  absent,
  toClauses,
  synchronise,
} from "../../src/client/modules/proj/contractTerms.js";
import { projects } from "./catalog.js";
const programme = [
  [
    ["M-01", "Start of work", "2025-03-01", "2025-03-01", true],
    [
      "M-05",
      "Foundations complete, both towers",
      "2025-09-30",
      "2025-10-12",
      true,
    ],
    [
      "M-10",
      "Tower A structure up to the top floor",
      "2026-08-31",
      "2026-08-25",
    ],
    ["M-14", "Tower B slab 11 casting", "2026-12-22"],
    ["M-15", "Lift shaft handover to vendor", "2026-12-28"],
    ["M-18", "Structure complete, both towers", "2027-03-31", null, true],
    ["M-25", "Completion and handover", "2027-09-30", null, true, true],
  ],
  [
    ["M-01", "Appointed date", "2025-06-15", "2025-06-15", true],
    [
      "M-04",
      "Piling complete",
      "2026-09-30",
      "2026-10-20",
      true,
      true,
      "1/4",
      15.5,
      1,
      25,
    ],
    ["M-09", "Pier P7 pile cap", "2026-12-15"],
    ["M-11", "Girder launching plan", "2027-01-10"],
    [
      "M-13",
      "Substructure complete",
      "2027-03-31",
      null,
      true,
      true,
      "1/2",
      21.5,
      1.25,
      50,
    ],
    [
      "M-16",
      "Superstructure complete",
      "2027-08-31",
      null,
      true,
      true,
      "3/4",
      26.5,
      1.25,
      75,
    ],
    [
      "M-20",
      "Completion, load test and handover",
      "2027-12-31",
      null,
      true,
      true,
      "Full",
      30.5,
      1.25,
      100,
    ],
    [
      "F-37",
      "Fortnight: pier P6 shaft to cap level",
      "2026-11-30",
      "2026-12-02",
    ],
    ["F-38", "Fortnight: pile cap P7 and pier P7 shaft start", "2026-12-15"],
    ["F-39", "Fortnight: girders G1 to G4 cast", "2026-12-31"],
  ],
];
export function demoContract(i, gstPct) {
  const b = !!i,
    { name, code, place, site, value } = projects[i],
    part = b ? "Bridge works" : "Civil and structure";
  const c = {
    client: b ? "CL-NHAI" : "CL-LDL",
    consultant: b ? "PMC-KNL" : "PMC-SP",
    contractType: b ? "EPC" : "ITEM_RATE",
    contractNo: b ? "NHAI/PIU-KNL/NH44/BR/2025/03" : "LDL/CIV/2024/11",
    valuePaise: value * 1e9,
    loaNo: b ? "NHAI/PIU-KNL/LOA/2025/07" : "LDL/LOA/2025/02",
    loaDate: b ? "2025-06-05" : "2025-02-15",
    startRule: "LOA",
    startDays: b ? 10 : 14,
    agreementDate: b ? "2025-06-12" : "2025-02-28",
    start: b ? "2025-06-15" : "2025-03-01",
    completion: b ? "2027-12-31" : "2027-09-30",
    dlpMonths: b ? 48 : 12,
    retentionPct: 5,
    mobAdvancePct: b ? 10 : 5,
    ldSummary: b
      ? "0.05 % of the contract price a day, cap 10 %"
      : "0.5 % of the contract value a week, cap 10 %",
    guaranteePct: b ? 3 : 5,
    guaranteeValidTo: b ? "2027-09-30" : "2028-11-30",
    guaranteeForm: "Bank guarantee",
    retentionRelease: b
      ? "Against bank guarantee after completion"
      : "Half on completion, half after the DLP",
    retentionLimitPct: b ? null : 5,
    advanceInterest: b ? "Bank rate" : "Interest free",
    recoveryBand: b
      ? "10 % to 90 % progress"
      : "10 % of each bill from 10 % to 80 % progress",
    billCycle: b ? "Monthly stage payment statement" : "Monthly RA bill",
    paymentDays: 30,
    priceBasis: b
      ? "Price adjustment formula of the contract"
      : "Steel and cement",
    deviationPct: b ? 10 : 25,
    gstPct,
  };
  const terms = {
    "Micro milestones": b
      ? {
          Rule: "Fortnightly, from the approved programme",
          Penalty: "₹5,000 per day if the programme is not kept up to date",
        }
      : absent,
    "Performance guarantee": {
      Rule: c.guaranteePct + " % of contract value",
      Amount: b ? "25800000" : "74000000",
      "Days after LOA": b ? "15" : "21",
      Due: b ? "2025-06-20" : "2025-03-08",
    },
    "Security deposit": b
      ? {
          Percent: "2.5",
          Amount: "21500000",
          Method: "Deducted from each bill",
          Release: "After the DLP",
        }
      : absent,
    Retention: { Basis: b ? "Each stage payment" : "Each bill" },
    "Mobilisation advance": {
      Guarantee: "110 % bank guarantee",
      Instalments: b ? "Two of 5 %" : "One",
    },
    "Secured advance": b
      ? absent
      : { Percent: "75", Basis: "Materials at site", Recovery: "When used" },
    "Minimum interim bill": { Amount: b ? "10000000" : "5000000" },
    "Deductions from bills": [
      { item: "Income tax TDS", Percent: "2" },
      ...(b ? [{ item: "GST TDS", Percent: "2" }] : []),
      { item: "Labour cess", Percent: "1" },
    ],
    "Price escalation": {
      Applies: "Yes",
      "Base month": b ? "2025-05" : "2025-03",
    },
    "Deviation limit": {
      Rule: b ? "Change of scope up to 10 % of the contract price" : "Per item",
    },
    "Quantity variation": b
      ? absent
      : [
          { item: "Steel", Plus: "2", Minus: "2" },
          { item: "Cement", Plus: "3", Minus: "3" },
          { item: "Others", Plus: "0", Minus: "0" },
        ],
    "Item variation rates": b
      ? [
          { item: "Approach road", Rate: "3200", Unit: "m²" },
          { item: "Crash barrier", Rate: "9800", Unit: "m" },
        ]
      : absent,
    "Billing basis": [
      {
        item: part,
        Value: String(c.valuePaise / 100),
        Basis: "Stage-wise % of work",
        Template: b ? "Bridge" : "Building",
      },
    ],
    "Payment stages": b
      ? [
          ["01", "Foundations", "28"],
          ["02", "Substructure", "22"],
          ["03", "Superstructure", "35"],
          ["04", "Approaches and road work", "10"],
          ["05", "Finishing and handover", "5"],
        ].map(([item, Name, Weight]) => ({ item, Name, Weight, Part: part }))
      : [{ item: "01", Name: "By tower and floor", Weight: "100", Part: part }],
    "Defect liability": b
      ? [
          {
            item: "Whole bridge",
            Months: "48",
            From: "Completion",
            Release: "Security deposit and guarantee",
          },
          { item: "Street lighting", Months: "12", From: "Handover" },
        ]
      : [
          {
            item: "Whole project",
            Months: "12",
            From: "Completion",
            Release: "Half retention and guarantee",
          },
          { item: "Lifts", Months: "12", From: "Handover" },
          {
            item: "Waterproofing",
            Months: "120",
            From: "Completion",
            Release: "Guarantee bond",
          },
        ],
    "Points to raise": b
      ? [
          {
            item: "Performance guarantee valid only to 30 Sep 2027, before completion",
            Status: "Open",
          },
          {
            item: "Secured advance has no clause",
            Status: "Raised",
            Date: "2025-06-20",
          },
          {
            item: "Programme due 15 days after LOA in one place and 21 days in another",
            Status: "Answered",
          },
        ]
      : [
          {
            item: "Price variation base month not given for cement",
            Status: "Open",
          },
          {
            item: "Final bill minimum not stated",
            Status: "Answered",
            Answer: "No minimum for the final bill",
          },
        ],
    "Billing and payment": { Basis: b ? "Statement" : "Certification" },
    "GST on the sale value": { Basis: "Works contract" },
    "By contract type": absent,
  };
  const p = {
    basics: {
      code,
      name,
      location: place,
      branch: place,
      sector: b ? "Bridges" : "Building",
      type: b ? "BRIDGE" : "BUILDING",
    },
    contract: c,
    terms,
    setup: { template: b ? "Bridge" : "Building" },
    team: {
      manager: b ? "CLS:venkat.s" : "CLS:ramesh.p",
      director: "CLS:ravi.s",
    },
    sites: [
      {
        name: site,
        lat: b ? 15.83 : 17.4,
        lng: b ? 78.05 : 78.48,
        radius: 250,
      },
    ],
    consultantFence: !b,
    milestones: programme[i].map(
      ([
        code,
        name,
        planned,
        actual,
        contractual = false,
        paymentLinked = false,
        target,
        months,
        withheldPct = absent,
        plannedPct,
      ]) => ({
        code,
        name,
        planned,
        actual,
        contractual,
        paymentLinked,
        months,
        withheldPct,
        plannedPct,
        basis: target ? "Share of contract value" : "Deliverable",
        target: target ? target + " of contract value" : name,
        release: target
          ? "Refund if completed in time"
          : b
            ? ""
            : "Completion only, LD as per contract",
      }),
    ),
  };
  p.terms = { ...synchronise(p), ...scheduleTerms(demoParts(i)) };
  return p;
}
const boq = [
  [
    [
      "03",
      "RCC",
      "004",
      "RCC M30 in slabs and beams",
      "m³",
      "18640",
      "6651.56",
    ],
    [
      "03",
      "RCC",
      "001",
      "RCC M30 in footings and rafts",
      "m³",
      "6280",
      "6398.14",
    ],
    [
      "04",
      "Reinforcement",
      "002",
      "TMT Fe550D in slabs",
      "MT",
      "2140",
      "72480.00",
    ],
  ],
  [
    [
      "03",
      "Foundations",
      "002",
      "RCC M35 in bored piles 1200 mm",
      "m³",
      "2860",
      "8240.00",
    ],
    [
      "04",
      "Substructure",
      "001",
      "RCC M35 in pier shafts",
      "m³",
      "1920",
      "8960.00",
    ],
    [
      "05",
      "Superstructure",
      "003",
      "PSC girders M45, 40 m span",
      "no.",
      "72",
      "1840000.00",
    ],
  ],
];
export function seedProjSetupRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const deps = withProjects(withMdm({ db, config })),
      s = store(deps, { companyId: "CLS" }),
      flow = workflow(deps);
    const count = () => s.one("SELECT total_changes() n").n,
      start = count(),
      person = (login) => s.person("CLS:" + login);
    for (const [i, { code, place }] of projects.entries()) {
      if (rows(s, "proj_contracts", code).length) continue;
      const ctx = (page = "project", login = "sravani.t") =>
        access(deps, person(login), page, code);
      for (const [key, name, kind, gstin] of i
        ? [
            [
              "CL-NHAI",
              "National Highways Authority of India, PIU Kurnool",
              "Customer",
              // Invented, as every GSTIN of the demo. The tax invoice asks for it (ERP-139).
              "37DEMOC0041A1Z1",
            ],
            [
              "PMC-KNL",
              "Kurnool Highway Consultants (Authority's Engineer)",
              "Consultant",
            ],
          ]
        : [
            ["CL-LDL", "Lakeview Developers LLP", "Customer", "36DEMOC0040A1Z1"],
            ["PMC-SP", "Spectrum Consultants (PMC)", "Consultant"],
          ]) {
        if (
          s.one(
            "SELECT id FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND state='APPROVED'",
            s.c,
            key,
          )
        )
          continue;
        const id = "CLS:" + code + ":partners:" + key,
          maker = person("gopal.r");
        const draft = writePage(
          deps,
          maker,
          "partners",
          { projectId: code, fields: { code: key, name, kind, city: place, ...(gstin && { gstin }) } },
          "create",
          id,
        );
        const first = writePage(deps, maker, "partners", draft, "submit");
        const second = flow.transition(
          person("lakshmi.v"),
          first.taskId,
          "act",
          { action: "approve" },
          id + "-review",
        );
        flow.transition(
          person("suresh.b"),
          second.taskId,
          "act",
          { action: "approve" },
          id + "-approve",
        );
      }
      const rate = s.one(
        "SELECT rate_milli FROM mdm_gst_codes WHERE company_id=? AND project_id=? AND code='GST18' AND effective_to IS NULL",
        s.c,
        code,
      );
      const p = demoContract(i, rate.rate_milli / 1000);
      saveSetup(ctx(), p);
      baseline(ctx(), toClauses(p.terms));
      openingAdvances(
        ctx(),
        i
          ? [
              { on: "2025-07-10", amount: 4300000000 },
              { on: "2025-10-14", amount: 4300000000 },
            ]
          : [{ on: "2025-03-20", amount: 7400000000 }],
        i ? 2920000000 : 5150000000,
        "2026-12-18",
      );
      const pm = i ? "venkat.s" : "ramesh.p";
      const advance = (kind, body, approvers) => {
        let result = requestChange(
          ctx(),
          kind,
          { ...body, ticked: options(ctx()).checklists[kind] },
          code + kind + body.to,
        );
        for (const login of approvers)
          result = flow.transition(
            person(login),
            result.taskId,
            "act",
            { action: "approve" },
            code + kind + login,
          );
      };
      advance("ACTIVATE", {}, [pm, "lakshmi.v", "mahesh.r", "ravi.s"]);
      advance("MOVE", { to: "Execution" }, [pm, "mahesh.r"]);
      const site = rows(s, "proj_sites", code)[0];
      const make = (key, body, maker = "sravani.t") => {
        const g = ctx(key, maker);
        const r =
          key === "boq-import"
            ? contractVersion(g, body)
            : saveRecord(g, { due: "2026-12-31", ...body });
        for (const login of [maker, pm, "mahesh.r"])
          decision(
            ctx(key === "boq-import" ? "version" : key, login),
            {
              id: r.id,
              version: s.find("proj_records", r.id).version,
              action: login === maker ? "submit" : "approve",
            },
            r.id + login,
          );
      };
      make("issue", {
        title: i ? "Access to pier P7" : "Tower B lift opening",
        description: i
          ? "Confirm crane access before placing the cap"
          : "Coordinate the opening with the lift vendor",
        ownerId: p.team.manager,
        category: i ? "Access" : "Services",
      });
      for (const [j, title] of (i
        ? ["Piers and foundations", "Approach road"]
        : ["Tower A slab fronts", "Tower B service corridor"]
      ).entries()) {
        const n = i ? 1200 : 100;
        make("gis-config", {
          title,
          description: site.name,
          siteId: site.id,
          fromM: j * n,
          toM: (j + 1) * n,
          percent: (i ? [54, 22] : [78, 46])[j],
          visible: true,
        });
      }
      const g = ctx("wbs"),
        node = (ref, title, parentId = null) => {
          const r = rows(s, "proj_wbs", code).find((x) => x.code === ref);
          if (r?.name === title) return r.id;
          return saveRecord(
            g,
            { id: r?.id, version: r?.version, title, parentId },
            false,
            ref,
          ).id;
        };
      const cells = boq[i].map(
        ([sec, section, item, name, unit, qty, price]) => {
          const ref = code + "." + sec;
          const parent = node(ref, sec + " " + section);
          node(
            ref + "." + item,
            sec + "." + item.slice(1) + " " + name,
            parent,
          );
          return [ref + "." + item, unit, qty, price, site.code];
        },
      );
      if(!i){
        const parent=rows(s,"proj_wbs",code).find(x=>x.code===code+".04")
        for(const n of ["001","003","004"])node(code+".04."+n,"04."+n.slice(1)+" Reinforcement",parent.id)
        node(code+".05.007","05.07 Terrace waterproofing",node(code+".05","05 Finishes"))
        node(code+".06.003","06.03 Internal electrical wiring",node(code+".06","06 Electrical works"))
      }
      make(
        "boq-import",
        { cells, commit: true, vtype: "CONTRACT" },
        "lakshmi.k",
      );
    }
    return count() - start;
  });
}
