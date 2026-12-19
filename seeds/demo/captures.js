import { registerCapture } from "../../src/server/modules/core/files/captures.js";
export function seedCaptures(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  for (const [project, number] of [
    ["LVR-A", "101"],
    ["NH44-B", "102"],
  ])
    for (const [purpose, label] of Object.entries({
      GRN: "Cement delivery",
      INVOICE: "Supplier bill",
      ID_PROOF: "Worker registration",
      GATE: "Vehicle entry",
      INSPECTION: "Concrete check",
      PROGRESS: "Daily report",
      INCIDENT: "Safety report",
    }))
      registerCapture(
        db,
        "CLS",
        project,
        purpose + "-" + number,
        purpose,
        label,
        "seed",
      );
}
