import { writeEntry } from "../../src/server/modules/hr/entries.js";
export function seedEntries(deps, hr, maker, projectId) {
  if (!deps.config.demo || !["development", "test"].includes(deps.config.mode))
    throw Error("Demo seeding disabled");
  const lake = projectId === "LVR-A";
  function add(actor, kind, fields) {
    writeEntry(
      deps,
      actor,
      kind + ":newEntry",
      { projectId, ...fields },
      ["demo", kind, projectId, actor.user].join("-").replaceAll(".", "-"),
    );
  }
  add(hr, "feedback", {
    person: lake ? "E1011" : "E2003",
    day: "2026-12-18",
    details: lake
      ? "Review Tower C handover checks"
      : "Discuss weekly bridge inspection notes",
  });
  add(hr, "kpi", {
    title: lake ? "Site quality" : "Daily reporting",
    details: lake ? "Defects closed" : "Reports on time",
    cycle: lake ? "Quarterly" : "Monthly",
  });
  for (const actor of [hr, maker]) {
    add(actor, "claim", {
      title: lake ? "Site travel" : "Local travel",
      details: lake ? "Taxi to Lakeview" : "Bus to bridge site",
      amountPaise: lake ? 120000 : 85000,
      day: "2026-12-17",
    });
    add(actor, "travel", {
      title: lake ? "Hyderabad" : "Kurnool",
      details: lake ? "Tower C inspection" : "Pier inspection",
      day: "2026-12-20",
      until: "2026-12-21",
    });
    add(actor, "advance", {
      title: lake ? "Site visit" : "Travel advance",
      amountPaise: lake ? 350000 : 500000,
      day: "2026-12-20",
    });
  }
}
