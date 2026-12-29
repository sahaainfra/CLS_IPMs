import { files } from "../../../src/server/modules/core/files/service.js";
import {
  ensureSeries,
  issueNumber,
} from "../../../src/server/modules/core/numbering/index.js";
import {
  createAward,
  submitAward,
} from "../../../src/server/modules/bd/awards.js";
import {
  createCredential,
  submitCredential,
  useCredential,
} from "../../../src/server/modules/bd/credentials.js";
import {
  createDecision,
  submitDecision,
} from "../../../src/server/modules/bd/decisions.js";
import {
  createLead,
  createOpportunity,
  submitLead,
  submitOpportunity,
} from "../../../src/server/modules/bd/leads.js";
import {
  addNegotiation,
  closeLost,
  createDeposit,
  createSubmission,
  issueDeposit,
  recordBid,
  saveResults,
  submitBid,
  submitDeposit,
  tickBid,
} from "../../../src/server/modules/bd/submissions.js";
import {
  acknowledgeAddendum,
  addAddendum,
  addDocument,
  addMember,
  addQuery,
  addTask,
  answerQuery,
  checkEligibility,
  finishTask,
  saveBoq,
  saveSchedules,
  sendQuery,
} from "../../../src/server/modules/bd/tenderParts.js";
import {
  createTender,
  submitTender,
} from "../../../src/server/modules/bd/tenders.js";
import { moveOpportunity } from "../../../src/server/modules/bd/stages.js";
import { writePage } from "../../../src/server/modules/mdm/pages.js";
import { filedUnder } from "../../../src/server/platform/workflow/companyPapers.js";
import { workflow } from "../../../src/server/platform/workflow/service.js";
import { bidChecks } from "../../../src/shared/tenders.js";
import { store } from "../../../src/server/modules/updates/store.js";
import { certificate } from "../plant.js";
import { tenderBoq } from "./boq.js";
// The tenders of the story, made by its people through the services: a lead, its
// opportunity, the tender, go or no-go, the bid, the opening and the award. Only
// the services move a stage. The clients but NHAI, the past tenders, their
// bidders and every figure are invented.
const lakh = 100_000_00,
  crore = 100 * lakh;
