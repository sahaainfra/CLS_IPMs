import { withCtr } from "../../src/server/modules/ctr/index.js";
import {
  start,
  edit,
  submit,
  publish,
} from "../../src/server/modules/ctr/registration.js";
import { reviewFirm } from "../../src/server/modules/ctr/registrationLife.js";
import {
  firms,
  requests,
  persist,
  rulesOf,
} from "../../src/server/modules/ctr/registrationFields.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { store } from "../../src/server/modules/updates/store.js";
import { checklist, tradeUnits } from "../../src/shared/registration.js";
import { certificate } from "./plant.js";
// Opening records retain their partners and orders. All new registrations run
// through the same two stewards and the project and company reviewers.
export function seedRegistrations(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let time;
  const deps = withCtr({
      db,
      config,
      clock: () => Date.parse("2026-12-" + time + "Z"),
    }),
    wf = workflow(deps);
  for (const [i, code] of [
    "BHC",
    "PILING",
    "SGE",
    "VEW",
    "SSE",
    "BES",
    "GBE",
    "CCE",
  ].entries()) {
    time = "12T04:30:00";
    const base = store(deps, { companyId: "CLS" }),
      partner = base.one(
        "SELECT * FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND state='APPROVED' AND deleted_at IS NULL",
        base.c,
        code,
      );
    if (!partner) continue;
    const old = base.one(
      "SELECT * FROM ctr_subcontractors WHERE partner_id=?",
      partner.id,
    );
    if (
      old &&
      base.one(
        "SELECT id FROM ctr_subcontractor_requests WHERE subcontractor_id=?",
        old.id,
      )
    )
      continue;
    const p = partner.project_id,
      lake = p === "LVR-A",
      a = base.person("CLS:" + (lake ? "sunil.t" : "anand.k")),
      s = store(deps, a),
      g = { deps, actor: a, s, projectId: p };
    const sai = code === "SSE",
      state = lake ? "Telangana" : "Andhra Pradesh",
      city = old?.city || JSON.parse(partner.details).city,
      gstin = old?.gstin || JSON.parse(partner.details).gstin,
      // The PAN of a firm stands inside its GSTIN.
      pan = old?.pan || gstin.slice(2, 12),
      name = partner.name;
    const trades = old
        ? JSON.parse(old.trades)
        : [lake ? "Electrical" : "Girder launching"],
      trade = trades[0];
    const fields = {
      name,
      tradeName: name,
      constitution: old?.constitution || "FIRM",
      started: 2011,
      address: sai ? "Kukatpally, Hyderabad" : "Industrial Estate, " + city,
      city,
      state,
      pin: lake ? "500072" : "518001",
      siteAddress: lake ? "Lakeview" : "NH-44",
      msmeNo: (lake ? "UDYAM-TS-00-" : "UDYAM-AP-00-") + String(i + 1).padStart(7, "0"),
      msmeCategory: old?.msme_category || "MICRO",
      owner: {
        name: sai ? "K Saibabu" : "P Kumar",
        designation: "Partner",
        mobile: "0000002207",
        email: "partner" + i + "@example.invalid",
        acknowledgeDebit: true,
      },
      site: {
        name: code==="BHC"?"Srinivas B":code==="PILING"?"Ramakrishna P":sai ? "P Ravi" : "T Rao",
        designation: "Site in-charge",
        mobile: code==="PILING"?"0000004431":"0000005518",
        signMeasurements: true,
        acknowledgeDebit: true,
      },
      accounts: {
        name: "M Lalitha",
        designation: "Accounts",
        mobile: "000000520" + i,
      },
      pan,
      panSeen: true,
      panName: name,
      gstStatus: "REGISTERED",
      gst: [
        {
          state,
          gstin,
          from: "2019-04-01",
        },
      ],
      accountName: name,
      accountNumber:
        "0000026" + i + (sai ? "3304" : code === "PILING" ? "0045" : "820" + i),
      ifsc: "DEMO0000012",
      bank: "Demo Bank",
      branch: city,
      licenceNo: "DEMO-CL-" + i,
      issuer: "Labour Commissioner",
      workers: i === 0 ? 100 : 60,
      licenceTo: old?.labour_licence_to || "2027-08-31",
      pfCode: "PF-TEST-" + i,
      esiCode: "ESI-TEST-" + i,
      bocwNo: "TEST-" + i,
      insurer: "Demo Insurance",
      policyNo: "WC-" + i,
      covered: i === 0 ? 100 : 60,
      policyTo: old?.compensation_policy_to || "2027-06-30",
      safetyOfficer: "P Lal",
      accidents: 0,
      trades,
      regions: state,
      manpower: [{ trade, skilled: 22, semiSkilled: 16, unskilled: 10 }],
      machines: [{ machine: lake ? "Mixer" : "Crane", count: 2 }],
      turnover: [210, 285, 340].map((n, j) => ({
        year: 2023 + j,
        valuePaise: n * 10000000,
      })),
      works: [1, 2, 3].map((n) => ({
        client: "Demo client " + n,
        project: "Residency " + n,
        valuePaise: n * 45000000,
        year: 2022 + n,
      })),
      reference1: "B Rao · Demo client 1",
      reference2: "M Kumar · Demo client 2",
      workload: "Site works",
      workloadPaise: 48000000,
      rates: (trade === "Electrical"
        ? [
            ["Point wiring", 680, "Point"],
            ["Power point", 1000, "Point"],
            ["Distribution board", 4800, "No"],
          ]
        : [[trade, 840, tradeUnits[trade][0]]]
      ).map(([item, n, unit]) => ({
        item,
        ratePaise: Number(n) * 100,
        trade,
        unit,
        validTo: "2027-03-31",
      })),
      class: i === 2 ? "C" : i === 1 ? "A" : "B",
      approvedTrades: trades,
      projects: [p],
      documents: {},
    };
    const key = "demo-scr-" + code;
    for (const d of checklist(fields, rulesOf(s, p))) {
      if (d.key === "lower") continue;
      const file = files(deps).generatedPdf(
        a,
        { projectId: p, name: d.key + ".pdf" },
        certificate(
          name + " - " + d.label.split(" · ")[0],
          d.validTo || "as filed",
        ),
        key + "-" + d.key,
      );
      fields.documents[d.key] = { fileId: file.id };
    }
    if (old) {
      const { requestId } = edit(deps, a, old.id, { fields }, true);
      const draft = s.find(requests, requestId);
      persist(g, requests, { kind: "INITIAL", state: "APPROVED" }, draft);
      publish(g, old, s.find(requests, requestId), "2026-04-15");
      reviewFirm(g, s.find(firms, old.id));
      continue;
    }
    const { id } = start(deps, a, { projectId: p, partner: code, fields }, key);
    if (sai)
      persist(g, requests, { comparison_no: "CS-0023" }, s.find(requests, id));
    submit(deps, a, id, key);
    for (const [login, at] of [
      ["padma.l", "13T04"],
      ["gopal.r", "13T08"],
      ["suresh.k", "15T05"],
      [lake ? "ramesh.p" : "venkat.s", "16T04"],
      ["anil.m", "16T06"],
      ["lakshmi.v", "16T08"],
    ]) {
      if (sai && login === "lakshmi.v") break;
      time = at + ":30:00";
      const user = s.person("CLS:" + login),
        { taskId } = wf.protocol(user, { docType: "CTR_SUB_REG", docId: id });
      wf.transition(
        user,
        taskId,
        "act",
        { action: "approve", comment: "Checked the registration" },
        key + "-" + login,
      );
    }
  }
}
