import { readFileSync } from "node:fs";
import { files } from "../../src/server/modules/core/files/service.js";
import { withPlant } from "../../src/server/modules/plant/service.js";
import {
  addFile,
  createVisit,
  operatorCheck,
  submitCall,
  submitVisit,
} from "../../src/server/modules/plant/serviceVisits.js";
import { store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";

// Four demo visits. The machines are the demo fleet and the firms are made up.
export const visitKey = (n) => "00000000-0000-4000-8000-00000000190" + n;
const machine = (project, tag) => ["CLS", project, "machine", tag].join(":");
const at = (day, time) => "2026-12-" + day + "T" + time + ":00+05:30";
const visits = [
  {
    maker: "anitha.r",
    made: at(19, "08:30"),
    saved: at(19, "17:00"),
    certified: true,
    body: {
      projectId: "LVR-A",
      machineId: machine("LVR-A", "CP-1"),
      repairId: machine("LVR-A", "CP-1") + ":repair:2026-12-17",
      reason: "BREAKDOWN",
      faultGroup: "HYDRAULIC",
      fault: "Hydraulic leak",
      firmName: "Deccan Pump Service",
      engineerName: "Suresh",
      calledAt: at(19, "08:15"),
      arrivedAt: at(19, "10:15"),
      leftAt: at(19, "16:40"),
      workDone: "Hose and seal kit fitted",
      result: "COMPLETED",
      parts: [part("Hydraulic hose"), part("Seal kit")],
    },
  },
  {
    maker: "gopal.k",
    made: at(20, "09:00"),
    saved: at(20, "17:30"),
    authorised: true,
    body: {
      projectId: "NH44-B",
      machineId: machine("NH44-B", "EX-4"),
      reason: "BREAKDOWN",
      faultGroup: "HYDRAULIC",
      fault: "Hydraulic cylinder leak",
      firmName: "Highway Hydraulics",
      calledAt: at(20, "08:45"),
      arrivedAt: at(20, "11:00"),
      leftAt: at(20, "15:30"),
      workDone: "Cylinder opened and cleaned",
      result: "PARTLY",
      remaining: "Seal kit awaited",
      nextOn: "2026-12-26",
    },
  },
  {
    maker: "anitha.r",
    made: at(20, "09:15"),
    saved: at(20, "16:00"),
    certified: true,
    body: {
      projectId: "LVR-A",
      machineId: machine("LVR-A", "TC-2"),
      reason: "SCHEDULED",
      faultGroup: "OTHER",
      fault: "Scheduled service",
      firmName: "Demo Crane Service",
      arrivedAt: at(20, "10:00"),
      leftAt: at(20, "13:00"),
      workDone: "Scheduled service done",
      result: "COMPLETED",
    },
  },
  {
    maker: "anitha.r",
    made: at(21, "09:00"),
    saved: at(21, "14:00"),
    recordedOnly: true,
    body: {
      projectId: "LVR-A",
      machineId: machine("LVR-A", "EQ-18"),
      reason: "BREAKDOWN",
      faultGroup: "ELECTRICAL",
      fault: "Does not start",
      firmName: "Demo Generator Service",
      arrivedAt: at(21, "10:30"),
      leftAt: at(21, "12:30"),
      workDone: "Fault traced",
      result: "NOT",
      remaining: "Repair still to be done",
      nextOn: "2026-12-26",
    },
  },
];
function part(name) {
  return {
    name,
    quantityMilli: 1000,
    condition: "NEW",
    oldPart: "KEPT",
    source: "FIRM",
  };
}
const picture = (name) =>
  readFileSync(new URL("./service-" + name + ".png", import.meta.url));
export function seedVisits(deps, person) {
  const s = store(deps, person("ganesh.p")),
    fresh = visits.map(
      (_, i) => !s.find("plant_service_visits", visitKey(i + 1)),
    );
  const on = (time) => withPlant({ ...deps, clock: () => Date.parse(time) });
  // Numbers first, so that a planned next visit comes after the four.
  for (const [i, v] of visits.entries())
    if (fresh[i])
      createVisit(on(v.saved), person(v.maker), {
        ...v.body,
        id: visitKey(i + 1),
      });
  const approve = (when, who, docType, docId, name) => {
    const flow = workflow(when),
      a = person(who);
    flow.transition(
      a,
      flow.protocol(a, { docType, docId }).taskId,
      "act",
      { action: "approve" },
      name,
    );
  };
  for (const [i, v] of visits.entries()) {
    if (!fresh[i]) continue;
    const id = visitKey(i + 1),
      a = person(v.maker),
      { projectId } = v.body,
      body = { projectId },
      when = on(v.saved),
      name = "demo-visit-" + (i + 1);
    for (const kind of ["BEFORE", "AFTER", "REPORT"]) {
      const f = files(deps).generatedSitePhoto(
        a,
        { projectId, name: kind.toLowerCase() + ".png" },
        picture(kind.toLowerCase()),
        name + kind,
      );
      addFile(
        deps,
        a,
        id,
        { ...body, kind, source: "CAMERA", fileId: f.id },
        name + kind,
      );
    }
    if (v.recordedOnly) continue;
    if (v.certified || v.authorised) {
      // The call was authorised before the engineer came.
      const { arrived_at } = s.find("plant_service_visits", id);
      s.save(
        "plant_service_visits",
        { arrived_at: null, left_at: null },
        s.find("plant_service_visits", id),
      );
      submitCall(on(v.made), a, id, body, name + "-call");
      approve(
        on(v.made),
        projectId === "LVR-A" ? "ramesh.p" : "venkat.s",
        "PLANT_SERVICE_CALL",
        id,
        name + "-call",
      );
      s.save(
        "plant_service_visits",
        { arrived_at, left_at: new Date(v.body.leftAt).toISOString() },
        s.find("plant_service_visits", id),
      );
      if (v.certified)
        operatorCheck(when, person("harish.m"), id, { ...body, works: true });
    }
    submitVisit(when, a, id, body, name + "-certificate");
    if (v.certified)
      for (const who of ["ganesh.p", "ramesh.p"])
        approve(when, who, "PLANT_SERVICE_VISIT", id, name + "-" + who);
  }
}