export function seedTenders({ db, as, at }) {
  const s = store(at("2026-12-20"), as("kavitha.j"));
  if (
    s.one(
      "SELECT 1 FROM tdr_tenders WHERE company_id=? AND reference='TDR-0027'",
      s.c,
    )
  )
    return;
  const naveen = as("naveen.r"),
    kavitha = as("kavitha.j"),
    lakshmi = as("lakshmi.k"),
    vamsi = as("vamsi.d"),
    accounts = as("lakshmi.v"),
    project = filedUnder(s);
  let n = 0;
  const key = () => "demo-tender-" + ++n;
  function approve(day, type, id, logins) {
    logins.forEach((login, i) => {
      const deps = at(day, 12 + i + ":00"),
        flow = workflow(deps),
        { taskId } = flow.protocol(as(login), { docType: type, docId: id });
      flow.transition(as(login), taskId, "act", { action: "approve" }, key());
    });
  }
  // The papers of the story keep their numbers. The ones between them went to
  // papers that are not part of the demo, so the series counts over them.
  const rights = {
    TDR: "bd.tender.create",
    BD: "bd.bid_decision.create",
    LEAD: "bd.lead.create",
    OPP: "bd.opportunity.create",
    CR: "bd.credential.create",
    EMD: "bd.emd.create",
    FEE: "bd.emd.create",
    AW: "bd.award.create",
  };
  function count(series, number) {
    ensureSeries(db, {
      companyId: s.c,
      series,
      createPermission: rights[series],
      userId: kavitha.userId,
    });
    for (;;) {
      const { next_no } = s.one(
        "SELECT next_no FROM core_number_series WHERE company_id=? AND series=?",
        s.c,
        series,
      );
      if (next_no >= number) return;
      issueNumber(db, {
        companyId: s.c,
        projectId: project,
        actor: kavitha,
        series,
        requestKey: "demo-reserved-" + series + "-" + next_no,
        at: new Date("2026-04-01T04:30:00Z"),
      });
    }
  }
  // A central department at Bhopal, invented for the demo.
  if (
    !s.one(
      "SELECT 1 FROM mdm_catalog WHERE company_id=? AND page='partners' AND code='CL-GOVBPL'",
      s.c,
    )
  ) {
    const id = "CLS:" + project + ":partners:CL-GOVBPL",
      deps = at("2026-12-12"),
      steward = as("gopal.r"),
      draft = writePage(
        deps,
        steward,
        "partners",
        {
          projectId: project,
          fields: {
            code: "CL-GOVBPL",
            name: "Central Works Division, Bhopal",
            kind: "Customer",
            city: "Bhopal",
          },
        },
        "create",
        id,
      );
    let task = writePage(deps, steward, "partners", draft, "submit");
    for (const login of ["lakshmi.v", "suresh.b"])
      task = workflow(deps).transition(
        as(login),
        task.taskId,
        "act",
        { action: "approve" },
        key(),
      );
  }
  function tender(number, day, b, { team = [], owner = kavitha } = {}) {
    count("TDR", number);
    const deps = at(day),
      { id } = createTender(
        deps,
        naveen,
        { ownerId: owner.userId, ...b },
        key(),
      );
    submitTender(deps, naveen, id, key());
    approve(day, "TDR_TENDER", id, ["kavitha.j"]);
    for (const [person, duty] of team)
      addMember(at(day, "15:00"), kavitha, id, { userId: person.userId, duty });
    return id;
  }
  function decide(number, id, day, b) {
    count("BD", number);
    const deps = at(day),
      row = createDecision(deps, kavitha, id, b, key());
    submitDecision(deps, kavitha, row.id, key());
    approve(day, "TDR_BID_DECISION", row.id, ["anil.m", "ravi.s"]);
  }
  function deposit(id, kind, number, day, b, issue) {
    count(kind, number);
    const deps = at(day),
      row = createDeposit(deps, naveen, id, { kind, ...b }, key());
    submitDeposit(deps, naveen, row.id, key());
    if (!issue) return row.id;
    approve(day, "TDR_EMD", row.id, ["anil.m", "lakshmi.v", "ravi.s"]);
    issueDeposit(at(issue.issuedOn, "16:00"), accounts, row.id, issue);
    return row.id;
  }
  // A bid of the time before the ERP: its estimate was approved on paper.
  const past = (day, time) => ({ ...at(day, time), historicalSeed: true });
  function bid(id, day, b, { submittedAt, receipt }) {
    const deps = past(day),
      row = createSubmission(deps, naveen, id, b, key());
    for (const code of Object.keys(bidChecks).slice(0, -1))
      tickBid(deps, naveen, row.id, { code, done: true });
    submitBid(deps, naveen, row.id, key());
    approve(day, "TDR_SUBMISSION", row.id, ["kavitha.j", "anil.m", "ravi.s"]);
    recordBid(at(submittedAt.slice(0, 10), "17:30"), naveen, row.id, {
      submittedAt,
      receipt,
    });
  }
  function award(number, id, day, b) {
    count("AW", number);
    const deps = at(day),
      row = createAward(deps, kavitha, id, b, key());
    submitAward(deps, kavitha, row.id, key());
    return row.id;
  }
  const names = {
    deccan: "Deccan Bridgeways",
    krishna: "Krishna Valley Infra",
    tunga: "Tungabhadra Constructions",
    nallamala: "Nallamala Roads",
  };

  // The closed tenders of the year, for the reports.
  const kondapur = tender(11, "2026-04-20", {
    clientName: "Kondapur Business Park (demo client)",
    portal: "CLIENT_SITE",
    nameOfWork: "Kondapur commercial block",
    bidType: "ITEM_RATE",
    disciplines: ["CIVIL"],
    location: "Hyderabad",
    stateCode: "TS",
    publishedOn: "2026-04-18",
    submissionAt: "2026-05-14T15:00",
    openingAt: "2026-05-15T11:00",
  });
  decide(9, kondapur, "2026-04-24", {
    decision: "GO",
    reasons: "Same kind of building as our work in Hyderabad",
  });
  bid(
    kondapur,
    "2026-05-12",
    { quotePaise: 40.117 * crore },
    { submittedAt: "2026-05-14T12:30", receipt: "Hand receipt 41" },
  );
  saveResults(at("2026-05-15", "16:00"), naveen, kondapur, {
    bids: [
      { ours: true },
      { name: names.tunga, quotePaise: 38.5 * crore },
      { name: names.krishna, quotePaise: 39.27 * crore },
    ],
  });
  closeLost(at("2026-05-20"), kavitha, kondapur, { reason: "Price" });

  const library = tender(14, "2026-06-01", {
    clientName: "Warangal Library Trust (demo client)",
    portal: "CLIENT_SITE",
    nameOfWork: "Warangal district library building",
    bidType: "ITEM_RATE",
    disciplines: ["CIVIL"],
    location: "Warangal",
    stateCode: "TS",
    publishedOn: "2026-05-30",
    submissionAt: "2026-06-18T15:00",
    openingAt: "2026-06-19T11:00",
  });
  decide(11, library, "2026-06-04", {
    decision: "GO",
    reasons: "Our team in Telangana is free from August",
  });
  bid(
    library,
    "2026-06-16",
    { quotePaise: 17.64 * crore },
    { submittedAt: "2026-06-18T11:10", receipt: "Hand receipt 58" },
  );
  saveResults(at("2026-06-19", "16:00"), naveen, library, {
    bids: [{ ours: true }, { name: names.tunga, quotePaise: 18.05 * crore }],
  });
  approve(
    "2026-07-02",
    "TDR_AWARD",
    award(5, library, "2026-07-01", {
      loaNo: "WLT/LOA/2026/07",
      loaOn: "2026-06-30",
      valuePaise: 17.64 * crore,
      acceptBy: "2026-07-10",
      // It ran before the ERP, under this code.
      projectCode: "WGL-LIB",
    }),
    ["anil.m", "ravi.s"],
  );

  const nandyal = tender(15, "2026-07-06", {
    clientName: "Nandyal Railway Works Office (demo client)",
    portal: "STATE_PORTAL",
    nameOfWork: "Nandyal ROB",
    bidType: "EPC",
    disciplines: ["ROADS"],
    location: "Nandyal",
    stateCode: "AP",
    publishedOn: "2026-07-03",
    submissionAt: "2026-08-04T15:00",
    openingAt: "2026-08-05T11:00",
  });
  decide(12, nandyal, "2026-07-10", {
    decision: "NO_GO",
    reasons: "Capacity: our bridge team is on the NH-44 package",
  });

  // NH-44 Bridge Package, Kurnool: from the portal to the letter of acceptance.
  count("OPP", 11);
  const towers = lead();
  const bridge = opportunity(12, "2026-10-22", {
    title: "NH-44 Bridge Package",
    clientCode: "CL-NHAI",
    source: "PORTAL",
    sector: "Bridges",
    discipline: "ROADS",
    location: "Kurnool",
    stateCode: "AP",
    valuePaise: 88.4 * crore,
    stage: "QUALIFIED",
  });
  approve("2026-10-23", "BD_OPPORTUNITY", bridge, ["kavitha.j"]);
  const nh44 = tender(
    18,
    "2026-10-24",
    {
      clientCode: "CL-NHAI",
      opportunityId: bridge,
      nitNo: "NHAI/PIU-KNL/NH44/BR/2026/03",
      portal: "CPPP",
      nameOfWork: "NH-44 Bridge Package, Kurnool: major bridge and approaches",
      bidType: "EPC",
      disciplines: ["ROADS"],
      location: "Kurnool",
      stateCode: "AP",
      estimatedPaise: 88.4 * crore,
      emdPaise: 88.4 * lakh,
      feePaise: 50_000_00,
      periodMonths: 24,
      publishedOn: "2026-10-20",
      prebidAt: "2026-11-05T11:00",
      submissionAt: "2026-11-28T15:00",
      openingAt: "2026-12-09T11:00",
    },
    {
      owner: vamsi,
      team: [
        [vamsi, "Costing"],
        [naveen, "Documents"],
      ],
    },
  );
  decide(14, nh44, "2026-10-30", {
    decision: "GO",
    reasons: "Bridges are our strength, and the site is near our plant",
    scores: { fit: 5, margin: 4, risk: 4, capacity: 3, competition: 3 },
  });
  moveOpportunity(
    store(at("2026-11-05"), kavitha),
    bridge,
    "PROPOSAL",
    "Pre-bid meeting held",
  );
  deposit(
    nh44,
    "EMD",
    27,
    "2026-11-20",
    { form: "BANK_GUARANTEE", neededOn: "2026-11-27" },
    {
      instrumentNo: "BG-HDFC-0458821",
      bank: "HDFC Bank, Kurnool",
      issuedOn: "2026-11-24",
      validTo: "2027-02-28",
    },
  );
  deposit(
    nh44,
    "FEE",
    28,
    "2026-11-20",
    { form: "ONLINE", neededOn: "2026-11-27" },
    { instrumentNo: "ONL-76904", issuedOn: "2026-11-24" },
  );
  bid(
    nh44,
    "2026-11-26",
    { estimate: "EST-0015" },
    { submittedAt: "2026-11-28T14:12", receipt: "CPPP-ACK-2026-118374" },
  );
  saveResults(at("2026-12-09", "16:00"), naveen, nh44, {
    bids: [
      { ours: true },
      { name: names.deccan, quotePaise: 87.31 * crore },
      { name: names.krishna, quotePaise: 88.62 * crore },
      { name: names.tunga, quotePaise: 90.4 * crore },
      { name: names.nallamala, technical: "FAILED" },
    ],
  });
  addNegotiation(at("2026-12-15"), naveen, nh44, {
    heldOn: "2026-12-15",
    note: "Client asked to confirm the completion period of 24 months and the girder launching method; no change in price.",
  });
  moveOpportunity(
    store(at("2026-12-15", "12:00"), kavitha),
    bridge,
    "NEGOTIATION",
    "Negotiation held",
  );
  // The Director has not decided yet.
  approve(
    "2026-12-17",
    "TDR_AWARD",
    award(6, nh44, "2026-12-16", {
      loaNo: "NHAI/PIU-KNL/LOA/2026/112",
      loaOn: "2026-12-16",
      valuePaise: 85.95 * crore,
      acceptBy: "2026-12-18",
    }),
    ["anil.m"],
  );

  const indore = tender(19, "2026-10-26", {
    clientName: "Indore Institute (demo client)",
    portal: "GEM",
    nameOfWork: "Institute building, Indore",
    bidType: "ITEM_RATE",
    disciplines: ["CIVIL"],
    location: "Indore",
    stateCode: "MP",
    publishedOn: "2026-10-23",
    submissionAt: "2026-11-12T15:00",
    openingAt: "2026-11-13T11:00",
  });
  decide(16, indore, "2026-10-31", {
    decision: "GO",
    reasons: "A first work in Madhya Pradesh",
  });
  bid(
    indore,
    "2026-11-10",
    { quotePaise: 21.887 * crore },
    { submittedAt: "2026-11-12T10:40", receipt: "GEM-ACK-2026-55120" },
  );
  saveResults(at("2026-11-13", "16:00"), naveen, indore, {
    bids: [{ ours: true }, { name: names.krishna, quotePaise: 21.5 * crore }],
  });
  closeLost(at("2026-11-18"), kavitha, indore, { reason: "Price" });

  // Lakeview Residency, Towers C and D: the bid goes in on 23 December.
  function lead() {
    count("LEAD", 14);
    const day = "2026-11-03",
      deps = at(day),
      { id } = createLead(
        deps,
        naveen,
        {
          title: "Lakeview Residency Phase 2, Towers C and D",
          clientCode: "CL-LDL",
          source: "REFERRAL",
          sector: "Building",
          region: "South",
          discipline: "CIVIL",
          location: "Hyderabad",
          stateCode: "TS",
          estimatePaise: 151.2 * crore,
          score: 80,
        },
        key(),
      );
    submitLead(deps, naveen, id, key());
    approve(day, "BD_LEAD", id, ["kavitha.j"]);
    const row = opportunity(11, "2026-11-10", {
      leadId: id,
      stage: "PROPOSAL",
      chancePct: 25,
      expectedOn: "2026-11-25",
    });
    approve("2026-11-11", "BD_OPPORTUNITY", row, ["kavitha.j"]);
    return row;
  }
  function opportunity(number, day, b) {
    count("OPP", number);
    const deps = at(day),
      { id } = createOpportunity(deps, naveen, b, key());
    submitOpportunity(deps, naveen, id, key());
    return id;
  }
  const lakeview = tender(
    21,
    "2026-11-26",
    {
      clientCode: "CL-LDL",
      opportunityId: towers,
      nitNo: "LDL/CIV/2026/07",
      portal: "CLIENT_SITE",
      nameOfWork: "Lakeview Residency, Towers C and D, civil and structure",
      bidType: "ITEM_RATE",
      disciplines: ["CIVIL"],
      location: "Hyderabad",
      region: "South",
      stateCode: "TS",
      estimatedPaise: 151.2 * crore,
      emdPaise: 1.512 * crore,
      feePaise: 25_000_00,
      periodMonths: 30,
      publishedOn: "2026-11-25",
      prebidAt: "2026-12-10T11:00",
      submissionAt: "2026-12-19T15:00",
      openingAt: "2026-12-24T11:00",
    },
    {
      owner: lakshmi,
      team: [
        [lakshmi, "Costing"],
        [naveen, "Documents"],
        [kavitha, "Tender Manager"],
      ],
    },
  );
  const credentials = [
    [
      4,
      "2026-08-10",
      {
        kind: "COMPLETED_WORK",
        title: "Completion certificate, Skyline Towers, Gachibowli",
        clientName: "Skyline Towers (demo client)",
        valuePaise: 96 * crore,
        issuedOn: "2025-02-28",
      },
      "Similar work",
    ],
    [
      7,
      "2026-10-05",
      {
        kind: "TURNOVER",
        title: "Audited financials FY 2025-26",
        issuedOn: "2026-09-25",
      },
      "Turnover",
    ],
  ].map(([number, day, b, usedFor]) => {
    count("CR", number);
    const deps = at(day),
      { id } = createCredential(deps, naveen, b, key());
    submitCredential(deps, naveen, id, key());
    approve(day, "BD_CREDENTIAL", id, ["kavitha.j"]);
    useCredential(at("2026-11-28"), naveen, lakeview, {
      credentialId: id,
      usedFor,
    });
    return id;
  });
  const works = at("2026-12-01");
  for (const [code, credentialId] of [
    ["TURNOVER", credentials[1]],
    ["SIMILAR_WORK", credentials[0]],
    ["NET_WORTH", credentials[1]],
    ["REGISTRATION"],
  ])
    checkEligibility(works, naveen, lakeview, code, {
      met: "YES",
      credentialId,
    });
  checkEligibility(works, naveen, lakeview, "JOINT_VENTURE", {
    waivedReason: "Bidding alone",
  });
  checkEligibility(works, naveen, lakeview, "BID_CAPACITY", {
    capacity: {
      turnoverPaise: 180 * crore,
      yearsMilli: 2500,
      factorMilli: 2000,
      balancePaise: 488 * crore,
    },
  });
  const site = addTask(at("2026-12-01"), kavitha, lakeview, {
    title: "Visit Towers C and D site",
    area: "SITE_VISIT",
    assigneeId: naveen.userId,
    dueOn: "2026-12-08",
  });
  addAddendum(at("2026-12-02"), naveen, lakeview, {
    issuedOn: "2026-12-02",
    title: "Revised drawings for the podium slab",
    affectsDocuments: true,
  });
  const queries = [
    [
      "Clause 4.2",
      "Is price escalation paid on steel and cement?",
      "Yes, by the RBI index formula",
    ],
    [
      "BOQ item 03.04",
      "Slab thickness 150 or 175 mm?",
      "175 mm, see revised drawing S-104 R2",
    ],
    [
      "Clause 9.4",
      "Retention 5% or 10%, and is it released against a bank guarantee?",
    ],
  ];
  queries.forEach(([clause, question, answer], i) => {
    const day = answer ? "2026-12-04" : "2026-12-11",
      deps = at(day),
      q = addQuery(deps, naveen, lakeview, { clause, question });
    sendQuery(deps, naveen, lakeview, q.id, {
      askedOn: day,
      replyBy: answer ? "2026-12-10" : "2026-12-19",
    });
    if (answer)
      answerQuery(at("2026-12-10", "15:0" + i), naveen, lakeview, q.id, {
        answer,
        answeredOn: "2026-12-10",
      });
  });
  decide(19, lakeview, "2026-12-06", {
    decision: "GO",
    reasons: "Same client, same site and a team that is on the spot",
    risks: "Steel price until the order is placed",
    scores: { fit: 4, margin: 4, risk: 3, capacity: 4, competition: 3 },
  });
  finishTask(at("2026-12-08", "17:00"), naveen, lakeview, site.id);
  const rates = addTask(at("2026-12-08"), kavitha, lakeview, {
    title: "Finish rates for Towers C and D",
    area: "ESTIMATION",
    assigneeId: lakshmi.userId,
    dueOn: "2026-12-19",
  });
  addTask(at("2026-12-08"), kavitha, lakeview, {
    title: "Similar work certificates and CVs",
    area: "TECHNICAL",
    assigneeId: naveen.userId,
    dueOn: "2026-12-21",
  });
  const moved = addAddendum(at("2026-12-14"), naveen, lakeview, {
    issuedOn: "2026-12-14",
    title: "Submission moved from 19 Dec to 23 Dec, 3 PM",
    dates: { submissionAt: "2026-12-23T15:00" },
  });
  for (const id of [
    s.one(
      "SELECT id FROM tdr_addenda WHERE tender_id=? AND number='Corrigendum 1'",
      lakeview,
    ).id,
    moved.id,
  ])
    acknowledgeAddendum(at("2026-12-14", "16:00"), kavitha, lakeview, id);
  const papers = [
    ["NIT", "NIT", "2026-11-25"],
    ["BOQ", "BOQ", "2026-11-25"],
    ["CONDITIONS", "General and special conditions", "2026-11-25"],
    ["DRAWINGS", "Structural drawings", "2026-11-25"],
    ["ADDENDUM", "Corrigendum 1", "2026-12-02"],
    ["OTHER", "Site visit photos", "2026-12-08", false],
    ["OTHER", "Pre-bid meeting minutes", "2026-12-10"],
    ["ADDENDUM", "Corrigendum 2", "2026-12-14"],
  ];
  const register = (id, title, list) =>
    list.forEach(([kind, name, datedOn, file = true]) => {
      const deps = at(datedOn > "2026-11-26" ? datedOn : "2026-11-26", "16:30");
      addDocument(
        deps,
        naveen,
        id,
        {
          kind,
          title: name,
          datedOn,
          ...(file && {
            fileId: files(deps).generatedPdf(
              naveen,
              {
                name: title + " " + name + ".pdf",
                entityType: "tdr_tenders",
                entityId: id,
              },
              certificate(title + " - " + name, "the end of the tender"),
              key(),
            ).id,
          }),
        },
        key(),
      );
    });
  register(lakeview, "TDR-0021", papers);
  deposit(
    lakeview,
    "FEE",
    32,
    "2026-12-15",
    { form: "ONLINE", neededOn: "2026-12-20" },
    { instrumentNo: "ONL-77120", issuedOn: "2026-12-16" },
  );
  const own = createSubmission(
    at("2026-12-17"),
    naveen,
    lakeview,
    { estimate: "EST-0012" },
    key(),
  );
  for (const code of ["PREQUALIFICATION", "SIGNED", "FINANCIAL"])
    tickBid(at("2026-12-18"), naveen, own.id, { code, done: true });
  // The guarantee waits for the money people.
  approve(
    "2026-12-18",
    "TDR_EMD",
    deposit(lakeview, "EMD", 31, "2026-12-18", {
      form: "BANK_GUARANTEE",
      neededOn: "2026-12-20",
    }),
    ["anil.m"],
  );
  finishTask(at("2026-12-19", "17:00"), lakshmi, lakeview, rates.id);

  // The clubhouse: horticulture from the CPWD schedule, the rest at our own rates.
  const club = tender(
    23,
    "2026-12-07",
    {
      clientCode: "CL-LDL",
      nitNo: "LDL/CIV/2026/09",
      portal: "CLIENT_SITE",
      nameOfWork: "Lakeview Residency clubhouse and landscaping",
      bidType: "LUMP_SUM",
      disciplines: ["CIVIL", "HORTICULTURE"],
      location: "Hyderabad",
      region: "South",
      stateCode: "TS",
      estimatedPaise: 9.8 * crore,
      emdPaise: 9.8 * lakh,
      feePaise: 5_000_00,
      periodMonths: 10,
      publishedOn: "2026-12-05",
      submissionAt: "2027-01-08T15:00",
    },
    { owner: lakshmi, team: [[lakshmi, "Costing"]] },
  );
  saveSchedules(at("2026-12-08"), naveen, club, {
    schedules: [{ code: "CPWD-HORT", year: "2023" }, { ownPlace: "Hyderabad" }],
  });

  // Kurnool bypass: the road tender. The go-ahead and the decision are open.
  const bypass = opportunity(15, "2026-12-09", {
    title: "Kurnool bypass minor bridges, Package 2",
    clientCode: "CL-NHAI",
    source: "PORTAL",
    sector: "Bridges",
    discipline: "ROADS",
    location: "Kurnool",
    stateCode: "AP",
    valuePaise: 42.6 * crore,
    stage: "QUALIFIED",
  });
  const roads = tender(
    26,
    "2026-12-10",
    {
      clientCode: "CL-NHAI",
      opportunityId: bypass,
      nitNo: "NHAI/PIU-KNL/NH44/MB/2026/11",
      portal: "CPPP",
      nameOfWork: "Kurnool bypass minor bridges, Package 2",
      bidType: "EPC",
      disciplines: ["ROADS"],
      location: "Kurnool",
      stateCode: "AP",
      estimatedPaise: 42.6 * crore,
      emdPaise: 42.6 * lakh,
      feePaise: 25_000_00,
      periodMonths: 18,
      publishedOn: "2026-12-08",
      prebidAt: "2026-12-22T11:00",
      submissionAt: "2027-01-12T15:00",
    },
    { owner: vamsi, team: [[vamsi, "Costing"]] },
  );
  // The older edition is of the year of the NIT; the draft is for comparison.
  saveSchedules(at("2026-12-11"), naveen, roads, {
    schedules: [
      { code: "MORTH-SDB", year: "2019" },
      { code: "APRB-SSR-RB", year: "2024-25" },
      { code: "APRB-SSR-RB", year: "2025-26", useAs: "COMPARE" },
    ],
  });
  addTask(at("2026-12-11"), kavitha, roads, {
    title: "Prepare the go or no-go",
    area: "DECISION",
    assigneeId: vamsi.userId,
    dueOn: "2026-12-21",
  });

  // The new tender at Bhopal: civil, electrical and horticulture schedules with
  // the cost index of the place.
  const bhopal = tender(
    27,
    "2026-12-13",
    {
      clientCode: "CL-GOVBPL",
      nitNo: "GOVBPL/CIV/2026-27/14",
      portal: "CPPP",
      nameOfWork:
        "Office and training block, Bhopal: civil, electrical and landscape",
      bidType: "PERCENTAGE",
      disciplines: ["CIVIL", "ELECTRICAL", "HORTICULTURE"],
      location: "Bhopal",
      stateCode: "MP",
      estimatedPaise: 24.864 * crore,
      emdPaise: 49.728 * lakh,
      feePaise: 5_000_00,
      periodMonths: 15,
      publishedOn: "2026-12-12",
      prebidAt: "2026-12-22T11:00",
      submissionAt: "2027-01-06T15:00",
      openingAt: "2027-01-07T11:00",
    },
    {
      team: [
        [lakshmi, "Costing"],
        [naveen, "Documents"],
        [kavitha, "Tender Manager"],
      ],
    },
  );
  saveSchedules(at("2026-12-14"), naveen, bhopal, {
    schedules: ["CPWD-DSR-CIV", "CPWD-DSR-EM", "CPWD-HORT"].map((code) => ({
      code,
      year: "2023",
      indexMilli: 112000,
      indexPlace: "Bhopal",
    })),
  });
  saveBoq(at("2026-12-14", "12:00"), naveen, bhopal, {
    items: tenderBoq((code, year) =>
      s.all(
        "SELECT i.code,i.unit,i.rate_paise FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE b.company_id=? AND b.company_wide=1 AND b.code=? AND b.year_label=? AND i.deleted_at IS NULL ORDER BY i.rowid",
        s.c,
        code,
        year,
      ),
    ),
  });
  register(bhopal, "TDR-0027", [
    ["NIT", "NIT", "2026-12-12"],
    // The workbook is made from the items.
    ["BOQ", "BOQ, 184 items", "2026-12-12", false],
  ]);
  decide(20, bhopal, "2026-12-15", {
    decision: "GO",
    reasons: "The first tender on the schedules of the CPWD at Bhopal",
  });
  // No project may start before the award is accepted and handed over.
  console.info(
    "skipped: bd, hand-over of TDR-0018 to Projects, the award waits for the Director",
  );
}
