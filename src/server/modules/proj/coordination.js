import { check, valid } from "../eng/validators.js";
import { own, rows, track } from "./provision.js";

export function particulars(g, b, r) {
  const { kind } = r;
  if (kind === "TEAM") {
    check(
      valid(b.category) && valid(b.ownerId),
      422,
      "Choose member and responsibility",
    );
    check(
      !rows(g.s, "proj_records", g.projectId).some(
        (x) =>
          x.kind === "TEAM" &&
          x.id !== b.id &&
          x.owner_id === r.owner_id &&
          !["WITHDRAWN", "REJECTED"].includes(x.state),
      ),
      409,
      "Member already assigned",
    );
    r.title = g.s.person(r.owner_id).name;
  }
  if (kind === "STAKEHOLDER") {
    check(
      valid(b.organisation) && valid(b.contact) && valid(b.category),
      422,
      "Enter organisation, contact and role",
    );
    r.setup = JSON.stringify({
      organisation: b.organisation.trim(),
      contact: b.contact.trim(),
    });
  }
  if (kind === "MEETING") {
    check(
      valid(b.venue) && valid(b.attendees) && valid(b.minutes),
      422,
      "Enter venue, attendees and minutes",
    );
    r.setup = JSON.stringify({
      venue: b.venue,
      attendees: b.attendees,
      minutes: b.minutes,
    });
  }
  if (kind === "ACTION") {
    const meeting = own(g, "proj_records", b.sourceId);
    check(
      meeting.kind === "MEETING" &&
        meeting.state === "APPROVED" &&
        meeting.due_on <= r.due_on &&
        valid(b.ownerId),
      422,
      "Choose approved minutes and a later due date",
    );
    r.source_id = meeting.id;
  }
  if (kind === "RISK") {
    // Earlier dashboard submissions and historical imports have no assessment.
    if (
      [b.type, b.likelihood, b.impact, b.response].every((v) => v === undefined)
    )
      return;
    const { type, likelihood, impact, response } = b;
    check(
      ["Risk", "Opportunity"].includes(type) &&
        [likelihood, impact].every(
          (v) => Number.isInteger(v) && v >= 1 && v <= 5,
        ) &&
        valid(response),
      422,
      "Check type, likelihood, impact and response",
    );
    r.setup = JSON.stringify({ type, likelihood, impact, response });
  }
}
export function complete(g, b) {
  const r = own(g, "proj_records", b.id);
  check(
    ["ACTION", "RISK", "ISSUE"].includes(r.kind) && g.page.kind === r.kind,
    422,
    "Choose an action or risk",
  );
  check(g.actor.userId === r.owner_id, 403, "Owner only");
  check(
    valid(b.comment) && Number.isInteger(b.version),
    422,
    "Enter the outcome and version",
  );
  check(
    r.version === b.version &&
      ["APPROVED", "ACTIVE"].includes(r.state) &&
      !["DONE", "CLOSED"].includes(r.progress_state),
    409,
    "Item changed or closed",
  );
  const changes = {
    progress_state: "CLOSED",
    setup: JSON.stringify({
      ...JSON.parse(r.setup ?? "{}"),
      outcome: b.comment.trim(),
    }),
  };
  g.s.save("proj_records", changes, r);
  track(g.s, { ...r, ...changes });
  return { id: r.id, status: "Done" };
}
