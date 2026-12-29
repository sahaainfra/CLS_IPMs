// The work desk and the daily planning of Lakeview up to 18 Dec 2026: the two
// days before WI-0101, and the approved quantities of three columns on the
// drawing of WI-0102. All of it is invented and goes through the services.
import { addElements } from "../../src/server/modules/engg/elements.js";
import {
  actOnItem,
  createItem,
} from "../../src/server/modules/site/workItems.js";
import { keepPhotos } from "../../src/server/modules/site/desk.js";
import {
  saveQuantities,
  sendQuantities,
} from "../../src/server/modules/site/quantities.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { quantityType } from "../../src/shared/siteDesk.js";
import { siteDesk } from "./site.js";
const lake = "LVR-A";
export function seedSiteDeskRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config),
    { s, deps, who, at } = d,
    changes = () => s.one("SELECT total_changes() n").n,
    revisionId = d.revision("LVR-STR-TB-208", "B");
  if (
    !revisionId ||
    s.one("SELECT 1 FROM site_quantity_sheets WHERE company_id=?", s.c)
  )
    return 0;
  const before = changes();
  return atomic(db, () => {
    // Slab 14 on the two days before: 2.500 of 2.540 MT each day.
    for (const [number, day, next] of [
      [97, "2026-12-15", "2026-12-16"],
      [98, "2026-12-16", "2026-12-17"],
    ]) {
      at(day + " 08:10");
      d.number("WI", number);
      const id = createItem(
          deps,
          {
            actor: who("ramya.d"),
            body: {
              projectId: lake,
              kind: "PLAN",
              title: `Slab 14 Tower B: TMT cutting and bending, ${Number(day.slice(8))} Dec`,
              ownerId: "CLS:kiran.j",
              holderId: "CLS:raju.b",
              supervisorId: "CLS:raju.b",
              reviewerId: "CLS:ramya.d",
              foreman: "Srinivas B",
              activityId: d.activity(lake + ".04.002-TB-S14"),
              workOrderItemId: d.orderItem("WOP-0001", 0),
              location: "Tower B, slab 14",
              drawingRefs: [{ revisionId: d.revision("LVR-STR-TB-112", "C") }],
              day,
              dueOn: day,
              plannedMilli: 2540,
              unit: "MT",
              crew: 34,
              crewNeeded: 34,
              evidence: "PHOTO",
            },
          },
          "demo-item-" + number,
        ),
        act = (login, action, more = {}) =>
          actOnItem(deps, {
            actor: who(login),
            params: { id },
            body: {
              ...more,
              action,
              version: s.find("site_work_items", id).version,
            },
          });
      act("raju.b", "start");
      at(day + " 17:40");
      act("raju.b", "progress", {
        note: "Bars cut, bent and carried to the slab",
        actualMilli: 2500,
        photoIds: [d.photo("raju.b", lake, "WI-00" + number, day + " 17:20")],
      });
      act("raju.b", "submit");
      at(next + " 08:00");
      act("ramya.d", "close");
    }
    d.number("WI", 207);
    // The photos of the demo belong to their items, so that the reviewer sees them.
    for (const e of s.all(
      "SELECT e.actor_id,e.item_id,e.photo_ids_json,e.at FROM site_work_item_events e WHERE e.company_id=? AND e.photo_ids_json<>'[]' ORDER BY e.at,e.id",
      s.c,
    )) {
      at(
        new Date(Date.parse(e.at) + 19800000)
          .toISOString()
          .slice(0, 16)
          .replace("T", " "),
      );
      const item = s.find("site_work_items", e.item_id);
      keepPhotos(
        { deps, actor: s.person(e.actor_id) },
        item,
        JSON.parse(e.photo_ids_json),
        "demo-" + item.reference,
      );
    }
    // The columns of the drawing of WI-0102. The Quantity Surveyor has the figures
    // of three of them; the binding wire has no item code yet.
    at("2026-12-16 10:00");
    const { ids } = addElements(deps, {
      actor: who("swathi.k"),
      params: { id: revisionId },
      body: {
        elements: [1, 2, 3, 4, 5, 6].map((n) => ({
          code: "C" + n,
          name: "Column C" + n + ", level 12",
          wbsCode: lake + ".03.004",
          location: "Tower B, level 12",
        })),
      },
    });
    const steel = s.one(
      "SELECT i.id FROM mdm_items i JOIN bud_lines b ON b.item_id=i.id WHERE i.company_id=? AND i.project_id=? AND b.wbs_code=? AND b.category='MATERIAL' LIMIT 1",
      s.c,
      lake,
      lake + ".04.002",
    )?.id;
    const sheet = saveQuantities(
      deps,
      {
        actor: who("pavan.r"),
        body: {
          projectId: lake,
          revisionId,
          basis:
            "Bar bending schedule BBS-208 and measurement sheet of level 12",
          lines: [
            [120, 1200, 2000],
            [135, 1350, 2500],
            [145, 1450, 3500],
          ].flatMap(([bars, concrete, wire], n) => [
            {
              elementId: ids[n],
              kind: "STORE",
              itemId: steel,
              grade: "Fe550D",
              unit: "MT",
              milli: bars,
              note: "BBS-208",
            },
            {
              elementId: ids[n],
              kind: "CONCRETE",
              material: "Ready concrete",
              grade: "M30",
              unit: "m³",
              milli: concrete,
              note: "Sheet of level 12",
            },
            {
              elementId: ids[n],
              kind: "STORE",
              material: "Binding wire 18 SWG",
              unit: "kg",
              milli: wire,
              note: "BBS-208",
            },
          ]),
        },
      },
      "demo-quantities-1",
    );
    sendQuantities(
      deps,
      { actor: who("pavan.r"), params: { id: sheet.id } },
      "demo-quantities-1-send",
    );
    at("2026-12-16 15:30");
    d.approve("ramesh.p", quantityType, sheet.id);
    return changes() - before;
  });
}
