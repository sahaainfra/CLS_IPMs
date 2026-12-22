import { registerCloseItem } from "../updates/close.js";
import { enabled } from "./provision.js";

const controls = {
  department: "Project controls",
  module: "proj",
  ownerDesignation: "PCMGR",
  enabled,
  perProject: true,
  requiresComplete: true,
};

registerCloseItem({
  ...controls,
  code: "proj.progress",
  title: "Monthly progress and milestone review",
  check(period, project, { db, c }) {
    const records = db
      .prepare(
        "SELECT kind, state, setup, due_on FROM proj_records WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND kind IN ('SETUP','MILESTONE') ORDER BY updated_at DESC, id",
      )
      .all(c, project);
    const report = records
      .filter((r) => r.kind === "SETUP" && r.state === "APPROVED")
      .map((r) => JSON.parse(r.setup))
      .find((r) => r.asOf.startsWith(period));
    const due = records.filter(
      (r) => r.kind === "MILESTONE" && r.due_on.startsWith(period),
    );
    const lines = [];
    if (!report) lines.push("Monthly progress missing");
    if (due.some((r) => ["DRAFT", "RETURNED", "SUBMITTED"].includes(r.state)))
      lines.push("Milestone review pending");
    return {
      lines,
      milestones: due.length,
      planned: report?.planned,
      actual: report?.done,
      billed: report?.billed,
    };
  },
});

registerCloseItem({
  ...controls,
  code: "proj.baseline",
  title: "Commercial baseline and change review",
  check(period, project, { db, c }) {
    const records = db
      .prepare(
        "SELECT kind,state,due_on FROM proj_records WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND kind IN ('PACK','CHANGE')",
      )
      .all(c, project);
    const lines = [];
    if (!records.some((r) => r.kind === "PACK" && r.state === "APPROVED"))
      lines.push("Approved baseline missing");
    if (
      records.some(
        (r) =>
          r.kind === "CHANGE" &&
          r.due_on.slice(0, 7) <= period &&
          ["DRAFT", "SUBMITTED", "RETURNED"].includes(r.state),
      )
    )
      lines.push("Change review pending");
    return { lines };
  },
});
