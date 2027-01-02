// Client billing of the two projects up to 18 Dec 2026: the bills before the
// ERP, the two with the client, the drafts of December, and the registers beside
// them. All of it is invented, and all of it goes through the services. The
// totals of what is certified and received stay those of Step 11.
import { files } from "../../src/server/modules/core/files/service.js";
import { ensureSeries } from "../../src/server/modules/core/numbering/index.js";
import { atomic, instant, store } from "../../src/server/modules/updates/store.js";
import { saveBill } from "../../src/server/modules/bill/bills.js";
import { shareOf } from "../../src/server/modules/bill/calc.js";
import { recordCertification } from "../../src/server/modules/bill/certifications.js";
import { lateMilestones } from "../../src/server/modules/bill/deductions.js";
import { withBill } from "../../src/server/modules/bill/index.js";
import { enterWithheld } from "../../src/server/modules/bill/withheld.js";
import {
  recordEarlierBill,
  recordEarlierCertification,
  recordEarlierEntries,
  recordEarlierReceipt,
  recordSignedTerms,
} from "../../src/server/modules/bill/provision.js";
import {
  recordInstruction,
  saveConsumption,
  saveDeviation,
  saveExtraItem,
} from "../../src/server/modules/bill/registers.js";
import { billScope, contractOf, series } from "../../src/server/modules/bill/service.js";
import { billFlag, homeView } from "../../src/shared/bill.js";
import { pdfPage } from "./engg.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  rupees = (n) => Math.round(n * 100),
  civil = "Civil and structure",
  services = "Lifts and E&M";
