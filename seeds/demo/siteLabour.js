// The daily labour of 1 to 17 Dec 2026 in both projects: the wage rates of our
// gangs, one rate card of a labour contractor, the punches of our staff on 17 Dec
// and a checked paper for every working day. All of it is invented, and the papers
// go through the services, so their cost stands in the budget and with Accounts.
// npm run seed:demo writes it. seedDemo() leaves it out: the pages of the budget
// and of Subcontracts are tested on a month without this labour.
import { writeLabour } from "../../src/server/modules/hr/labour.js";
import { withHr } from "../../src/server/modules/hr/index.js";
import {
  saveLabour,
  sendLabour,
} from "../../src/server/modules/site/labour.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { labourType } from "../../src/shared/site.js";
import { siteDesk } from "./site.js";
import { seedLabour, sites as promised } from "./subLabour.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  // Trade, skill, a day, an hour of overtime, the labour contractor.
  wages = {
    [lake]: [
      ["Bar bender", "Skilled", 85000, 10625],
      ["Carpenter", "Skilled", 90000, 11250],
      ["Helper", "Unskilled", 65000, 8125],
      ["Helper", "Unskilled", 70000, 8750, "Lakeview Staffing"],
    ],
    [bridge]: [["Bar bender", "Skilled", 85000, 10625]],
  },
  staff = { [lake]: 9, [bridge]: 5 },
  pad = (n) => String(n).padStart(2, "0"),
  // The Sundays 6 and 13 Dec were days off.
  days = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17];
export function seedSiteLabourRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config),
    { s, deps, who, at } = d,
    changes = () => s.one("SELECT total_changes() n").n,
    order = (reference) =>
      s.one(
        "SELECT id FROM ctr_work_orders WHERE company_id=? AND reference=? AND state IN ('APPROVED','ISSUED')",
        s.c,
        reference,
      )?.id,
    orders = { [lake]: order("WOP-0001"), [bridge]: order("WOP-0002") };
  if (
    !orders[lake] ||
    !orders[bridge] ||
    s.one("SELECT 1 FROM site_daily_labour WHERE company_id=? AND deleted_at IS NULL LIMIT 1", s.c)
  )
    return 0;
  const before = changes();
  // The labour that the two subcontractors promised, and who came until 17 Dec.
  seedLabour({ db, config });
  return atomic(db, () => {
    at("2026-12-01 10:00");
    const hr = withHr(deps),
      maker = who("swathi.g");
    for (const [projectId, rates] of Object.entries(wages))
      for (const [name, skill, dailyPaise, otHourPaise, contractor] of rates) {
        const key = [
            "demo-wage",
            projectId,
            name.replace(" ", "-"),
            ...(contractor ? ["hired"] : []),
          ].join("-"),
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
              otHourPaise,
              contractor,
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
    // Our staff at the gate on 17 Dec, with the punches that are there.
    for (const [projectId, count] of Object.entries(staff)) {
      const here = s.all(
          "SELECT DISTINCT person_code code FROM hr_punches WHERE company_id=? AND project_id=? AND work_day='2026-12-17' AND direction='in' AND person_code IS NOT NULL AND deleted_at IS NULL",
          s.c,
          projectId,
        ),
        more = s.all(
          "SELECT code FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff' AND deleted_at IS NULL ORDER BY code",
          s.c,
          projectId,
        );
      for (const { code } of more
        .filter((p) => !here.some((x) => x.code === p.code))
        .slice(0, count - here.length))
        s.save("hr_punches", {
          project_id: projectId,
          channel: "kiosk",
          person_code: code,
          work_day: "2026-12-17",
          punched_at: "2026-12-17T08:0" + (Number(code.slice(-1)) % 6),
          direction: "in",
          late: 0,
          request_key: "demo-gate-17-" + code,
          creation_input: "{}",
        });
    }
    const steel = lake + ".04.002",
      concrete = lake + ".03.004",
      piles = bridge + ".03.002",
      gang = (projectId, trade, headcount, wbsCode, note) => ({
        category: "OWN_GANG",
        trade,
        headcount,
        foreman: projectId === lake ? "Yellaiah K" : "Narsimha R",
        split: [{ wbsCode, note, manDaysMilli: headcount * 1000 }],
      }),
      ours = {
        [lake]: [
          gang(lake, "Bar bender", 6, steel, "Slab 14 TMT"),
          gang(lake, "Carpenter", 4, concrete, "Columns shuttering"),
          gang(lake, "Helper", 4, concrete, "Cleaning and curing"),
        ],
        [bridge]: [
          gang(bridge, "Bar bender", 6, piles, "Pile cage tying"),
          gang(bridge, "Helper", 3, piles, "Cleaning and curing"),
        ],
      };
    let number = 5;
    for (const n of days)
      for (const [projectId, login, checker] of [
        [lake, "kiran.j", "ramya.d"],
        [bridge, "gopal.k", "srikanth.m"],
      ]) {
        const day = "2026-12-" + pad(n),
          key = "demo-labour-" + ++number,
          x = promised.find((p) => p.projectId === projectId),
          i = x.days.indexOf(n);
        at(day + " 19:10");
        d.number("DLR", number);
        const { id } = saveLabour(
          deps,
          {
            actor: who(login),
            body: {
              projectId,
              day,
              lines: [
                ...ours[projectId],
                ...(i < 0
                  ? []
                  : Object.entries(x.diary).map(([trade, list]) => ({
                      category: "SUBCONTRACTOR",
                      workOrderId: orders[projectId],
                      trade,
                      headcount: list[i],
                    }))),
              ],
            },
          },
          key,
        );
        sendLabour(deps, { actor: who(login), params: { id } }, key + "-send");
        at("2026-12-" + pad(n + 1) + " 09:00");
        d.approve(checker, labourType, id);
      }
    return changes() - before;
  });
}
