import { writeCase } from "../../src/server/modules/hr/cases.js";
import { writeEntry } from "../../src/server/modules/hr/entries.js";
import { profile } from "../../src/server/modules/hr/punches.js";
import { workflow } from "../../src/server/platform/workflow/service.js";

export function seedCases(deps, hr, pay, projectId, reviewers) {
  const { db, config } = deps;
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const lake = projectId === "LVR-A",
    args = [hr.companyId, projectId];
  const exists = (id) =>
    db
      .prepare("SELECT 1 FROM wf_instances WHERE company_id=? AND doc_id=?")
      .get(hr.companyId, id);
  const claim = db
    .prepare(
      "SELECT id,version FROM hr_personnel_entries WHERE company_id=? AND project_id=? AND request_key=?",
    )
    .get(...args, "demo-claim-" + projectId + "-swathi-g");
  if (!exists(claim.id))
    writeEntry(
      deps,
      pay,
      "claim:submitEntry",
      { projectId, version: claim.version },
      "demo-submit-" + projectId,
      claim.id,
    );
  function add(k, actor, fields, op) {
    const key =
      "demo-case-" +
      projectId +
      "-" +
      k +
      "-" +
      actor.user.replaceAll(".", "-");
    const row = writeCase(
      deps,
      actor,
      "case:" + k + ":create",
      { projectId, day: "2026-12-18", ...fields },
      key,
    );
    if (!op || row.version !== 1 || exists(row.id)) return;
    return writeCase(
      deps,
      actor,
      "case:" + k + ":" + op,
      { projectId, version: 1 },
      key + "-" + op,
      row.id,
    );
  }
  add("policy", hr, {
    title: lake ? "Local travel" : "Site allowance",
    details: lake ? "Attach a receipt above ₹500." : "Daily limit ₹1,500.",
  });
  let flow = add(
    "exit",
    hr,
    {
      day: lake ? "2026-12-31" : "2027-01-10",
      details: lake ? "Relocation" : "Further studies",
    },
    "submit",
  );
  if (flow)
    for (const reviewer of reviewers)
      flow = workflow(deps).transition(
        reviewer,
        flow.taskId,
        "act",
        { action: "approve" },
        "demo-exit-" + projectId + "-" + reviewer.userId,
      );
  add(
    "grievance",
    pay,
    {
      title: lake ? "Roster query" : "Transport concern",
      details: lake
        ? "Please check the Sunday roster."
        : "Request a later site bus.",
    },
    "submit",
  );
  add(
    "grievance",
    hr,
    {
      title: lake ? "Shift timing" : "Gate access",
      details: lake ? "Review the handover time." : "Review the gate schedule.",
    },
    "submit",
  );
  add(
    "discipline",
    hr,
    {
      person: profile(db, args, hr.userId).person,
      title: lake ? "Attendance review" : "Safety review",
      details: lake
        ? "Clarify the missing check-in."
        : "Confirm toolbox attendance.",
    },
    "issue",
  );
}
