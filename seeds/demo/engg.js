// The drawings of the two projects up to 18 Dec 2026: the register with its
// revisions, releases, transmittals, copies, queries, design submittals and one
// refused use. All of it is invented, and all of it goes through the services.
import { workflow } from "../../src/server/platform/workflow/service.js";
import { ensureSeries } from "../../src/server/modules/core/numbering/index.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { acknowledgeCopy, sendCopies } from "../../src/server/modules/engg/copies.js";
import { checkDrawingRefs } from "../../src/server/modules/engg/drawingRefs.js";
import { addElements } from "../../src/server/modules/engg/elements.js";
import { withEngg } from "../../src/server/modules/engg/index.js";
import {
  releaseRevision,
  submitForIssue,
} from "../../src/server/modules/engg/issue.js";
import { putSettings } from "../../src/server/modules/engg/options.js";
import { recordEarlier } from "../../src/server/modules/engg/provision.js";
import {
  closeQuery,
  raiseQuery,
  recordAnswer,
} from "../../src/server/modules/engg/queries.js";
import {
  addRevision,
  createDrawing,
  setFile,
} from "../../src/server/modules/engg/register.js";
import {
  enggScope,
  nextNumber,
  series,
} from "../../src/server/modules/engg/service.js";
import {
  addDeliverable,
  createSubmittal,
  recordStage,
} from "../../src/server/modules/engg/submittals.js";
import {
  createTransmittal,
  recordResponse,
  sendTransmittal,
  setClientResponse,
} from "../../src/server/modules/engg/transmittals.js";
import { fullDate } from "../../src/shared/longDate.js";
import {
  statusCodes,
  submittalFlag,
  submittalCreate,
  transmittalCreate,
  transmittalFlag,
} from "../../src/shared/engg.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  slab = lake + ".04.002",
  concrete = lake + ".03.004",
  piles = bridge + ".03.002",
  piers = bridge + ".04.001",
  girders = bridge + ".05.003";
