import { writeDevelopment } from "../../src/server/modules/hr/development.js";
export function seedDevelopment(deps, hr, maker, projectId, reviewed, approve) {
  if (!deps.config.demo || !["development", "test"].includes(deps.config.mode))
    throw Error("Demo seeding disabled");
  const lake = projectId === "LVR-A",
    person = lake ? "E1011" : "E2003",
    colleague = lake ? "E1002" : "E2010";
  function create(actor, kind, key, fields, submit = false) {
    key = "demo-development-" + projectId + "-" + key;
    const row = writeDevelopment(
      deps,
      actor,
      kind + ":create",
      { projectId, ...fields },
      key,
    );
    if (submit && !reviewed("HR_STAFF_DOC", row.id))
      approve(
        writeDevelopment(
          deps,
          actor,
          kind + ":submit",
          { projectId, version: row.version },
          key + "-submit",
          row.id,
        ),
        key,
      );
    return row;
  }
  for (const actor of [hr, maker]) {
    create(actor, "profile", "profile", {
      title: "Emergency contact",
      value: lake ? "Site office" : "Bridge office",
      details: "Update the site contact",
    });
    create(actor, "letters", "letter", {
      title: "Employment letter",
      day: "2027-01-10",
      details: "Proof of employment",
    });
  }
  const course = create(
    maker,
    "course",
    "course",
    {
      title: lake ? "Site induction" : "Bridge safety",
      details: lake ? "Site entry and PPE" : "Harness and access checks",
      mandatory: true,
    },
    true,
  );
  for (const done of [true, false]) {
    const session = create(maker, "session", done ? "session" : "future", {
      course: course.id,
      day: done ? "2026-12-16" : "2027-01-05",
      details: done ? "Training room" : "Site office",
    });
    let version = session.version;
    for (const code of [person, colleague]) {
      if (
        deps.db
          .prepare(
            "SELECT 1 FROM hr_training_attendance WHERE session_id=? AND person_code=?",
          )
          .get(session.id, code)
      )
        continue;
      version = writeDevelopment(
        deps,
        maker,
        "session:attendance",
        {
          projectId,
          version,
          person: code,
          outcome: done ? "Completed" : "Booked",
          skill: lake ? "Advanced" : "Intermediate",
        },
        "attendance-" + session.id + "-" + code,
        session.id,
      ).version;
    }
  }
  if (!lake)
    create(maker, "certificates", "certificate", {
      person: "E2009",
      title: "Rigging",
      day: "2027-04-30",
    });
  create(
    maker,
    "goal",
    "goal",
    {
      person,
      title: lake ? "Site quality" : "Progress reporting",
      details: "Complete planned inspections",
      targetMilli: 100000,
      achievedMilli: lake ? 94000 : 88000,
      day: "2026-12-31",
    },
    true,
  );
  create(maker, "appraisal", "review", {
    person,
    title: "Q4 2026",
    details: lake
      ? "Quality checks and handover"
      : "Weekly reporting and safety",
  });
}
