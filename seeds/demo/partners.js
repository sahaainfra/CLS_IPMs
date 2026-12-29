import { withCtr } from "../../src/server/modules/ctr/index.js";
import { withMdm } from "../../src/server/modules/mdm/index.js";
import { files } from "../../src/server/modules/core/files/service.js";
import {
  checkChange,
  createChange,
} from "../../src/server/modules/mdm/partnerChanges.js";
import {
  partnerRows,
  statutoryOf,
} from "../../src/server/modules/mdm/partnerMaster.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { store } from "../../src/server/modules/updates/store.js";
import { partnerChange, partnerPapers } from "../../src/shared/partners.js";
import { certificate } from "./plant.js";
// Tax details and bank accounts of the demo partners, each through its
// approval. Every number is made up: no PAN, GSTIN, IFSC or account like these
// was ever given to anybody.
const gst = (gstin, tradeName, status = "ACTIVE") => ({
  gstin,
  tradeName,
  status,
  checkedOn: "2026-12-08",
});
const suppliers = [
  [
    "TILES",
    "DEMCT0012A",
    [gst("36DEMCT0012A1Z1", "Balaji Tiles")],
    { no: "UDYAM-TS-00-0000012", category: "SMALL", certifiedOn: "2023-04-12" },
    ["Sri Balaji Tiles", "000003100712", "HDFC0DEMO01"],
  ],
  [
    "GCA",
    "DEMOA0001A",
    [
      gst("36DEMOA0001A1Z1", "Godavari Cement"),
      gst("37DEMOA0001A1Z2", "Godavari Cement"),
    ],
    {
      no: "UDYAM-TS-00-0000021",
      category: "MEDIUM",
      certifiedOn: "2022-08-01",
    },
    ["Godavari Cement Agencies", "000003104416"],
  ],
  ["KCD", "DEMOA0002A", [gst("36DEMOA0002A1Z1", "Krishna Cement")]],
  ["NCT", "DEMOA0003A", [gst("36DEMOA0003A1Z1", "Nalgonda Cement")]],
  ["DTT", "DEMOA0004A", [gst("36DEMOA0004A1Z1", "Deccan TMT")]],
  ["RSS", "DEMOB0001A", [gst("37DEMOB0001A1Z1", "Rayalaseema Steel")]],
  ["ABJ", "DEMOB0002A", [gst("37DEMOB0002A1Z1", "Andhra Bearings")]],
];
// The bank and the branch of an IFSC in the master are read from there.
const bank = (holder, accountNumber, ifsc = "DEMO0000012") => ({
  holder,
  ifsc,
  bank: "Demo Bank",
  branch: "Hyderabad",
  type: "CURRENT",
  accountNumber,
});
export function seedPartners(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let at;
  const deps = withCtr(
      withMdm({ db, config, clock: () => Date.parse("2026-12-" + at + "Z") }),
    ),
    s = store(deps, { companyId: "CLS" }),
    flow = workflow(deps),
    person = (login) => s.person("CLS:" + login),
    lakshmi = person("lakshmi.v"),
    suresh = person("suresh.b"),
    makers = { "LVR-A": person("sunil.t"), "NH44-B": person("anand.k") };
  const known = (code, reason) =>
    !!s.one(
      "SELECT 1 FROM mdm_partner_changes WHERE company_id=? AND partner_code=? AND reason=?",
      s.c,
      code,
      reason,
    );
  function make(day, code, reason, body, papers) {
    const [row] = partnerRows(s, code);
    if (!row || known(code, reason)) return null;
    at = day;
    const maker = makers[row.project_id],
      key = "demo-pcr-" + code + "-" + day,
      file = (kind, label) => {
        const { id } = files(deps).generatedPdf(
          maker,
          { projectId: row.project_id, name: kind + ".pdf" },
          certificate(row.name + " - " + label, "as filed"),
          key + "-" + kind,
        );
        return { fileId: id };
      },
      documents = Object.fromEntries(
        papers.map((kind) => [kind, file(kind, partnerPapers[kind])]),
      ),
      { bank: account, statutory: v } = body(statutoryOf(row));
    return createChange(
      deps,
      maker,
      code,
      {
        reason,
        ...(v && {
          statutory: { ...v, documents: { ...v.documents, ...documents } },
        }),
        ...(account && {
          bank: { ...account, proof: file("cheque", "Cancelled cheque") },
        }),
      },
      key,
    );
  }
  function decide(day, who, change) {
    at = day;
    flow.transition(
      who,
      flow.protocol(who, { docType: partnerChange, docId: change.id }).taskId,
      "act",
      { action: "approve", comment: "Checked with the papers" },
      "demo-pcr-" + change.reference + "-" + who.userId,
    );
  }
  for (const [code, pan, gstins, msme, account] of suppliers) {
    const change = make(
      "09T05:00:00",
      code,
      "PAN, GST and MSME papers of the supplier",
      () => ({
        statutory: {
          legalName: partnerRows(s, code)[0].name,
          pan,
          gstins,
          ...(msme && { msme }),
        },
        ...(account && { bank: bank(...account) }),
      }),
      ["panCard", "gst", ...(msme ? ["udyam"] : [])],
    );
    if (!change) continue;
    if (account) checkChange(deps, lakshmi, change.id, { name: account[0] });
    decide("09T07:00:00", lakshmi, change);
    if (account) decide("10T05:00:00", suresh, change);
  }
  // Twenty days after 18 December this certificate ends.
  const lower = make(
    "17T05:00:00",
    "BES",
    "Lower deduction certificate of the year",
    (now) => ({
      statutory: {
        ...now,
        msme: { ...now.msme, certifiedOn: "2024-02-05" },
        ldc: {
          no: "DEMO-LDC-014",
          section: "194C",
          rateBp: 50,
          from: "2026-04-01",
          to: "2027-01-07",
          limitPaise: 200000000,
        },
      },
    }),
    ["lower"],
  );
  if (lower) decide("17T08:00:00", lakshmi, lower);
  // Waits for the Accounts Manager.
  make(
    "18T05:30:00",
    "PILING",
    "The firm moved its account to another branch",
    () => ({ bank: bank("Krishna Piling", "000002600472", "SBIN0DEMO02") }),
    [],
  );
}