// number, title, discipline, designer, links
const register = [
  [
    "LVR-STR-TB-112",
    "Tower B typical floor slab reinforcement, levels 11 to 14",
    "STR",
    "SSC",
    [
      ["WBS", slab],
      ["WBS", concrete],
      ["ACTIVITY", concrete + "-TB-S11"],
      ["ACTIVITY", concrete + "-TB-S12"],
      ["ACTIVITY", slab + "-TB-S12"],
      ["ACTIVITY", slab + "-TB-S13"],
      ["ACTIVITY", slab + "-TB-S14"],
    ],
  ],
  [
    "LVR-STR-TB-208",
    "Tower B columns C1 to C24, levels 12 to 15",
    "STR",
    "SSC",
    [
      ["WBS", slab],
      ["WBS", concrete],
      ["LOCATION", "Columns, level 12"],
    ],
  ],
  [
    "LVR-STR-TB-305",
    "Tower B lift core walls",
    "STR",
    "SSC",
    [
      ["LOCATION", "Lift shaft core walls"],
      ["CONSTRAINT", "Lift shaft core wall drawing Rev C", "C"],
    ],
  ],
  [
    "LVR-ARC-TB-401",
    "Tower B lobby flooring layout",
    "ARC",
    null,
    [
      ["LOCATION", "Lobby finishes"],
      ["CONSTRAINT", "Lobby finish approval"],
    ],
  ],
  [
    "LVR-STR-CH-101",
    "Clubhouse footings F1 to F8",
    "STR",
    "SSC",
    [["LOCATION", "Clubhouse foundations"]],
  ],
  [
    "LVR-MEP-TB-610",
    "Tower B electrical conduit layout, typical floor",
    "MEP",
    "SSC",
    [["WBS", lake + ".06.003"]],
  ],
  [
    "NH44-STR-PL-03",
    "Bored piles P5 to P10, 1200 mm",
    "STR",
    "DBD",
    [["WBS", piles]],
  ],
  [
    "NH44-STR-PC-07",
    "Pile cap P7 reinforcement",
    "STR",
    "DBD",
    [
      ["WBS", piles],
      ["ACTIVITY", piles + "-P7"],
    ],
  ],
  [
    "NH44-STR-PC-08",
    "Pile cap P8 reinforcement",
    "STR",
    "DBD",
    [["ACTIVITY", piles + "-P8"]],
  ],
  [
    "NH44-STR-PS-04",
    "Pier shafts P5 to P10",
    "STR",
    "DBD",
    [["WBS", piers]],
  ],
  // Its work, 06.02, is not in the work breakdown of the demo project.
  [
    "NH44-STR-AB-01",
    "Abutment A1 and approach slab",
    "STR",
    "DBD",
    [["LOCATION", "Abutment A1"]],
  ],
  [
    "NH44-STR-GR-11",
    "PSC girder 40 m: general arrangement and launching scheme",
    "STR",
    "DBD",
    [
      ["WBS", girders],
      ["ACTIVITY", bridge + ".MS-11", null, true],
    ],
  ],
];
// One page with the title block, so that every link opens a file.
function sheet({ project, number, title, revision, status, day }) {
  const plain = (v) => String(v).replace(/[()\\]/g, "\\$&"),
    line = (x, y, size, text) =>
      `BT /F1 ${size} Tf ${x} ${y} Td (${plain(text)}) Tj ET\n`;
  const content =
    "1 w 30 30 782 535 re S 30 120 m 812 120 l S 520 30 m 520 120 l S\n" +
    line(44, 98, 13, title) +
    line(44, 76, 10, "CLS Infra - " + project) +
    line(44, 58, 9, "Demonstration drawing. Not for work.") +
    line(534, 98, 13, number) +
    line(534, 76, 10, "Rev " + revision + " - " + status) +
    line(534, 58, 9, day);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + content.length + " >>\nstream\n" + content + "endstream",
  ];
  let pdf = "%PDF-1.4\n",
    xref = "xref\n0 6\n0000000000 65535 f \n";
  for (const [i, body] of objects.entries()) {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + body + "\nendobj\n";
  }
  return Buffer.from(
    pdf + xref + "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + pdf.length + "\n%%EOF\n",
  );
}
export function seedEnggRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let now = 0;
  const deps = withEngg({ db, config, clock: () => now }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    changes = () => s.one("SELECT total_changes() n").n;
  if (s.one("SELECT 1 FROM engg_drawings WHERE company_id=?", s.c)) return 0;
  const before = changes();
  // "2026-12-08 10:15" is the time at the site.
  const at = (time) => (now = Date.parse(time.replace(" ", "T") + ":00+05:30")),
    who = (login) => s.person("CLS:" + login),
    control = () => who("swathi.k"),
    design = () => who("arvind.s"),
    pm = (project) => who(project === lake ? "ramesh.p" : "venkat.s"),
    partner = (code) =>
      s.one(
        "SELECT id FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=?",
        s.c,
        code,
      ).id,
    approve = (user, docType, docId, comment = "") => {
      const flow = workflow(deps),
        { taskId } = flow.protocol(user, { docType, docId });
      flow.transition(
        user,
        taskId,
        "act",
        { action: "approve", comment },
        `demo-${docType}-${docId}-${user.user}`,
      );
    };
  return atomic(db, () => {
    for (const [key, next_no] of [
      ["ENGG_TRN", 29],
      ["ENGG_TQ", 14],
      ["ENGG_DSP", 11],
    ])
      ensureSeries(db, { companyId: s.c, series: key, next_no, ...series[key] });
    // A number that belongs to a paper outside the demo.
    const skip = (key, project, right, flag, name) =>
      nextNumber(enggScope(deps, control(), project, right, flag), key, name);

    // ---------- the register ----------
    const drawing = {},
      revision = {};
    at("2026-09-01 10:00");
    for (const [number, title, discipline, designer, links] of register) {
      const projectId = number.startsWith("LVR") ? lake : bridge;
      drawing[number] = {
        projectId,
        title,
        id: createDrawing(deps, control(), {
          projectId,
          number,
          title,
          discipline,
          originatorId: designer && partner(designer),
          size: number === "LVR-STR-TB-112" ? "A1" : undefined,
          links: links.flatMap(([kind, code, neededRevision, needed]) => {
            if (kind === "LOCATION") return [{ kind, code }];
            const found =
              kind === "CONSTRAINT"
                ? s.one(
                    "SELECT id FROM plan_constraints WHERE company_id=? AND project_id=? AND title=? AND deleted_at IS NULL",
                    s.c,
                    projectId,
                    code,
                  )?.id
                : s.one(
                    `SELECT code FROM ${kind === "WBS" ? "proj_wbs" : "plan_activities"} WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL`,
                    s.c,
                    projectId,
                    code,
                  )?.code;
            return found ? [{ kind, code: found, neededRevision, needed }] : [];
          }),
        }),
      };
    }
    function file(number, rev, status, day) {
      const d = drawing[number],
        id = revision[number + " " + rev],
        name = number + "-Rev-" + rev,
        key = "demo-" + name;
      const f = files(deps).generatedPdf(
        control(),
        { projectId: d.projectId, name: name + ".pdf", purpose: "OTHER" },
        sheet({
          project: d.projectId,
          number,
          title: d.title,
          revision: rev,
          status: statusCodes[status],
          day: day ? fullDate(day) : "",
        }),
        key,
      );
      setFile(deps, control(), id, f.id, key + "-attach");
    }
    const earlier = (number, rev) => {
      revision[number + " " + rev] = recordEarlier(deps, control(), {
        drawingId: drawing[number].id,
        revision: rev,
      });
      file(number, rev, "IFC", null);
    };
    const came = (number, rev, statusCode, receivedOn, note) => {
      revision[number + " " + rev] = addRevision(deps, control(), {
        drawingId: drawing[number].id,
        revision: rev,
        statusCode,
        receivedOn,
        note,
      });
      file(number, rev, statusCode, receivedOn);
    };
    const submit = (number, rev) =>
      submitForIssue(
        deps,
        { actor: control(), params: { id: revision[number + " " + rev] } },
        `demo-issue-${number}-${rev}`,
      );
    // Checked, approved and released on the day it became a drawing for work.
    function issued(number, rev, day, note, codes, sent) {
      const id = revision[number + " " + rev],
        manager = pm(drawing[number].projectId);
      if (!sent) {
        at(day + " 10:00");
        submit(number, rev);
      }
      at(day + " 11:30");
      approve(design(), "ENGG_DRAWING_IFC", id);
      at(day + " 14:00");
      approve(manager, "ENGG_DRAWING_IFC", id);
      at(day + " 14:15");
      releaseRevision(deps, {
        actor: manager,
        params: { id },
        body: { scope: codes ? "WBS" : "PROJECT", wbsCodes: codes, note },
      });
    }
    // What a revision shows, from its title: footings F1 to F8, piers P5 to P10.
    const shows = (name, body) =>
      addElements(deps, { actor: control(), params: { id: revision[name] }, body });
    const option = (key, value, reason) =>
      putSettings(deps, {
        actor: pm(bridge),
        body: { key, projectId: bridge, value, reason },
      });
    const whole = "For the whole project";

    // ---------- up to November ----------
    at("2026-09-01 11:00");
    earlier("LVR-MEP-TB-610", "A");
    earlier("NH44-STR-PL-03", "0");
    at("2026-09-02 09:30");
    came("LVR-STR-TB-208", "A", "IFR");
    issued("LVR-STR-TB-208", "A", "2026-09-02", whole);
    at("2026-10-02 09:30");
    came("NH44-STR-PS-04", "1", "IFR");
    shows("NH44-STR-PS-04 1", {
      elements: [5, 6, 7, 8, 9, 10].map((n) => ({
        code: "PS-P" + n,
        name: "Pier shaft P" + n,
        wbsCode: piers,
      })),
    });
    issued("NH44-STR-PS-04", "1", "2026-10-02", whole);
    at("2026-10-14 09:30");
    came("LVR-STR-TB-112", "B", "IFR");
    issued("LVR-STR-TB-112", "B", "2026-10-14", whole);
    at("2026-10-28 09:30");
    came("LVR-STR-TB-305", "B", "IFR");
    issued("LVR-STR-TB-305", "B", "2026-10-28", whole);
    at("2026-11-18 09:30");
    came(
      "NH44-STR-PL-03",
      "1",
      "IFR",
      undefined,
      "Rock at 14 m at P3 to P5; same strata expected at P7 to P10",
    );
    issued("NH44-STR-PL-03", "1", "2026-11-18", whole);
    // The Authority's Engineer approves the drawings of the EPC contract.
    at("2026-11-19 10:00");
    option(
      "engg.opt.client_approval_before_ifc",
      true,
      "The Authority's Engineer approves the drawings of this EPC contract",
    );
    at("2026-11-20 09:30");
    came("LVR-MEP-TB-610", "B", "IFR");
    issued("LVR-MEP-TB-610", "B", "2026-11-20", whole);
    at("2026-11-25 09:30");
    came("LVR-STR-TB-208", "B", "IFR");
    issued("LVR-STR-TB-208", "B", "2026-11-25", whole);
    at("2026-11-28 16:00");
    came("NH44-STR-PC-07", "1", "IFA");
    came("NH44-STR-PC-08", "1", "IFA", "2026-11-20");
    const answered = (name, code, on, note) =>
      setClientResponse(
        enggScope(deps, control(), bridge, transmittalCreate, transmittalFlag),
        s.find("engg_drawing_revisions", revision[name]),
        { code, on, note },
      );
    answered("NH44-STR-PC-07 1", "A", "2026-11-28");
    answered("NH44-STR-PC-08 1", "A", "2026-11-28");
    issued("NH44-STR-PC-07", "1", "2026-11-30", whole);
    issued("NH44-STR-PC-08", "1", "2026-11-30", "For pile cap P8", [piles]);

    // ---------- December ----------
    at("2026-12-01 09:30");
    came("LVR-STR-CH-101", "0", "IFR");
    shows("LVR-STR-CH-101 0", {
      elements: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
        code: "CH-F" + n,
        name: "Footing F" + n,
        location: "Clubhouse foundations",
      })),
    });
    issued("LVR-STR-CH-101", "0", "2026-12-01", whole);
    at("2026-12-01 15:00");
    option(
      "engg.opt.design_submittals",
      true,
      "The design of this EPC contract is in our scope",
    );
    const dsp = (name, from, comments) => {
        const id = createSubmittal(
          deps,
          {
            actor: control(),
            body: {
              projectId: bridge,
              revisionId: revision[name],
              designerId: partner("DBD"),
              proofId: partner("GPC"),
              discipline: "STR",
              on: from,
              ...comments,
            },
          },
          "demo-dsp-" + name,
        );
        return id;
      },
      stage = (id, actor, body) =>
        recordStage(deps, { actor, params: { id }, body }),
      client = "Authority's Engineer",
      other = (n) =>
        skip("ENGG_DSP", bridge, submittalCreate, submittalFlag, "demo-dsp-other-" + n);
    // Followed from the first day of the option, with the days of the letters.
    const cap = dsp("NH44-STR-PC-08 1", "2026-11-20");
    stage(cap, design(), { stage: "OUR_CHECK", on: "2026-11-21", responseCode: "A" });
    stage(cap, control(), { stage: "PROOF_CHECK", on: "2026-11-21" });
    stage(cap, control(), { stage: "VETTED", on: "2026-11-25", responseCode: "A" });
    stage(cap, control(), { stage: "WITH_CLIENT", on: "2026-11-26", party: client });
    stage(cap, control(), { stage: "CLIENT_APPROVED", on: "2026-11-28", responseCode: "A" });
    other(12);
    other(13);
    came("NH44-STR-PS-04", "2", "IFA", "2026-12-01");
    const shafts = dsp("NH44-STR-PS-04 2", "2026-12-01");
    other(15);
    came("NH44-STR-GR-11", "0", "IFA", "2026-11-25");
    const girder = dsp("NH44-STR-GR-11 0", "2026-11-25");
    stage(girder, design(), { stage: "OUR_CHECK", on: "2026-11-27", responseCode: "A" });
    stage(girder, control(), { stage: "PROOF_CHECK", on: "2026-11-27" });
    at("2026-12-02 09:30");
    came("LVR-STR-TB-112", "C", "IFR");
    issued("LVR-STR-TB-112", "C", "2026-12-02", whole);
    at("2026-12-02 16:00");
    stage(shafts, design(), { stage: "OUR_CHECK", on: "2026-12-02", responseCode: "A" });
    stage(shafts, control(), { stage: "PROOF_CHECK", on: "2026-12-02" });
    at("2026-12-03 16:00");
    stage(girder, control(), {
      stage: "VETTED",
      on: "2026-12-03",
      responseCode: "B",
      comments: [1, 2].map((n) => ({
        text: "Proof check comment " + n + " on the launching scheme",
        answer: "Corrected on the drawing",
        closed: true,
      })),
    });
    at("2026-12-05 16:00");
    stage(shafts, control(), { stage: "VETTED", on: "2026-12-05", responseCode: "A" });

    // ---------- transmittals, in the order of their numbers ----------
    const trn = (body, key) => createTransmittal(deps, control(), body, key),
      send = (id, key, body) =>
        sendTransmittal(deps, { actor: control(), params: { id }, body }, key);
    at("2026-12-08 10:00");
    came("LVR-ARC-TB-401", "A", "IFA", "2026-12-08");
    const lobby = trn(
      {
        projectId: lake,
        direction: "OUT",
        purpose: "APPROVAL",
        partyKind: "CLIENT",
        partyName: "Lakeview Housing LLP",
        subject: "Lobby flooring layout Rev A for approval",
        revisionIds: [revision["LVR-ARC-TB-401 A"]],
      },
      "demo-trn-29",
    );
    send(lobby, "demo-trn-29-send");
    at("2026-12-08 12:00");
    approve(design(), "ENGG_TRANSMITTAL", lobby);
    skip("ENGG_TRN", lake, transmittalCreate, transmittalFlag, "demo-trn-other-30");
    at("2026-12-03 10:00");
    const site = trn(
      {
        projectId: lake,
        direction: "OUT",
        purpose: "CONSTRUCTION",
        partyKind: "SITE",
        partyName: "Lakeview site and Bhavani Constructions",
        subject: "Slab reinforcement Rev C for construction",
        revisionIds: [revision["LVR-STR-TB-112 C"]],
      },
      "demo-trn-31",
    );
    send(site, "demo-trn-31-send", {
      copies: [
        { personId: "CLS:kiran.j", place: "Tower B" },
        { partnerId: partner("BHC") },
      ],
    });
    const acknowledge = (login, name, time, device) => {
      at(time);
      acknowledgeCopy(deps, {
        actor: who(login),
        params: {
          id: s.one(
            "SELECT id FROM engg_copies WHERE company_id=? AND holder_name=? AND state='SENT'",
            s.c,
            name,
          ).id,
        },
        body: { device },
      });
    };
    acknowledge("kiran.j", "Kiran J", "2026-12-03 12:10", "PHONE");
    acknowledge("swathi.k", "Bhavani Constructions", "2026-12-03 16:30", "WEB");

    // The answer on the pier shafts came on 9 Dec, the stamped drawing a day later.
    const lap = "Add 2 bars at the starter lap";
    at("2026-12-06 11:00");
    stage(shafts, control(), { stage: "WITH_CLIENT", on: "2026-12-06", party: client });
    at("2026-12-09 11:00");
    stage(shafts, control(), {
      stage: "CLIENT_APPROVED",
      on: "2026-12-09",
      responseCode: "B",
      comments: [{ text: lap, answer: "Added on Rev 2", closed: true }],
      note: lap,
    });
    at("2026-12-09 15:00");
    shows("NH44-STR-PS-04 2", { from: revision["NH44-STR-PS-04 1"] });
    submit("NH44-STR-PS-04", "2");
    issued("NH44-STR-PS-04", "2", "2026-12-10", whole, null, true);
    at("2026-12-10 14:30");
    sendCopies(
      enggScope(deps, control(), bridge, transmittalCreate, transmittalFlag),
      s.find("engg_drawing_revisions", revision["NH44-STR-PS-04 2"]),
      [
        { personId: "CLS:gopal.k" },
        { personId: "CLS:srikanth.m" },
        { personId: "CLS:mahender.g", place: "Site office" },
      ],
    );
    at("2026-12-10 15:00");
    const stamped = trn(
      {
        projectId: bridge,
        direction: "IN",
        purpose: "APPROVAL",
        partyKind: "CONSULTANT",
        partnerId: partner("DBD"),
        subject: "Pier shafts Rev 2 with the answer of the Authority's Engineer",
        revisionIds: [revision["NH44-STR-PS-04 2"]],
        on: "2026-12-10",
      },
      "demo-trn-32",
    );
    recordResponse(deps, {
      actor: control(),
      params: { id: stamped },
      body: {
        revisionId: revision["NH44-STR-PS-04 2"],
        code: "B",
        on: "2026-12-09",
        by: client,
        note: lap,
      },
    });
    acknowledge("gopal.k", "Gopal K", "2026-12-10 17:40", "PHONE");
    acknowledge("srikanth.m", "Srikanth M", "2026-12-11 09:20", "WEB");
    at("2026-12-05 10:00");
    const scheme = trn(
      {
        projectId: bridge,
        direction: "OUT",
        purpose: "APPROVAL",
        partyKind: "CLIENT",
        partyName: client,
        contact: "Er. K Murthy",
        subject: "Girder launching scheme Rev 0 for approval",
        revisionIds: [revision["NH44-STR-GR-11 0"]],
        dueOn: "2026-12-19",
      },
      "demo-trn-33",
    );
    send(scheme, "demo-trn-33-send");
    at("2026-12-05 11:00");
    approve(design(), "ENGG_TRANSMITTAL", scheme);
    at("2026-12-05 11:15");
    stage(girder, control(), {
      stage: "WITH_CLIENT",
      on: "2026-12-05",
      transmittalId: scheme,
      dueOn: "2026-12-19",
    });

    // ---------- the abutment: cycle 1 came back, cycle 2 is with the proof consultant ----------
    at("2026-12-10 16:00");
    came("NH44-STR-AB-01", "0", "IFA", "2026-12-10");
    const abutment = dsp("NH44-STR-AB-01 0", "2026-12-10", {
      planned: { WITH_CLIENT: "2026-12-20" },
    });
    at("2026-12-11 12:00");
    stage(abutment, design(), { stage: "OUR_CHECK", on: "2026-12-11", responseCode: "A" });
    stage(abutment, control(), { stage: "PROOF_CHECK", on: "2026-12-11" });
    at("2026-12-15 16:00");
    stage(abutment, control(), {
      stage: "VETTED",
      on: "2026-12-15",
      responseCode: "C",
      comments: [1, 2, 3, 4].map((n) => ({
        text: "Proof check comment " + n + " on the abutment",
      })),
    });
    at("2026-12-17 10:00");
    stage(abutment, control(), {
      stage: "FROM_DESIGNER",
      on: "2026-12-17",
      answers: [1, 2, 3, 4].map(() => "Corrected and sent again"),
    });
    at("2026-12-17 12:00");
    stage(abutment, design(), { stage: "OUR_CHECK", on: "2026-12-17", responseCode: "A" });
    stage(abutment, control(), { stage: "PROOF_CHECK", on: "2026-12-17" });

    // ---------- the old slab drawing, named at the site ----------
    at("2026-12-15 09:45");
    try {
      checkDrawingRefs({
        deps,
        actor: who("raju.b"),
        projectId: lake,
        refs: [{ revisionId: revision["LVR-STR-TB-112 B"] }],
        source: { module: "engg", docType: "ENGG_DRAWING_CHECK" },
      });
    } catch (e) {
      if (!e.afterRollback) throw e;
      e.afterRollback();
    }

    // ---------- Rev C of the core walls waits with the Design Coordinator ----------
    at("2026-12-15 16:30");
    came("LVR-STR-TB-305", "C", "IFR", "2026-12-15");
    at("2026-12-16 10:20");
    submit("LVR-STR-TB-305", "C");

    // ---------- technical queries ----------
    at("2026-12-16 09:10");
    const bars = raiseQuery(
      deps,
      {
        actor: who("kiran.j"),
        body: {
          projectId: lake,
          question:
            "Lap length of 12 mm bars in slabs: drawing note 7 says 50d, the bar schedule says 450 mm",
          wbsCode: slab,
          priority: "MEDIUM",
          designerId: partner("SSC"),
          drawingRefs: [{ revisionId: revision["LVR-STR-TB-112 C"] }],
        },
      },
      "demo-tq-14",
    );
    at("2026-12-16 11:00");
    approve(design(), "ENGG_RFI_ISSUE", bars);
    at("2026-12-17 15:30");
    recordAnswer(deps, {
      actor: control(),
      params: { id: bars },
      body: {
        answer: "Use 600 mm (50d); the schedule is corrected in Rev C",
        on: "2026-12-17",
        by: "Sai Structural Consultants",
      },
    });
    at("2026-12-17 09:40");
    const starters = raiseQuery(
      deps,
      {
        actor: who("gopal.k"),
        body: {
          projectId: bridge,
          question:
            "Pier P9 starter bars: positions differ between NH44-STR-PC-08 Rev 1 and NH44-STR-PS-04 Rev 2",
          wbsCode: piers,
          location: "Pier P9",
          priority: "HIGH",
          holdsActivity: true,
          designerId: partner("DBD"),
          drawingRefs: [
            { revisionId: revision["NH44-STR-PC-08 1"] },
            { revisionId: revision["NH44-STR-PS-04 2"] },
          ],
        },
      },
      "demo-tq-15",
    );
    at("2026-12-17 11:10");
    approve(design(), "ENGG_RFI_ISSUE", starters);
    // The starter bar detail of pier P9 waits for that answer.
    at("2026-12-17 12:30");
    const detail = addDeliverable(deps, control(), {
      projectId: bridge,
      code: "NH44-STR-PS-09",
      title: "Pier P9 starter bar detail",
      discipline: "STR",
      designerId: partner("DBD"),
      holdReason: "Waits for the answer to TQ-0015",
    });
    createSubmittal(
      deps,
      {
        actor: control(),
        body: {
          projectId: bridge,
          deliverableId: detail,
          designerId: partner("DBD"),
          proofId: partner("GPC"),
          waitsForId: starters,
          planned: { FROM_DESIGNER: "2026-12-22" },
        },
      },
      "demo-dsp-PS-09",
    );
    at("2026-12-18 09:30");
    closeQuery(
      deps,
      {
        actor: design(),
        params: { id: bars },
        body: { changeRevisionId: revision["LVR-STR-TB-112 C"] },
      },
      "demo-tq-14-close",
    );
    at("2026-12-18 10:15");
    approve(who("ramya.d"), "ENGG_RFI_CLOSE", bars);
    return changes() - before;
  });
}
