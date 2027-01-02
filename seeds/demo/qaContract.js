// The contract side of Quality up to 18 Dec 2026 (ERP-109): the rules of the two
// contracts, the samples at the outside laboratory, who of the client was there, and the
// method statements. All of it is invented, and all of it goes through the services.
// The samples of lots are the scenario at the end, because their receipts would change
// the pages of Stores and of the budget.
import { putRules, decideRules } from "../../src/server/modules/qa/contractRules.js";
import { packSample, setStage } from "../../src/server/modules/qa/externalSamples.js";
import { decideClientMethod, decideMethod, saveMethod, sendMethod } from "../../src/server/modules/qa/methodStatements.js";
import { castCubes, enterCubeResult } from "../../src/server/modules/qa/tests.js";
import { decideTest } from "../../src/server/modules/qa/testSteps.js";
import { confirmWitness, putNotice, signClientTest } from "../../src/server/modules/qa/witness.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { emptyRules } from "../../src/shared/qaContract.js";
import { cubeLabels, qaDesk } from "./qa.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  india = (time) =>
    new Date(Date.parse(time.replace(" ", "T") + ":00+05:30")).toISOString();
// Packs a sample and sends it, as the laboratory technician does it.
export function packAndSend(d, login, { no, packed, sent, expectedOn, carrier, atLab, ...body }) {
  const { at, call } = d,
    key = "demo-" + no;
  at(packed);
  d.number("TPS", Number(no.slice(4)));
  const row = call(
    packSample,
    login,
    { laboratoryId: "SSTL", photoIds: [d.photo(login, body.projectId, "sealed-" + no, packed)], ...body },
    undefined,
    key,
  );
  at(sent);
  let now = call(setStage, login, { to: "SENT", version: row.version, carrier, expectedOn }, { id: row.id }, key + "-sent");
  if (atLab) {
    at(atLab);
    now = call(setStage, login, { to: "AT_LAB", version: now.version }, { id: row.id }, key + "-lab");
  }
  return now;
}
const part = (description, steps, more) => ({
  description,
  steps,
  tools: "Transit mixers, concrete pump, needle vibrators with one spare, bar bending machine",
  materials: "Concrete of the own batching plant, steel Fe550D with its mill certificate",
  roles: "Site Engineer: work and levels. Quality Engineer: checks. Safety Engineer: permits",
  tests: "Slump of every load, cube sets by the volume of the pour, as the test plan says",
  safety: "Work at height permit, edge protection, one way for vehicles",
  measurement: "As the drawing released for construction, in m³",
  ...more,
});
export function seedQaContractRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = qaDesk(db, config),
    { s, at, call } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  // It continues the story of the tests.
  if (
    s.one("SELECT 1 FROM qa_contract_rules WHERE company_id=?", s.c) ||
    !s.one("SELECT 1 FROM qa_lab_equipment WHERE company_id=?", s.c)
  )
    return 0;
  const before = changes();
  return atomic(db, () => {
    const cube = (sampleId, age) =>
        s.one("SELECT * FROM qa_cube_tests WHERE company_id=? AND sample_id=? AND age_days=?", s.c, sampleId, age),
      setsAt = (location) =>
        s.all("SELECT * FROM qa_cube_samples WHERE company_id=? AND location=? ORDER BY cast_at", s.c, location),
      laboratory = s.one("SELECT id FROM mdm_catalog WHERE company_id=? AND page='partners' AND code='SSTL'", s.c).id,
      lab = {
        partnerId: laboratory,
        accreditation: "NABL",
        certificateNo: "TC-7714",
        validTo: "2027-09-30",
        days: 3,
        note: null,
      },
      cubes = (note) => ({ material: "CUBES", test: "28", shareBp: 1000, note });
    // ---------- the rules ----------
    for (const [projectId, lead, rules] of [
      [
        bridge,
        "venkat.s",
        {
          witness: [
            {
              what: "SAMPLE",
              by: ["AUTHORITY"],
              shareBp: 5000,
              note: "Schedule Q, clause 4.2: half of the samples in the presence of the Authority's Engineer",
            },
            {
              what: "FIELD_TEST",
              by: ["AUTHORITY"],
              shareBp: 1000,
              note: "Schedule Q, clause 4.2: one of ten tests of the site laboratory",
            },
          ],
          notice: { hours: 24, time: "10:00", note: "Schedule Q, clause 4.3: one day of notice" },
          labs: [lab],
          labsNote: "Schedule Q, clause 5.1: an NABL laboratory",
          outside: [cubes("Schedule Q, clause 5.2: one of ten cube samples")],
          methods: { needed: true, client: true, note: "Schedule Q, clause 2.1: before the activity starts" },
          registers: { every: 0, quarterly: true, note: "Clause 19.4: scanned copies every quarter" },
          covering: { needed: true, note: "Schedule Q, clause 6.3: drains and ducts" },
          people: [{ userId: "CLS:sanjay.m", level: "AUTHORITY" }],
        },
      ],
      [
        lake,
        "ramesh.p",
        { labs: [lab], outside: [cubes("Quality annexure, line 7: one of ten cube samples")] },
      ],
    ]) {
      at("2026-11-14 11:00");
      const { change } = call(
        putRules,
        "murali.d",
        { projectId, rules: { ...emptyRules, ...rules }, reason: "Entered from the signed contract" },
        undefined,
        "demo-rules-" + projectId,
      );
      at("2026-11-14 16:30");
      call(decideRules, lead, { action: "approve", version: change.version }, { id: change.id }, "demo-rules-yes-" + projectId);
    }
    // ---------- the method statements of the bridge ----------
    const method = (title, itpReference, body, days) => {
      at(days[0] + " 10:00");
      const row = call(saveMethod, "rajesh.v", { projectId: bridge, title, itpReference, body }, undefined, "demo-ms-" + itpReference);
      return { row, days };
    };
    const through = ({ row, days }, client = true) => {
      at(days[0] + " 12:00");
      let now = call(sendMethod, "rajesh.v", {}, { id: row.id }, "demo-ms-send-" + row.id);
      at(days[1] + " 11:00");
      now = call(decideMethod, "murali.d", { action: "approve", version: now.version }, { id: row.id }, "demo-ms-yes-" + row.id);
      if (!client) return now;
      at(days[2] + " 15:00");
      return call(decideClientMethod, "sanjay.m", { ok: true, version: now.version }, { id: row.id });
    };
    d.number("MS", 1);
    through(
      method(
        "RCC pile caps and piers",
        "ITP-RCC-01",
        part("Pile caps and piers of the bridge in M35", "Shuttering, reinforcement, check, pour in layers of 300 mm, curing", {
          lists: { pre: ["CL-SHUT"], during: ["CL-REBAR"], post: ["CL-FINISH"] },
        }),
        ["2026-11-14", "2026-11-14", "2026-11-15"],
      ),
    );
    const piles = {
      lists: { pre: ["CL-BORE"], during: ["CL-REBAR"], post: [] },
      tools: "Hydraulic rig, tremie pipes, bentonite plant, crane 40 t",
    };
    const first = through(
      method("Bored piles", "ITP-PILE-01", part("Bored cast in place piles, 1200 mm", "Boring, cleaning, cage, tremie concrete without a stop", piles), [
        "2026-11-14",
        "2026-11-14",
        "2026-11-15",
      ]),
    );
    // Its next revision is with the client.
    at("2026-12-17 16:00");
    const next = call(
      saveMethod,
      "rajesh.v",
      {
        projectId: bridge,
        revisionOfId: first.id,
        title: "Bored piles",
        itpReference: "ITP-PILE-01",
        body: part("Bored cast in place piles, 1200 mm", "Boring, cleaning twice, sediment measured, cage, tremie concrete without a stop", piles),
      },
      undefined,
      "demo-ms-piles-1",
    );
    through({ row: next, days: ["2026-12-17", "2026-12-18"] }, false);
    // ---------- TPS-0009: pile cap P5 ----------
    d.number("CUB", 51);
    at("2026-11-10 18:00");
    const plant = s.one("SELECT id FROM rmc_plants WHERE company_id=? AND project_id=?", s.c, bridge)?.id,
      cap = [0, 1].map((i) =>
        call(
          castCubes,
          "yusuf.m",
          {
            projectId: bridge,
            grade: "M35",
            location: "Pier P5, pile cap",
            wbsCode: bridge + ".04.001",
            plantId: plant,
            castAt: india(`2026-11-10 ${11 + i}:00`),
          },
          undefined,
          "demo-cap5-" + i,
        ),
      ),
      decide = (login, id, time) => {
        at(time);
        call(decideTest, login, { action: "approve", version: s.find("qa_cube_tests", id).version }, { kind: "cube", id }, `demo-cap5-${id}-${login}`);
      };
    for (const set of cap) {
      const t = cube(set.id, 7);
      at("2026-11-17 11:00");
      call(
        enterCubeResult,
        "yusuf.m",
        {
          version: t.version,
          strengthsMilli: [28600, 29100, 28900],
          testedOn: "2026-11-17",
          equipmentId: s.one("SELECT id FROM qa_lab_equipment WHERE company_id=? AND reference='CTM-2'", s.c).id,
          labels: cubeLabels(s, t.id),
        },
        { id: t.id },
        "demo-cap5-7-" + t.id,
      );
      decide("rajesh.v", t.id, "2026-11-17 17:00");
      decide("murali.d", t.id, "2026-11-18 10:00");
    }
    let nine = packAndSend(d, "yusuf.m", {
      no: "TPS-0009",
      projectId: bridge,
      tests: cap.map((set) => ({ kind: "cube", id: cube(set.id, 28).id })),
      title: "Cubes of pile cap P5",
      testAsked: "Compressive strength at 28 days, IS 516",
      pieces: 2,
      pieceUnit: "cube samples",
      element: "Pier P5, pile cap",
      sealNo: "S-4438",
      packed: "2026-11-30 10:00",
      sent: "2026-11-30 11:30",
      expectedOn: "2026-12-09",
      carrier: "Site vehicle, Anjaneyulu",
      atLab: "2026-11-30 15:00",
    });
    at("2026-12-09 16:00");
    nine = call(
      setStage,
      "yusuf.m",
      {
        to: "REPORT",
        version: nine.version,
        reportNo: "SSTL/26/1188",
        reportOn: "2026-12-09",
        fileId: d.photo("yusuf.m", bridge, "report-TPS-0009", "2026-12-09 15:50"),
        results: nine.tests.map((t, i) => ({
          id: t.recordId,
          testedOn: "2026-12-08",
          strengthsMilli: [43800 + i * 200, 44100, 44600],
        })),
      },
      { id: nine.id },
      "demo-nine-report",
    );
    for (const [login, to, time] of [
      ["rajesh.v", "CHECKED", "2026-12-09 17:30"],
      ["murali.d", "APPROVED", "2026-12-10 10:00"],
    ]) {
      at(time);
      nine = call(setStage, login, { to, version: nine.version }, { id: nine.id }, "demo-nine-" + to);
    }
    // ---------- TPS-0010: the 7-day cubes of abutment A1 ----------
    packAndSend(d, "yusuf.m", {
      no: "TPS-0010",
      projectId: bridge,
      tests: setsAt("Abutment A1, wall").map((x) => ({ kind: "cube", id: cube(x.id, 7).id })),
      title: "Cubes of abutment A1",
      testAsked: "Compressive strength at 7 days, IS 516",
      pieces: 2,
      pieceUnit: "cube samples",
      element: "Abutment A1, wall",
      sealNo: "S-4455",
      packed: "2026-12-10 10:30",
      sent: "2026-12-10 11:00",
      carrier: "Site vehicle, Anjaneyulu",
      atLab: "2026-12-10 16:00",
    });
    // ---------- TPS-0012: the cores of pier P6 ----------
    const weak = s.one("SELECT id FROM qa_ncrs WHERE company_id=? AND reference='NCR-0020'", s.c).id;
    at("2026-12-17 17:00");
    const page = d.photo("yusuf.m", bridge, "register-cores-p6", "2026-12-17 16:30");
    const twelve = packAndSend(d, "yusuf.m", {
      no: "TPS-0012",
      projectId: bridge,
      ncrId: weak,
      orderId: s.one("SELECT id FROM qa_test_requests WHERE company_id=? AND reference='TRQ-0031'", s.c).id,
      title: "Cores of pier P6",
      testAsked: "Core strength, IS 516 part 4",
      pieces: 3,
      pieceUnit: "cores",
      element: "Pier P6, shaft",
      sealNo: "S-4471",
      sampledOn: "2026-12-17",
      witnesses: [{ level: "AUTHORITY", person: "Sanjay M", at: india("2026-12-17 15:30"), evidenceFileId: page }],
      packed: "2026-12-17 17:30",
      sent: "2026-12-18 09:00",
      expectedOn: "2026-12-22",
      carrier: "Site vehicle, Anjaneyulu",
    });
    at("2026-12-18 09:20");
    call(confirmWitness, "murali.d", { ok: true }, {
      id: s.one("SELECT id FROM qa_witnesses WHERE company_id=? AND subject_id=?", s.c, twelve.id).id,
    });
    // ---------- one 28-day set of slab 13 at Lakeview ----------
    const [slab] = setsAt("Tower B, slab 13");
    packAndSend(d, "prakash.t", {
      no: "TPS-0013",
      projectId: lake,
      tests: [{ kind: "cube", id: cube(slab.id, 28).id }],
      title: "Cubes of slab 13",
      testAsked: "Compressive strength at 28 days, IS 516",
      pieces: 1,
      pieceUnit: "cube samples",
      element: "Tower B, slab 13",
      sealNo: "S-2207",
      packed: "2026-12-17 10:00",
      sent: "2026-12-17 11:00",
      carrier: "Picked up by the laboratory",
      atLab: "2026-12-17 14:00",
    });
    // ---------- the pour of pile cap P7 with the Authority's Engineer ----------
    const sets = setsAt("Pier P7, pile cap"),
      card = s.find("qa_pour_cards", sets[0].pour_card_id);
    at("2026-12-16 12:00");
    const notice = putNotice(
      { deps: d.deps, actor: d.who("yusuf.m"), s: store(d.deps, d.who("yusuf.m")), projectId: bridge, day: "2026-12-16" },
      {
        what: "SAMPLE",
        kind: "pour_card",
        id: card.id,
        title: card.reference + " · " + card.title,
        at: india("2026-12-18 06:00"),
        place: card.location,
        levels: ["AUTHORITY"],
      },
    );
    sets.forEach((x) => {
      const cast = new Date(Date.parse(x.cast_at) + 600000);
      at(new Date(cast.getTime() + 19800000).toISOString().slice(0, 16).replace("T", " "));
      call(signClientTest, "sanjay.m", { id: x.id, organisation: "Kurnool Highway Consultants" }, { id: notice });
    });
    return changes() - before;
  });
}
