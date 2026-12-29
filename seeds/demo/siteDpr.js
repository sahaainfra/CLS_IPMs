// The daily progress reports of 15 to 17 Dec 2026 in both projects. All of it is
// invented and goes through the services, so every figure is the one of the labour
// and the measurement of the day (siteLabour.js, siteMeasure.js), which must be
// there first. npm run seed:demo writes them; seedDemo() leaves them out with the
// labour.
import {
  saveDpr,
  sendDpr,
} from "../../src/server/modules/site/dprs.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { dprType } from "../../src/shared/siteDpr.js";
import { siteDesk } from "./site.js";
const lake = "LVR-A",
  bridge = "NH44-B";
// Project, maker, day, sent at, approved at and by whom, weather, °C, remarks.
const list = [
  [lake, "kiran.j", 15, "19:40", "16 09:15", "ramya.d", "CLEAR", 28, {}],
  [bridge, "gopal.k", 15, "19:45", "16 09:20", "srikanth.m", "CLOUDY", 27, {}],
  [lake, "kiran.j", 16, "19:35", "17 09:10", "ramya.d", "CLEAR", 28, {}],
  [bridge, "gopal.k", 16, "19:50", "17 09:25", "srikanth.m", "CLEAR", 28, {}],
  // The part of the supervisor comes before the report of the site.
  [
    lake,
    "raju.b",
    17,
    "19:15",
    "17 19:25",
    "kiran.j",
    undefined,
    undefined,
    { WORK: "Grid E and F of slab 14 wait for the last bars. The steel is at the site." },
  ],
  [
    lake,
    "kiran.j",
    17,
    "19:40",
    "18 09:30",
    "ramya.d",
    "CLEAR",
    29,
    { LABOUR: "Bhavani promised the full gang for 18 Dec." },
  ],
  [
    bridge,
    "gopal.k",
    17,
    "19:45",
    null,
    null,
    "CLEAR",
    29,
    { MACHINES: "The rig worked again after the repair of 16 Dec." },
  ],
];
export function seedSiteDprRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config),
    { s, deps, who, at } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  if (
    s.one("SELECT 1 FROM site_dprs WHERE company_id=? LIMIT 1", s.c) ||
    !s.one("SELECT 1 FROM site_daily_labour WHERE company_id=? LIMIT 1", s.c)
  )
    return 0;
  const before = changes();
  return atomic(db, () => {
    for (const [projectId, login, day, sent, approved, checker, weather, temperatureC, remarks] of list) {
      const date = "2026-12-" + day,
        key = ["demo-dpr", projectId, day, login].join("-");
      at(date + " " + sent);
      const { id } = saveDpr(
        deps,
        {
          actor: who(login),
          body: { projectId, day: date, weather, temperatureC, remarks },
        },
        key,
      );
      sendDpr(deps, { actor: who(login), params: { id } }, key + "-send");
      if (!approved) continue;
      at("2026-12-" + approved);
      d.approve(checker, dprType, id);
    }
    return changes() - before;
  });
}
