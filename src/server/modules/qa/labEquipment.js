// The equipment of the site laboratory with its calibration. A result that was
// measured after the calibration ran out is refused.
import { equipmentKinds } from "../../../shared/qaTests.js";
import { testCreate, testFlag, testView } from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { may, sameVersion } from "../site/service.js";
import { atomic, offset, today } from "../updates/store.js";
import { oneOf, qaProjects, qaRecord, qaScope } from "./service.js";
export const equipment = "qa_lab_equipment";
const longDay = (day) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const page = (day, r) => ({
  id: r.id,
  version: r.version,
  projectId: r.project_id,
  reference: r.reference,
  kind: r.kind,
  make: r.make,
  serialNo: r.serial_no,
  calibratedOn: r.calibrated_on,
  validTo: r.valid_to,
  certificateNo: r.certificate_no,
  word:
    r.valid_to < day
      ? "Calibration ran out"
      : r.valid_to <= offset(day, 30)
        ? "Calibration due"
        : "Calibrated",
});
export const equipmentIn = (g) =>
  g.s
    .all(
      "SELECT * FROM qa_lab_equipment WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY valid_to,reference",
      g.s.c,
      g.projectId,
    )
    .map((r) => page(g.day ?? today(g.deps), r));
export function listEquipment(deps, { actor, query: q }) {
  const projects = qaProjects(deps, actor, q?.projectId, testView, testFlag);
  return {
    projects,
    rows: projects.flatMap((p) => {
      const g = qaScope(deps, actor, p.code, testView, testFlag);
      return equipmentIn(g).map((r) => ({ ...r, canEdit: may(g, testCreate) }));
    }),
    canEdit: projects.filter((p) =>
      may({ actor, projectId: p.code }, testCreate),
    ),
  };
}
const calibration = (g, b) => {
  const calibrated_on = dayOf(b.calibratedOn, "Check the date of the calibration", {
      needed: true,
      latest: today(g.deps),
    }),
    valid_to = dayOf(b.validTo, "Check the last day of the calibration", { needed: true });
  check(valid_to > calibrated_on, 422, "Check the last day of the calibration");
  return {
    calibrated_on,
    valid_to,
    certificate_no: textOf(b.certificateNo, "Check the certificate", { most: 60 }),
  };
};
export function addEquipment(deps, { actor, body: b }) {
  const g = qaScope(deps, actor, b?.projectId, testCreate, testFlag),
    reference = textOf(b.reference, "Enter the number of the machine", {
      needed: true,
      most: 30,
    }).toUpperCase();
  return atomic(deps.db, () => {
    check(
      !g.s.one(
        "SELECT 1 FROM qa_lab_equipment WHERE company_id=? AND reference=?",
        g.s.c,
        reference,
      ),
      409,
      "This number is there already",
    );
    const id = g.s.save(equipment, {
      project_id: g.projectId,
      reference,
      kind: oneOf(b.kind, equipmentKinds, "Choose the equipment"),
      make: textOf(b.make, "The text is too long", { most: 80 }),
      serial_no: textOf(b.serialNo, "The text is too long", { most: 60 }),
      ...calibration(g, b),
    });
    return page(g.day, g.s.find(equipment, id));
  });
}
// A new calibration, or the machine leaves the laboratory.
export function changeEquipment(deps, { actor, params, body: b }) {
  const { row, ...g } = qaRecord(deps, actor, equipment, params?.id, testCreate, testFlag);
  sameVersion(row, b ?? {}, () => page(g.day, row));
  check(row.state === "ACTIVE", 409, "This machine is not in use");
  return atomic(deps.db, () => {
    g.s.save(equipment, b.retire === true ? { state: "RETIRED" } : calibration(g, b), row);
    return page(g.day, g.s.find(equipment, row.id));
  });
}
// The machine of a result. A laboratory that has a machine of this kind names it.
export function equipmentOf(g, id, day, kind) {
  if (!id) {
    check(
      !kind || !equipmentIn(g).some((e) => e.kind === kind),
      422,
      "Choose the machine of this test",
    );
    return null;
  }
  const row = g.s.find(equipment, String(id));
  check(
    row?.project_id === g.projectId && row.state === "ACTIVE" && (!kind || row.kind === kind),
    422,
    "Choose the machine of this test",
  );
  check(
    row.valid_to >= day,
    422,
    `${equipmentKinds[row.kind]} ${row.reference} calibration ran out on ${longDay(row.valid_to)}`,
  );
  check(row.calibrated_on <= day, 422, "The machine was not calibrated on this day");
  return row.id;
}
// The list itself comes with the orders of the laboratory (testTracker.js).
export const routes = [
  ["post", "/qa/lab-equipment", testCreate, addEquipment, 201],
  ["put", "/qa/lab-equipment/:id", testCreate, changeEquipment],
];
