// The scenario of 17 Dec 2026 at the site: the wage rates of our gangs, the daily
// labour and the daily measurement of both projects. It is not part of the
// standard demo, because its cost goes to the budget ledger and to Accounts and
// would change the budget pages. The tests use it, and ERP-094 and ERP-095 take it
// into the standard demo with their pages. All figures are invented.
import { writeLabour } from "../../src/server/modules/hr/labour.js";
import { withHr } from "../../src/server/modules/hr/index.js";
import {
  saveLabour,
  sendLabour,
} from "../../src/server/modules/site/labour.js";
import {
  saveSheet,
  sendSheet,
} from "../../src/server/modules/site/measures.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { labourType, measureType } from "../../src/shared/site.js";
import { siteDesk } from "./site.js";
import { seedLabour } from "./subLabour.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  wages = {
    [lake]: [
      ["Bar bender", "Skilled", 85000],
      ["Carpenter", "Skilled", 90000],
      ["Helper", "Unskilled", 65000],
    ],
    [bridge]: [["Bar bender", "Skilled", 85000]],
  };
export function seedSiteDay(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config),
    { s, deps, who, at } = d;
  if (
    s.one(
      "SELECT 1 FROM site_daily_labour WHERE company_id=? AND reference='DLR-0034'",
      s.c,
    )
  )
    return false;
  // The labour that the two subcontractors promised.
  seedLabour({ db, config });
  atomic(db, () => {
    at("2026-12-01 10:00");
    const hr = withHr(deps),
      maker = who("swathi.g");
    for (const [projectId, rates] of Object.entries(wages))
      for (const [name, skill, dailyPaise] of rates) {
        const key = ["demo-wage", projectId, name.replace(" ", "-")].join("-"),
          made = writeLabour(
            hr,
            maker,
            "wage-create",
            {
              projectId,
              name,
              skill,
              effective: "2026-12-01",
              dailyPaise,
              minimumPaise: skill === "Skilled" ? 85000 : 60000,
            },
            key,
          );
        let flow = writeLabour(
          hr,
          maker,
          "wage-submit",
          { projectId, version: 1 },
          key + "-submit",
          made.id,
        );
        for (const login of [
          projectId === lake ? "ramesh.p" : "venkat.s",
          "suresh.k",
        ])
          flow = workflow(hr).transition(
            who(login),
            flow.taskId,
            "act",
            { action: "approve" },
            key + "-" + login,
          );
      }
    const order = (reference) =>
        s.one(
          "SELECT id FROM ctr_work_orders WHERE company_id=? AND reference=?",
          s.c,
          reference,
        ).id,
      steel = { [lake]: lake + ".04.002", [bridge]: bridge + ".03.002" },
      gang = (projectId, trade, headcount, split) => ({
        category: "OWN_GANG",
        trade,
        headcount,
        foreman: projectId === lake ? "Yellaiah K" : "Narsimha R",
        split: split ?? [
          { wbsCode: steel[projectId], manDaysMilli: headcount * 1000 },
        ],
      }),
      firm = (workOrderId, trade, headcount) => ({
        category: "SUBCONTRACTOR",
        workOrderId,
        trade,
        headcount,
      });
    const labour = (number, login, checker, sent, checked, body) => {
      at(sent);
      d.number("DLR", number);
      const key = "demo-labour-" + number,
        { id } = saveLabour(
          deps,
          { actor: who(login), body: { ...body, day: "2026-12-17" } },
          key,
        );
      sendLabour(deps, { actor: who(login), params: { id } }, key + "-send");
      at(checked);
      d.approve(checker, labourType, id);
    };
    const bhavani = order("WOP-0001"),
      piling = order("WOP-0002");
    labour(34, "kiran.j", "ramya.d", "2026-12-17 19:10", "2026-12-18 09:00", {
      projectId: lake,
      lines: [
        gang(lake, "Bar bender", 6),
        gang(lake, "Carpenter", 4, [
          { wbsCode: lake + ".03.004", manDaysMilli: 4000 },
        ]),
        gang(lake, "Helper", 4, [
          { wbsCode: steel[lake], manDaysMilli: 2000 },
          { wbsCode: lake + ".03.004", manDaysMilli: 2000 },
        ]),
        firm(bhavani, "Masons", 12),
        firm(bhavani, "Bar benders", 22),
        firm(bhavani, "Helpers", 24),
      ],
    });
    labour(
      35,
      "gopal.k",
      "srikanth.m",
      "2026-12-17 19:25",
      "2026-12-18 09:20",
      {
        projectId: bridge,
        lines: [
          gang(bridge, "Bar bender", 6),
          gang(bridge, "Helper", 3),
          firm(piling, "Piling crew", 22),
        ],
      },
    );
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
