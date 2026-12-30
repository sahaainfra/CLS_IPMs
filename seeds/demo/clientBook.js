// The client's measurement book on 18 Dec 2026: the checks of the client on the bills of
// November, and the records of two stages of NH-44 that open NCRs hold. All of it is
// invented and goes through the services. `seedElectricalDays` adds the conduits and the
// wires of Tower A that the site measured from 2 to 14 Dec, for the tests: it needs items
// of the BOQ that the standard demo does not have.
import { withBill } from "../../src/server/modules/bill/index.js";
import { recordCheck } from "../../src/server/modules/bill/clientChecks.js";
import { saveEntry, submitEntry } from "../../src/server/modules/bill/measurements.js";
import { recordEarlierBook } from "../../src/server/modules/bill/provision.js";
import { provisionOutsidePart } from "../../src/server/modules/proj/outsideBoq.js";
import { withProjects } from "../../src/server/modules/proj/provision.js";
import { saveSheet, sendSheet } from "../../src/server/modules/site/measures.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { measureType } from "../../src/shared/bill.js";
import { measureType as sheetType } from "../../src/shared/site.js";
import { siteDesk } from "./site.js";
const lake = "LVR-A",
  bridge = "NH44-B";
function tools(db, config, extend = (x) => x) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config, (x) => extend(withBill(x)));
  return {
    ...d,
    changes: () => d.s.one("SELECT total_changes() n").n,
    call: (fn, login, body, params, key) => fn(d.deps, { actor: d.who(login), params, body }, key),
  };
}
export function seedClientBook(db, config) {
  const d = tools(db, config),
    { s, at, call } = d,
    items = (reference, codes) =>
      codes.map((code) =>
        s.one(
          "SELECT i.id FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.company_id=? AND b.reference=? AND i.item_code=? AND i.deleted_at IS NULL",
          s.c,
          reference,
          code,
        ),
      );
  const [conduit, wire] = items(lake + "/RA-18", ["E-1.03", "E-2.01"]);
  if (!conduit || s.one("SELECT 1 FROM bill_mb_checks WHERE company_id=?", s.c)) return 0;
  const before = d.changes(),
    check = (login, project, id, name, body) =>
      call(
        recordCheck,
        login,
        { ...body, photoIds: [d.photo(login, project, "client-sheet-" + name, body.checkedOn + " 16:30")] },
        { id },
        "demo-check-" + name,
      );
  return atomic(db, () => {
    at("2026-12-12 17:00");
    const place = "Tower A, floors 5 and 6",
      [first, second] = call(
        recordEarlierBook,
        "pavan.r",
        {
          projectId: lake,
          items: [conduit, wire].map(({ id }) => ({ billItemId: id, place, measuredOn: "2026-11-30" })),
        },
        undefined,
        "demo-book-ra-18",
      ),
      arvind = { level: "PMC_QS", name: "Arvind S", firm: "Spectrum Consultants (PMC)", checkedOn: "2026-12-12", place };
    check("pavan.r", lake, first, "E-1.03", { ...arvind, checkedMilli: 4800000 });
    check("pavan.r", lake, second, "E-2.01", {
      ...arvind,
      checkedMilli: 17640000,
      reason: "Two risers not wired yet",
    });
    at("2026-12-14 17:00");
    // Pier P6 of the same statement waits for its NCR: it has its record below.
    const stages = items(bridge + "/SPS-15", ["01-C-P6", "02-C-P4", "02-C-P5"]).filter(Boolean),
      records = call(
        recordEarlierBook,
        "mounika.s",
        {
          projectId: bridge,
          items: stages.map(({ id }, i) => ({
            billItemId: id,
            place: "Pier " + ["P6", "P4", "P5"][i],
            measuredOn: "2026-11-30",
          })),
        },
        undefined,
        "demo-book-sps-15",
      );
    records.forEach((id, i) =>
      check("mounika.s", bridge, id, "SPS-15-" + (i + 1), {
        level: "AE_ENGINEER",
        name: "Sanjay M",
        firm: "Authority's Engineer",
        checkedOn: "2026-12-14",
        place: "NH-44 site",
        checkedMilli: 100000,
      }),
    );
    for (const [code, name, day] of [
      ["01-P-P8", "Pier P8", "2026-12-16"],
      ["02-P-P6", "Pier P6", "2026-12-16"],
    ]) {
      const stage = s.one(
        "SELECT id FROM proj_payment_stages WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        bridge,
        code,
      );
      at(day + " 17:30");
      const { id } = call(
        saveEntry,
        "mounika.s",
        {
          projectId: bridge,
          stageId: stage.id,
          template: "QTY",
          quantityMilli: 100000,
          place: name,
          measuredOn: day,
          photoIds: [1, 2].map((n) => d.photo("mounika.s", bridge, "stage-" + code + "-" + n, day + " 16:0" + n)),
        },
        undefined,
        "demo-stage-" + code,
      );
      call(submitEntry, "mounika.s", {}, { id }, "demo-stage-send-" + code);
      at("2026-12-17 10:00");
      d.approve("gopal.k", measureType, id);
      at("2026-12-17 12:00");
      d.approve("harish.n", measureType, id);
    }
    return d.changes() - before;
  });
}
// Conduit and wire of Tower A, measured by our own gang: five days, two items. `places`
// makes the same days for more places.
export function seedElectricalDays(db, config, places = ["Tower A, floors 7 and 8"]) {
  const d = tools(db, config, withProjects),
    { s, at, call } = d,
    code = lake + ".07";
  if (s.one("SELECT 1 FROM proj_wbs WHERE company_id=? AND code=?", s.c, code)) return 0;
  const before = d.changes();
  return atomic(db, () => {
    at("2026-12-01 10:00");
    const record = provisionOutsidePart(d.deps, d.who("anitha.r"), {
      projectId: lake,
      code,
      name: "Lifts and E&M",
      reference: "BOQ-EM",
      title: "Lifts and E&M",
      due: "2026-12-01",
      items: [
        { code: code + ".001", name: "Conduit 25 mm", unit: "m", quantityMilli: 62000000, ratePaise: 18500 },
        { code: code + ".002", name: "FRLS wire 1.5 sq mm", unit: "m", quantityMilli: 210000000, ratePaise: 3250 },
      ],
    });
    s.save("proj_records", { kind: "VERSION" }, s.find("proj_records", record));
    const like = s.find("plan_activities", d.activity(lake + ".03.004-TB-S12")),
      work = ["E-1.03", "E-2.01"].map((item, i) => {
        const line = s.one("SELECT * FROM proj_boq_lines WHERE company_id=? AND wbs_code=? AND deleted_at IS NULL", s.c, code + ".00" + (i + 1));
        s.save("proj_boq_lines", { item_code: item }, line);
        const { id: _, version: __, created_at: _a, updated_at: _b, created_by: _c, updated_by: _d, company_id: _e, ...same } = like;
        return s.save("plan_activities", {
          ...same,
          code: line.wbs_code + "-TA",
          title: line.item_title + " · Tower A",
          wbs_code: line.wbs_code,
          wbs_node_id: line.wbs_id,
          starts: "2026-12-01",
          finish: "2026-12-31",
          quantity_milli: line.quantity_milli,
          unit: "m",
        });
      }),
      drawing = d.revision("LVR-MEP-TB-610", s.one(
        "SELECT r.revision FROM engg_drawing_revisions r JOIN engg_drawings x ON x.current_revision_id=r.id WHERE x.company_id=? AND x.drawing_no='LVR-MEP-TB-610'",
        s.c,
      )?.revision),
      row = (n, day, place, quantityMilli) => ({
        activityId: work[n],
        location: place,
        unit: "m",
        quantityMilli,
        photoIds: [d.photo("raju.b", lake, `em-${day}-${n}-${place}`, day + " 17:40")],
        ...(drawing && { drawingRefs: [{ revisionId: drawing }] }),
      });
    [
      ["2026-12-02", 1200000, 0],
      ["2026-12-04", 1000000, 1200000],
      ["2026-12-08", 1000000, 1600000],
      ["2026-12-10", 0, 1800000],
      ["2026-12-12", 0, 1800000],
    ].forEach(([day, conduit, wire], n) => {
      at(day + " 18:10");
      d.number("DMS", 70 + n);
      const key = "demo-em-" + day,
        { id } = call(saveSheet, "raju.b", {
          projectId: lake,
          day,
          rows: places.flatMap((p) => [conduit && row(0, day, p, conduit), wire && row(1, day, p, wire)].filter(Boolean)),
        }, undefined, key);
      call(sendSheet, "raju.b", {}, { id }, key + "-send");
      const next = day.slice(0, 8) + String(Number(day.slice(8)) + 1).padStart(2, "0");
      at(next + " 08:30");
      d.approve("kiran.j", sheetType, id);
      at(next + " 10:00");
      d.approve("ramesh.p", sheetType, id);
    });
    return d.changes() - before;
  });
}
