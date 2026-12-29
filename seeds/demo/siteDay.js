// The scenario of 17 Dec 2026 at the site: the daily labour (siteLabour.js, which
// npm run seed:demo writes since ERP-094) and the daily measurement of both
// projects. The measurement is not part of the demo; ERP-095 takes it there with
// its page. All figures are invented.
import {
  saveSheet,
  sendSheet,
} from "../../src/server/modules/site/measures.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { measureType } from "../../src/shared/site.js";
import { siteDesk } from "./site.js";
import { seedSiteLabourRows } from "./siteLabour.js";
const lake = "LVR-A",
  bridge = "NH44-B";
export function seedSiteDay(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config),
    { s, deps, who, at } = d;
  if (
    s.one(
      "SELECT 1 FROM site_daily_measure_sheets WHERE company_id=? AND reference='DMS-0061'",
      s.c,
    )
  )
    return false;
  // The daily labour of the month until 17 Dec (ERP-094).
  seedSiteLabourRows(db, config);
  atomic(db, () => {
    // ---------- the measurement ----------
    const sheet = (number, login, sent, body, approvals) => {
      at(sent);
      d.number("DMS", number);
      const key = "demo-measure-" + number,
        { id } = saveSheet(
          deps,
          { actor: who(login), body: { ...body, day: "2026-12-17" } },
          key,
        );
      sendSheet(deps, { actor: who(login), params: { id } }, key + "-send");
      for (const [time, person] of approvals) {
        at(time);
        d.approve(person, measureType, id);
      }
    };
    const workItem = (reference) =>
      s.one(
        "SELECT id FROM site_work_items WHERE company_id=? AND reference=?",
        s.c,
        reference,
      ).id;
    sheet(
      61,
      "raju.b",
      "2026-12-17 18:40",
      {
        projectId: lake,
        rows: [
          {
            workItemId: workItem("WI-0101"),
            workOrderItemId: d.orderItem("WOP-0001", 0),
            location: "Tower B, slab 14",
            quantityMilli: 2500,
            plannedMilli: 2540,
            drawingRefs: [{ revisionId: d.revision("LVR-STR-TB-112", "C") }],
          },
          {
            workItemId: workItem("WI-0102"),
            activityId: d.activity(lake + ".03.004-TB-S12"),
            location: "Tower B, columns level 12",
            quantityMilli: 96000,
            plannedMilli: 120000,
            unit: "m²",
            drawingRefs: [{ revisionId: d.revision("LVR-STR-TB-208", "B") }],
          },
        ],
      },
      [
        ["2026-12-18 08:30", "kiran.j"],
        ["2026-12-18 10:05", "ramesh.p"],
      ],
    );
    const pile = {
      activityId: d.activity(bridge + ".03.002-PILE-P8"),
      location: "Pier P8",
      foreman: "Ramakrishna P",
    };
    sheet(
      62,
      "mahender.g",
      "2026-12-17 18:55",
      {
        projectId: bridge,
        rows: [
          {
            ...pile,
            workOrderItemId: d.orderItem("WOP-0002", 0),
            quantityMilli: 36000,
          },
          {
            ...pile,
            workOrderItemId: d.orderItem("WOP-0002", 1),
            quantityMilli: 12000,
          },
          {
            workItemId: workItem("WI-0201"),
            location: "Pier P8",
            quantityMilli: 3100,
            plannedMilli: 3200,
            unit: "MT",
            drawingRefs: [{ revisionId: d.revision("NH44-STR-PC-08", "1") }],
          },
        ],
      },
      [["2026-12-18 08:45", "gopal.k"]],
    );
  });
  return true;
}
