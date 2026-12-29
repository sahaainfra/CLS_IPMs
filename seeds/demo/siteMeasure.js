// The daily measurement of both projects: slab 14 on 15 and 16 Dec, and the sheets
// of 17 Dec 2026 (DMS-0061, DMS-0062). All of it is invented and goes through the
// services. `seedMeasuredDays` adds the days that JMS-0001 to JMS-0003 were
// measured on. It needs the scenario of ctrDashboard.js, so it is not part of the
// standard demo.
import {
  saveSheet,
  sendSheet,
} from "../../src/server/modules/site/measures.js";
import { atomic } from "../../src/server/modules/updates/store.js";
// Planning takes the approved quantities into the progress of its activities.
import "../../src/server/modules/plan/quantityProgress.js";
import { measureType } from "../../src/shared/site.js";
import { siteDesk } from "./site.js";
const lake = "LVR-A",
  bridge = "NH44-B";
function tools(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config),
    { s, deps, who, at } = d,
    changes = () => s.one("SELECT total_changes() n").n,
    has = (reference) =>
      s.one(
        "SELECT 1 FROM site_daily_measure_sheets WHERE company_id=? AND reference=?",
        s.c,
        reference,
      ),
    item = (reference) =>
      s.one(
        "SELECT * FROM site_work_items WHERE company_id=? AND reference=?",
        s.c,
        reference,
      ),
    // The photos that came with the progress of a work item.
    photosOf = (reference) =>
      s
        .all(
          "SELECT photo_ids_json FROM site_work_item_events WHERE company_id=? AND item_id=? AND action='progress' ORDER BY sequence",
          s.c,
          item(reference).id,
        )
        .flatMap((e) => JSON.parse(e.photo_ids_json));
  function sheet(number, login, sent, body, approvals) {
    at(sent);
    d.number("DMS", number);
    const key = "demo-measure-" + number,
      { id } = saveSheet(deps, { actor: who(login), body }, key);
    sendSheet(deps, { actor: who(login), params: { id } }, key + "-send");
    for (const [time, person] of approvals) {
      at(time);
      d.approve(person, measureType, id);
    }
  }
  return { ...d, changes, has, item, photosOf, sheet };
}
export function seedSiteMeasureRows(db, config) {
  const d = tools(db, config),
    { item, photosOf, sheet } = d;
  if (d.has("DMS-0061") || !item("WI-0097")) return 0;
  const before = d.changes();
  return atomic(db, () => {
    const steel = (reference) => ({
      workItemId: item(reference).id,
      workOrderItemId: d.orderItem("WOP-0001", 0),
      location: "Tower B, slab 14",
      quantityMilli: 2500,
      photoIds: photosOf(reference),
      drawingRefs: [{ revisionId: d.revision("LVR-STR-TB-112", "C") }],
    });
    for (const [number, reference, day, next] of [
      [59, "WI-0097", "2026-12-15", "2026-12-16"],
      [60, "WI-0098", "2026-12-16", "2026-12-17"],
    ])
      sheet(
        number,
        "raju.b",
        day + " 18:35",
        { projectId: lake, day, rows: [steel(reference)] },
        [
          [next + " 08:25", "kiran.j"],
          [next + " 10:00", "ramesh.p"],
        ],
      );
    sheet(
      61,
      "raju.b",
      "2026-12-17 18:40",
      {
        projectId: lake,
        day: "2026-12-17",
        rows: [
          steel("WI-0101"),
          {
            workItemId: item("WI-0102").id,
            activityId: d.activity(lake + ".03.004-TB-S12"),
            location: "Tower B, columns level 12",
            quantityMilli: 96000,
            unit: "m²",
            photoIds: photosOf("WI-0102"),
            drawingRefs: [{ revisionId: d.revision("LVR-STR-TB-208", "B") }],
          },
        ],
      },
      [
        ["2026-12-18 08:30", "kiran.j"],
        ["2026-12-18 10:05", "ramesh.p"],
      ],
    );
    const boring = (position, quantityMilli, time) => ({
      activityId: d.activity(bridge + ".03.002-PILE-P8"),
      // The place as the measurement book writes it: JMS-0003 measures these piles.
      location: "NH-44 site · Pier P8",
      foreman: "Ramakrishna P",
      workOrderItemId: d.orderItem("WOP-0002", position),
      quantityMilli,
      photoIds: [
        d.photo("mahender.g", bridge, "DMS-0062-" + (position + 1), time),
      ],
    });
    sheet(
      62,
      "mahender.g",
      "2026-12-17 18:55",
      {
        projectId: bridge,
        day: "2026-12-17",
        rows: [
          boring(0, 36000, "2026-12-17 18:20"),
          boring(1, 12000, "2026-12-17 18:25"),
          {
            workItemId: item("WI-0201").id,
            location: "Pier P8",
            quantityMilli: 3100,
            photoIds: photosOf("WI-0201"),
            drawingRefs: [{ revisionId: d.revision("NH44-STR-PC-08", "1") }],
          },
        ],
      },
      [["2026-12-18 08:45", "gopal.k"]],
    );
    return d.changes() - before;
  });
}
// The daily rows behind the three joint measurements of 18 Dec 2026.
export function seedMeasuredDays(db, config) {
  const d = tools(db, config),
    { s, sheet } = d;
  if (d.has("DMS-0050")) return 0;
  const before = d.changes(),
    lines = (reference) =>
      s.all(
        "SELECT l.* FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE l.company_id=? AND m.reference=? AND l.deleted_at IS NULL ORDER BY l.position",
        s.c,
        reference,
      ),
    row = (l, login, project, number, day, quantityMilli) => ({
      activityId: l.activity_id,
      location: l.location,
      workOrderItemId: l.work_order_item_id,
      quantityMilli,
      photoIds: [
        d.photo(
          login,
          project,
          `DMS-00${number}-${l.position + 1}`,
          day + " 17:50",
        ),
      ],
    });
  return atomic(db, () => {
    const [tmt, rcc] = lines("JMS-0001"),
      [bored, rock, tremie] = lines("JMS-0002"),
      [bored8, rock8] = lines("JMS-0003"),
      // The scenario enters this joint measurement on one day. The piles were
      // measured from 17 Dec (DMS-0062) on.
      p8 = s.find("ctr_measurements", bored8.measurement_id),
      supervisor = { [lake]: "raju.b", [bridge]: "mahender.g" },
      checks = {
        [lake]: ["kiran.j", "ramesh.p"],
        [bridge]: ["gopal.k", "venkat.s"],
      };
    s.save("ctr_measurements", { measured_from: "2026-12-17" }, p8);
    for (const [number, project, day, next, parts] of [
      [50, lake, "2026-12-05", "2026-12-06", [[tmt, 12700]]],
      [51, lake, "2026-12-07", "2026-12-08", [[rcc, 199250]]],
      [
        52,
        bridge,
        "2026-12-10",
        "2026-12-11",
        [
          [bored, 100000],
          [rock, 10000],
          [tremie, 100000],
        ],
      ],
      [
        53,
        bridge,
        "2026-12-11",
        "2026-12-12",
        [
          [bored, 82000],
          [rock, 12000],
          [tremie, 114000],
        ],
      ],
      [54, lake, "2026-12-12", "2026-12-13", [[tmt, 12700]]],
      [55, lake, "2026-12-14", "2026-12-15", [[rcc, 199250]]],
      [
        64,
        bridge,
        "2026-12-18",
        "2026-12-18",
        [
          // With the 36.000 m and 12.000 m of the day before.
          [bored8, 60000],
          [rock8, 19000],
        ],
      ],
    ]) {
      const login = supervisor[project],
        same = day === next;
      sheet(
        number,
        login,
        day + (same ? " 18:05" : " 18:30"),
        {
          projectId: project,
          day,
          rows: parts.map(([l, quantity]) =>
            row(l, login, project, number, day, quantity),
          ),
        },
        checks[project].map((person, n) => [
          next + (same ? [" 18:20", " 18:40"] : [" 08:30", " 10:00"])[n],
          person,
        ]),
      );
    }
    return d.changes() - before;
  });
}