// part, code, item, unit, quantity in thousandths, rate in rupees
const ra18 = [
  [civil, "C-3.03", "RCC M30 in slabs and beams, Tower B slabs 11 and 12", "m³", 398500, 9600],
  [civil, "C-3.02", "RCC M40 in columns and walls", "m³", 96000, 11200],
  [civil, "C-2.05", "Reinforcement Fe550D", "MT", 92400, 78500],
  [civil, "C-2.08", "Shuttering for slabs and beams", "m²", 3980000, 680],
  [civil, "C-4.01", "Block masonry 200 mm, Tower B floor 6", "m²", 4120000, 1480],
  [civil, "C-5.02", "Internal plaster 12 mm, Tower A floor 6", "m²", 9800000, 310],
  [civil, "C-5.05", "External plaster 20 mm", "m²", 6609500, 400],
  [services, "E-1.03", "Conduit 25 mm", "m", 4800000, 185],
  [services, "E-2.01", "FRLS wire 1.5 sq mm", "m", 18000000, 32.5],
  [services, "E-2.03", "FRLS wire 4 sq mm", "m", 9600000, 71],
  [services, "E-4.02", "DB 8-way TPN", "nos", 24000, 18400],
];
const ra19 = [
  [civil, "C-3.03", "RCC M30 in slabs and beams, Tower B slab 13", "m³", 199250, 9600],
  [civil, "C-2.05", "Reinforcement Fe550D, Tower B slab 13", "MT", 26300, 78500],
  [civil, "C-2.08", "Shuttering for slabs and beams, Tower B slab 13", "m²", 2960000, 680],
  [services, "E&M", "E&M lines of December, as in the paper book", "lot", 1000, 1460000],
];
// The opening of Step 11 in the detail that the bills need: the retention to the
// paisa, the security deposit of NH-44, and the pier caps in place of the pile
// cap P6 and the piles P8, which come with SPS-15 and SPS-16. Its total stays.
function alignOpening(g) {
  const { s, projectId } = g,
    bill = s.one(
      "SELECT * FROM bill_client_bills WHERE company_id=? AND project_id=? AND reference='Opening billing' AND deleted_at IS NULL",
      s.c,
      projectId,
    );
  if (!bill) return false;
  const kept = s.one(
    "SELECT * FROM bill_deductions WHERE company_id=? AND bill_id=? AND kind='Retention' AND deleted_at IS NULL",
    s.c,
    bill.id,
  );
  s.save("bill_deductions", { amount_paise: shareOf(bill.amount_paise, 500) }, kept);
  if (projectId !== bridge) return true;
  s.save("bill_deductions", {
    project_id: projectId,
    bill_id: bill.id,
    kind: "Security deposit",
    basis: "Certified opening balance",
    amount_paise: shareOf(bill.amount_paise, 250),
    party_type: "CLIENT",
  });
  const stage = (code) =>
      s.one(
        "SELECT * FROM proj_payment_stages WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        projectId,
        code,
      ),
    out = ["01-C-P6", "01-P-P8"].map(stage),
    into = ["02-C-A1", "02-C-P1", "02-C-P2", "02-C-P3"].map(stage),
    total = (rows) => rows.reduce((n, r) => n + r.amount_paise, 0);
  if (total(out) !== total(into)) throw Error("The opening does not balance");
  for (const x of out)
    s.save(
      "bill_client_lines",
      { deleted_at: instant(g.deps) },
      s.one(
        "SELECT * FROM bill_client_lines WHERE company_id=? AND bill_id=? AND stage_id=? AND deleted_at IS NULL",
        s.c,
        bill.id,
        x.id,
      ),
    );
  for (const x of into)
    s.save("bill_client_lines", {
      project_id: projectId,
      bill_id: bill.id,
      kind: "STAGE",
      stage_id: x.id,
      claimed_bp: 10000,
      amount_paise: x.amount_paise,
    });
  return true;
}
export function seedBillRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let now = 0;
  const deps = withBill({ db, config, clock: () => now }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    changes = () => s.one("SELECT total_changes() n").n;
  if (s.one("SELECT 1 FROM bill_bills WHERE company_id=?", s.c)) return 0;
  const before = changes(),
    at = (time) => (now = Date.parse(time.replace(" ", "T") + ":00+05:30")),
    who = (login) => s.person("CLS:" + login),
    surveyor = (p) => who(p === lake ? "pavan.r" : "mounika.s"),
    call = (actor, projectId, body, params) => ({
      actor,
      params,
      body: { projectId, ...body },
    });
  return atomic(db, () => {
    at("2026-12-05 10:00");
    // Without the opening of Step 11 there is no story to tell.
    if (
      ![lake, bridge].every((p) =>
        alignOpening(billScope(deps, who("anil.m"), p, homeView, billFlag)),
      )
    )
      return changes() - before;
    ensureSeries(db, { companyId: s.c, series: "BILL_CLI", next_no: 9, ...series.BILL_CLI });
    // One page that stands for the paper of the client.
    const paper = (projectId, name, title) => {
      const line = (y, size, text) =>
        `BT /F1 ${size} Tf 60 ${y} Td (${text.replace(/[()\\]/g, "\\$&")}) Tj ET\n`;
      return files(deps).generatedPdf(
        surveyor(projectId),
        { projectId, name: name + ".pdf", purpose: "OTHER" },
        pdfPage(
          line(760, 15, title) +
            line(734, 11, "CLS Infra - " + projectId) +
            line(712, 10, "Demonstration paper. Invented figures."),
          595,
          842,
        ),
        "demo-bill-" + name,
      ).id;
    };
    const part = (projectId, name) =>
        s.one(
          "SELECT id FROM proj_payment_parts WHERE company_id=? AND project_id=? AND name=? AND deleted_at IS NULL",
          s.c,
          projectId,
          name,
        ).id,
      line = ([name, code, description, unit, milli, rate]) => ({
        partId: part(lake, name),
        code,
        description,
        unit,
        milli,
        ratePaise: rupees(rate),
      }),
      stage = (code) =>
        s.one(
          "SELECT id FROM proj_payment_stages WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          bridge,
          code,
        ).id,
      earlier = (projectId, body) =>
        recordEarlierBill(deps, call(surveyor(projectId), projectId, body)).id,
      certified = (projectId, billId, name, byName, more = {}) =>
        recordEarlierCertification(
          deps,
          call(surveyor(projectId), projectId, {
            billId,
            fileId: paper(projectId, name + "-certificate", "Certificate of " + name),
            byName,
            ...more,
          }),
          "demo-cert-" + name,
        ),
      received = (projectId, billId, name, body) =>
        recordEarlierReceipt(
          deps,
          call(who("naveen.k"), projectId, { billId, ...body }),
          "demo-receipt-" + name,
        );

    // ---------- what the contracts say, and the guarantees ----------
    const manager = who("harish.n");
    recordSignedTerms(
      deps,
      call(manager, lake, {
        certifyingChain: [{ step: "CERTIFIED", by: "Spectrum Consultants (PMC)", word: "certifies" }],
        registersRule: "ALTERNATE",
        // The secured advance is for reinforcement steel (ERP-135).
        securedItems: ["ITM-00125"],
        // Invented shares and quantities of the demonstration contract (ERP-136). The price of
        // steel and cement moves the certified bills of a quarter. The E&M lot of the paper book
        // has no quantity of steel or cement, so RA-19 is not known yet.
        values: {
          priceComponents: [
            { name: "Steel", bp: 2000, index: "Steel, demo index" },
            { name: "Cement", bp: 1000, index: "Cement, demo index" },
          ],
          priceCycle: "QUARTERLY",
          priceValue: "CERTIFIED",
          consumptionNorms: [
            { code: "C-2.05", material: "Steel", milli: 1000 },
            { code: "C-2.08", material: "Steel", milli: 0 },
            { code: "C-3.02", material: "Cement", milli: 420 },
            { code: "C-3.03", material: "Cement", milli: 380 },
          ],
          consumptionRule:
            "Above the limit is the contractor's own wastage. Below the limit the contractor explains the use to the client.",
        },
        consumptionItems: [
          ["Steel", "ITM-00125"],
          ["Cement", "CEM-00019"],
        ],
        sourceNote: "Demo contract LDL/CIV/2024/11, invented terms",
      }),
    );
    recordSignedTerms(
      deps,
      call(manager, bridge, {
        certifyingChain: [
          { step: "RECOMMENDED", by: "AE", word: "recommends" },
          { step: "CERTIFIED", by: "PIU", word: "approves" },
        ],
        stagePartClaim: false,
        // Invented shares and indices of the price adjustment, every month (ERP-136).
        values: {
          priceComponents: [
            { name: "Steel", bp: 4000, index: "Steel for bridges, demo index" },
            { name: "Labour", bp: 2500, index: "Labour, demo index" },
          ],
          priceCycle: "MONTHLY",
          priceValue: "CLAIMED",
        },
        sourceNote: "Demo contract NHAI/PIU-KNL/NH44/BR/2025/03, invented terms",
      }),
    );
    for (const [projectId, number, amount, valid_to] of [
      [lake, "Mobilisation advance guarantee", 81400000, "2027-03-31"],
      [bridge, "Mobilisation advance guarantee 1", 47300000, "2027-03-31"],
      [bridge, "Mobilisation advance guarantee 2", 47300000, "2027-06-30"],
    ])
      billScope(deps, manager, projectId, homeView, billFlag).s.save("proj_guarantees", {
        project_id: projectId,
        number,
        kind: "ADVANCE",
        bank: "SBI",
        source: "REGISTER",
        amount_paise: rupees(amount),
        valid_to,
      });

    // ---------- the bills before the ERP ----------
    const secured = (kind, sign, amount) => ({
        kind,
        sign,
        amountPaise: rupees(amount),
        source: "EARLIER_BILLS",
      }),
      month = (from, to) => ({ periodFrom: from, periodTo: to });
    earlier(lake, {
      reference: "LVR-A/RA-16",
      kind: "RA",
      state: "CERTIFIED",
      clientState: "PAID",
      ...month("2026-09-01", "2026-09-30"),
      submittedOn: "2026-10-06",
      certificationDueOn: "2026-10-21",
      certifiedOn: "2026-10-21",
      paidOn: "2026-11-19",
      grossPaise: rupees(39680000),
      certifiedPaise: rupees(39680000),
      // Only the secured advance is known of this bill: RA-17 took it back.
      deductions: [secured("SECURED_PAID", 1, 3510000)],
      note: "Certified and paid in full before the ERP. The net is not on record.",
    });
    const esc = earlier(lake, {
      reference: "LVR-A/ESC-03",
      kind: "ESCALATION",
      state: "CERTIFIED",
      clientState: "CERTIFIED",
      ...month("2026-07-01", "2026-09-30"),
      submittedOn: "2026-10-20",
      certificationDueOn: "2026-11-04",
      certifiedOn: "2026-12-04",
      paymentDueOn: "2027-01-03",
      grossPaise: rupees(1842600),
      certifiedPaise: rupees(1796300),
      certifiedNetPaise: rupees(2065745),
      lines: [
        {
          kind: "ESCALATION",
          code: "ESC-03",
          description: "Steel and cement, July to September 2026",
          amountPaise: rupees(1842600),
        },
      ],
    });
    certified(lake, esc, "LVR-A-ESC-03", "Spectrum Consultants");
    const taxed = rupees(40530000),
      ra17 = earlier(lake, {
        reference: "LVR-A/RA-17",
        kind: "RA",
        state: "CERTIFIED",
        clientState: "CERTIFIED",
        ...month("2026-10-01", "2026-10-31"),
        submittedOn: "2026-11-07",
        certificationDueOn: "2026-11-22",
        certifiedOn: "2026-11-29",
        paymentDueOn: "2026-12-29",
        grossPaise: rupees(41250000),
        certifiedPaise: taxed,
        certifiedNetPaise: rupees(40860000),
        deductions: [
          { kind: "GST", sign: 1, bp: 1800, basePaise: taxed, amountPaise: shareOf(taxed, 1800) },
          secured("SECURED_PAID", 1, 3840000),
          secured("SECURED_RECOVERED", -1, 3510000),
          { kind: "RETENTION", sign: -1, bp: 500, basePaise: taxed, amountPaise: shareOf(taxed, 500) },
          { kind: "ADVANCE", sign: -1, bp: 1000, basePaise: taxed, amountPaise: shareOf(taxed, 1000) },
          { kind: "TDS", sign: -1, bp: 200, basePaise: taxed, amountPaise: shareOf(taxed, 200) },
          { kind: "CESS", sign: -1, bp: 100, basePaise: taxed, amountPaise: shareOf(taxed, 100) },
        ],
      });
    certified(lake, ra17, "LVR-A-RA-17", "Spectrum Consultants", {
      differences: [
        {
          code: "E-4.05",
          claimedPaise: rupees(720000),
          certifiedPaise: 0,
          reason: "DEFERRED",
          note: "Main LT panel: pay on testing",
        },
      ],
    });
    const statement = (reference, kindOf, body) =>
      earlier(bridge, {
        reference,
        kind: "STAGE",
        state: "CERTIFIED",
        clientState: "CERTIFIED",
        ...kindOf,
        ...body,
      });
    const sps13 = statement("NH44-B/SPS-13", month("2026-09-01", "2026-09-30"), {
      submittedOn: "2026-10-03",
      certificationDueOn: "2026-10-18",
      certifiedOn: "2026-10-28",
      paymentDueOn: "2026-11-27",
      grossPaise: rupees(24000000),
      certifiedPaise: rupees(24000000),
      certifiedNetPaise: rupees(22380000),
    });
    certified(bridge, sps13, "NH44-B-SPS-13", "PIU Kurnool", {
      workedNetPaise: rupees(22320000),
    });
    received(bridge, sps13, "SPS-13", {
      receivedOn: "2026-12-02",
      amountPaise: rupees(21140000),
      bankRef: "DEMO-UTR-1302",
      note: "Short, and no advice came with it",
    });
    const sps14 = statement("NH44-B/SPS-14", month("2026-10-01", "2026-10-31"), {
      submittedOn: "2026-11-04",
      certificationDueOn: "2026-11-19",
      certifiedOn: "2026-11-25",
      paymentDueOn: "2026-12-25",
      grossPaise: rupees(25800000),
      certifiedPaise: rupees(25800000),
      certifiedNetPaise: rupees(15394000),
    });
    certified(bridge, sps14, "NH44-B-SPS-14", "PIU Kurnool");
    const nh = billScope(deps, who("venkat.s"), bridge, homeView, billFlag);
    for (const m of lateMilestones(nh, "2026-10-31"))
      enterWithheld(
        nh,
        contractOf(nh),
        s.find("bill_bills", sps14),
        m,
        "2026-11-25",
        "demo-withheld-" + m.code,
        false,
      );
    const sps15 = earlier(bridge, {
      reference: "NH44-B/SPS-15",
      kind: "STAGE",
      state: "SUBMITTED",
      clientState: "SUBMITTED",
      ...month("2026-11-01", "2026-11-30"),
      submittedOn: "2026-12-05",
      certificationDueOn: "2026-12-20",
      grossPaise: rupees(33540000),
      lines: ["01-C-P6", "02-P-P6", "02-C-P4", "02-C-P5"].map((code) => ({
        stageId: stage(code),
      })),
    });
    saveExtraItem(
      deps,
      call(surveyor(bridge), bridge, {
        kind: "CHANGE_OF_SCOPE",
        description: "Two box culverts at the Kurnool-side approach",
        amountPaise: rupees(6240000),
      }),
      {
        reference: "COS-02",
        source: "EARLIER",
        state: "WITH_CLIENT",
        sent_on: "2026-11-28",
      },
    );

    // ---------- December at Lakeview ----------
    at("2026-12-08 16:00");
    const bill18 = earlier(lake, {
      reference: "LVR-A/RA-18",
      kind: "RA",
      state: "SUBMITTED",
      clientState: "SUBMITTED",
      ...month("2026-11-01", "2026-11-30"),
      submittedOn: "2026-12-08",
      certificationDueOn: "2026-12-23",
      grossPaise: rupees(29236200),
      lines: ra18.map(line),
      // As on the paper file of the bill. The registers go with every other bill.
      checklist: [
        ["MEASURED", "DONE", "Measurement book of November"],
        ["GATES", "DONE", "RFIs of every line approved"],
        ["MIN_INTERIM_BILL", "NOT_NEEDED"],
        ["LABOUR_DOCUMENTS", "NOT_NEEDED"],
        ["REGISTERS", "NOT_NEEDED"],
        ["DEVIATION", "DONE"],
        ["CONSUMPTION", "DONE", "MCC-03"],
        ["PRICE_VARIATION", "NOT_NEEDED"],
        ["GUARANTEES", "DONE"],
        ["DEDUCTIONS", "DONE"],
      ].map(([key, word, evidence]) => ({ key, word, evidence })),
      // TMT at site and not built in, 96.500 t at the contract rate.
      materials: [{ name: "TMT Fe550D", unit: "MT", quantityMilli: 96500, ratePaise: rupees(58400) }],
    });
    saveConsumption(
      deps,
      call(surveyor(lake), lake, {
        billId: bill18,
        on: "2026-12-08",
        materials: [
          { material: "Steel", unit: "t", theoreticalMilli: 6240000, actualMilli: 6402240, ratePaise: rupees(58400) },
          { material: "Cement", unit: "t", theoreticalMilli: 18420000, actualMilli: 18198960 },
        ],
      }),
      { reference: "MCC-03", source: "EARLIER" },
    );
    const asked = recordInstruction(
      deps,
      call(surveyor(lake), lake, {
        fileId: paper(lake, "site-order-book-46", "Site order book, page 46"),
        givenOn: "2026-12-02",
        givenBy: "Arvind S",
        firm: "Spectrum Consultants",
        channel: "SITE_ORDER_BOOK",
        documentRef: "Page 46",
        description: "Chase and make good for conduits in RCC walls",
        leadsTo: "EXTRA",
      }),
      "demo-cli-9",
      { source: "EARLIER", state: "APPROVED" },
    );
    saveExtraItem(
      deps,
      call(surveyor(lake), lake, {
        kind: "EXTRA",
        instructionId: asked.id,
        description: "Chasing and making good for conduits in RCC walls",
        unit: "m",
        quantityMilli: 1600000,
        ratePaise: rupees(240),
        rateBasis: "Rate analysis",
      }),
      {
        reference: "EI-04",
        source: "EARLIER",
        state: "WITH_CLIENT",
        sent_on: "2026-12-05",
      },
    );
    at("2026-12-10 11:00");
    saveDeviation(
      deps,
      call(surveyor(lake), lake, {
        itemCode: "E-2.01",
        description: "FRLS wire 1.5 sq mm",
        unit: "m",
        contractMilli: 60000000,
        executedMilli: 52800000,
        forecastMilli: 25200000,
        on: "2026-12-10",
      }),
      {
        reference: "DS-03",
        source: "EARLIER",
        state: "WITH_CLIENT",
        sent_on: "2026-12-10",
      },
    );
    at("2026-12-12 17:00");
    recordCertification(
      deps,
      call(surveyor(lake), lake, {
        billId: bill18,
        stage: "CHECKED",
        on: "2026-12-12",
        byName: "Arvind S, Spectrum Consultants",
        fileId: paper(lake, "RA-18-check", "Check measurement of RA-18"),
      }),
      "demo-check-ra-18",
    );

    // ---------- 16 to 18 December ----------
    at("2026-12-16 15:00");
    received(lake, esc, "ESC-03", {
      receivedOn: "2026-12-16",
      amountPaise: rupees(2065745),
      bankRef: "DEMO-UTR-0303",
    });
    const pier = s.one(
      "SELECT id FROM bill_client_bill_items WHERE company_id=? AND bill_id=? AND item_code='02-P-P6'",
      s.c,
      sps15,
    ).id;
    recordCertification(
      deps,
      call(surveyor(bridge), bridge, {
        billId: sps15,
        stage: "RECOMMENDED",
        on: "2026-12-16",
        byName: "Sanjay M, Kurnool Highway Consultants",
        fileId: paper(bridge, "SPS-15-recommendation", "Recommendation of SPS-15"),
        items: [
          {
            itemId: pier,
            certifiedBp: 0,
            reason: "DEFERRED",
            note: "NCR-0020 cube result below the limit; cores awaited",
          },
        ],
      }),
      "demo-recommend-sps-15",
    );
    at("2026-12-18 09:30");
    earlier(lake, {
      reference: "LVR-A/ESC-04",
      kind: "ESCALATION",
      state: "DRAFT",
      ...month("2026-10-01", "2026-12-31"),
      grossPaise: 0,
      note: "Waiting for the December indices",
    });
    earlier(bridge, {
      reference: "NH44-B/PA-15",
      kind: "ESCALATION",
      state: "DRAFT",
      ...month("2026-11-01", "2026-11-30"),
      grossPaise: rupees(684200),
      lines: [
        {
          kind: "ESCALATION",
          code: "PA-15",
          description: "Price adjustment of November 2026",
          amountPaise: rupees(684200),
        },
      ],
    });
    const entries = recordEarlierEntries(
      deps,
      call(surveyor(lake), lake, {
        entries: ra19.map((x) => ({
          ...line(x),
          measuredOn: "2026-12-16",
          // The three lines of slab 13: Quality knows the place (ERP-133).
          ...(x[2].endsWith("slab 13") && {
            place: "Tower B, slab 13",
            wbsCode: lake + (x[1] === "C-2.05" ? ".04.002" : ".03.004"),
          }),
        })),
      }),
      "demo-mb-ra-19",
    );
    saveBill(
      deps,
      call(surveyor(lake), lake, {
        ...month("2026-12-01", "2026-12-31"),
        mbEntryIds: entries,
      }),
    );
    saveBill(
      deps,
      call(surveyor(bridge), bridge, {
        ...month("2026-12-01", "2026-12-31"),
        note: "Pile cap P7 is not achieved yet: it is poured today",
        stages: [
          {
            stageId: stage("01-P-P8"),
            hold: { source: "NCR", no: "NCR-0022", reason: "Pile P8-3 is in closure review" },
          },
          {
            stageId: stage("02-P-P6"),
            hold: { source: "NCR", no: "NCR-0020", reason: "Open: the cores are awaited" },
          },
        ],
      }),
    );
    return changes() - before;
  });
}
