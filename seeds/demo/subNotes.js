import { readFileSync } from "node:fs";
import { store } from "../../src/server/modules/updates/store.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { withPlant } from "../../src/server/modules/plant/index.js";
import { writeEntry } from "../../src/server/modules/plant/entries.js";
import { attachMeter } from "../../src/server/modules/plant/shifts.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import {
  notes,
  workOut,
} from "../../src/server/modules/ctr/debitWorking.js";
import { answerer } from "../../src/server/modules/ctr/debitAnswer.js";
import {
  noteScope,
  toManager,
} from "../../src/server/modules/ctr/debitNotes.js";
const at = (day, time = "05:30") =>
  "2026-12-" + String(day).padStart(2, "0") + "T" + time + ":00.000Z";
const picture = (name) => readFileSync(new URL(name, import.meta.url));
// Our 50 t crane and its two shift logs, for the hours that SDN-0001 claims.
function crane(deps, base) {
  const p = "NH44-B",
    id = "CLS:NH44-B:machine:CR-1";
  if (base.find("plant_machines", id)) return id;
  const d = withPlant({ ...deps, clock: () => Date.parse(at(8)) }),
    person = (login) => base.person("CLS:" + login),
    keeper = store(d, person("gopal.r")),
    flow = workflow(d);
  keeper.save(
    "plant_machines",
    {
      project_id: p,
      code: "CRN-00001",
      site_tag: "CR-1",
      name: "50 t crane",
      hired: 0,
      on_site: 1,
      working: 1,
    },
    null,
    id,
  );
  keeper.save(
    "plant_machine_units",
    { meter: "HOUR", idle_limit_milli: 3000 },
    null,
    id,
  );
  for (const [day, opening] of [
    [9, "2280"],
    [10, "2286"],
  ]) {
    const now = withPlant({ ...deps, clock: () => Date.parse(at(day, "13:00")) }),
      maker = person("gopal.k"),
      key = "demo-crane-" + day;
    const row = writeEntry(
      now,
      maker,
      "logs",
      {
        projectId: p,
        machineId: id,
        day: at(day).slice(0, 10),
        shift: "Day",
        opening,
        closing: String(+opening + 6),
        available: "8",
        note: "Cage lowering for Krishna Piling",
      },
      "create",
    );
    const file = files(now).generatedMeter(
      maker,
      { projectId: p, name: "demo-meter.png" },
      picture("./meter-" + opening + ".png"),
      key,
    );
    attachMeter(
      now,
      maker,
      "logs",
      row.id,
      { projectId: p, fileId: file.id },
      key,
    );
    writeEntry(now, maker, "logs", { projectId: p, ...row }, "submit", key);
    for (const login of ["srinu.m", "prasad.n"]) {
      const who = person(login),
        task = flow.protocol(who, { docType: "PLANT_LOG", docId: row.id });
      flow.transition(
        who,
        task.taskId,
        "act",
        { action: "approve" },
        key + "-" + login,
      );
    }
  }
  return id;
}
// The NCR of the honeycombing that SDN-0003 takes back.
function honeycomb(deps, base, order) {
  const old = base.one(
    "SELECT * FROM qa_ncrs WHERE company_id=? AND reference='NCR-LVR-014'",
    base.c,
  );
  if (old) return old.id;
  const s = store(
      { ...deps, clock: () => Date.parse(at(16)) },
      base.person("CLS:deepa.s"),
    );
  // The NCR names the subcontractor and the beam. Linked to the item of the
  // work order it would also hold the bill of that item.
  return s.save("qa_ncrs", {
    project_id: order.project_id,
    reference: "NCR-LVR-014",
    status: "OPEN",
    severity: "MAJOR",
    defect: "Honeycombing at beam B14",
    location: "Slab 12",
    responsible_type: "SUBCONTRACTOR",
    responsible_id: base.find("ctr_subcontractors", order.subcontractor_id)
      .partner_id,
    rectification_paise: 1860000,
    backcharge_status: "PENDING",
  });
}
// The three notes of the scenario take their working, their answer and their
// approvals, in place. A note that was sent through the pages stays as it is.
export function seedNotes(deps) {
  const base = store(deps, { companyId: "CLS" });
  for (const x of [
    {
      reference: "SDN-0001",
      kind: "OUR_MACHINE",
      day: 10,
      made: 11,
      answer: 12,
      words: "Our 50 t crane for cage lowering",
      costCode: "PLT-OWN",
      manager: "venkat.s",
      decided: 12,
      working: () => ({
        machineId: crane(deps, base),
        from: "2026-12-09",
        to: "2026-12-10",
        unit: "day",
        ratePaise: 1800000,
        rateReference: "Hire rate of the paper work order",
      }),
    },
    {
      reference: "SDN-0002",
      kind: "OUR_LABOUR",
      day: 14,
      made: 15,
      answer: 15,
      words: "Our gang cleared the debris left on slab 12",
      costCode: "LAB-SKL",
      manager: "ramesh.p",
      decided: 16,
      working: () => ({
        gang: "Helpers",
        people: 6,
        daysMilli: 1000,
        ratePaise: 75000,
      }),
    },
    {
      reference: "SDN-0003",
      kind: "NCR_REWORK",
      day: 16,
      made: 17,
      answer: 18,
      words: "Honeycombing at beam B14 of slab 12, repaired by our gang",
      costCode: "LAB-SKL",
      dispute: "Concrete came stiff from your plant",
      working: (order) => ({ ncrId: honeycomb(deps, base, order) }),
    },
  ]) {
    const old = base.one(
      "SELECT * FROM ctr_debit_notes WHERE company_id=? AND reference=? AND deleted_at IS NULL",
      base.c,
      x.reference,
    );
    if (!old || old.detail) continue;
    const maker = base.person(old.created_by),
      on = (day, time) =>
        withCtr({ ...deps, clock: () => Date.parse(at(day, time)) }),
      order = base.find("ctr_work_orders", old.work_order_id),
      made = noteScope(on(x.made), maker, old.id),
      day = at(x.day).slice(0, 10),
      found = workOut(made, x.kind, x.working(order), day);
    if (found.amount !== old.amount_paise)
      throw Error("Check the demo debit note " + x.reference);
    const place = made.s.one(
      "SELECT i.wbs_code FROM ctr_work_order_items i LEFT JOIN bud_lines l ON l.company_id=i.company_id AND l.project_id=i.project_id AND l.wbs_code=i.wbs_code AND l.cost_code=? AND l.deleted_at IS NULL WHERE i.work_order_id=? AND i.deleted_at IS NULL ORDER BY l.id IS NULL,i.position LIMIT 1",
      x.costCode,
      order.id,
    ).wbs_code;
    made.s.save(
      notes,
      {
        kind: x.kind,
        day,
        words: x.words,
        cost_code: x.costCode,
        wbs_code: place,
        asked_paise: found.amount,
        detail: JSON.stringify(found.detail),
        source_type: found.source[0],
        source_id: found.source[1],
        state: "DRAFT",
        answer: null,
        answer_words: null,
        approved_on: null,
        history: JSON.stringify([
          { at: at(x.made), by: maker.name, what: "Made", words: "" },
        ]),
      },
      old,
    );
    const gps = base.one(
        "SELECT lat_micro lat,lng_micro lng FROM proj_geofences WHERE project_id=? LIMIT 1",
        old.project_id,
      ),
      key = "demo-note-" + x.reference;
    const photo = files(on(x.made)).generatedSitePhoto(
      maker,
      {
        projectId: old.project_id,
        name: "demo-" + x.reference + ".png",
        takenAt: at(x.day, "09:30"),
        ...gps,
      },
      picture(x.dispute ? "./service-before.png" : "./service-after.png"),
      key,
    );
    files(on(x.made)).attach(
      maker,
      {
        entityType: notes,
        entityId: old.id,
        fileId: photo.id,
        kind: "PHOTO",
      },
      key,
    );
    const g = noteScope(on(x.answer), maker, old.id),
      who = answerer(g);
    g.s.save(
      notes,
      {
        state: "SENT",
        sent_by: maker.userId,
        sent_at: at(x.made, "06:00"),
        answer_due_at: at(x.made + 3, "06:00"),
        representative: who.name,
        masked_mobile: "******" + who.mobile.slice(-4),
        answer: x.dispute ? "DISPUTED" : "ACKNOWLEDGED",
        answer_words: x.dispute ?? null,
        answered_by: who.name,
        answered_at: at(x.answer, "06:10"),
        history: JSON.stringify([
          { at: at(x.made), by: maker.name, what: "Made", words: "" },
          { at: at(x.made, "06:00"), by: maker.name, what: "Sent", words: who.name },
          {
            at: at(x.answer, "06:10"),
            by: who.name,
            what: x.dispute ? "Disputed" : "Acknowledged",
            words: x.dispute ?? "",
            with: maker.name,
          },
        ]),
      },
      g.note,
    );
    toManager(noteScope(on(x.answer, "06:10"), maker, old.id), key);
    if (!x.manager) continue;
    const d = on(x.decided, "07:00"),
      manager = base.person("CLS:" + x.manager),
      flow = workflow(d),
      task = flow.protocol(manager, {
        docType: "CTR_DEBIT_NOTE",
        docId: old.id,
      });
    flow.transition(
      manager,
      task.taskId,
      "act",
      { action: "approve", comment: "Checked with the site record" },
      key + "-manager",
    );
  }
}
