// What a hindrance starts elsewhere: a draft delay for the Planning Engineer, the
// debit note that the Project Manager may raise, and the draft letter to the client.
import { fullDate } from "../../../shared/longDate.js";
import {
  dayCount,
  delayCauses,
  indiaDay,
} from "../../../shared/siteHindrance.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { liveNote } from "../ctr/debitSources.js";
import { canMake } from "../ctr/debitWorking.js";
import { debitFlag } from "../../../shared/debitNotes.js";
import { planning } from "../plan/service.js";
import { store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import { may, nameOf } from "./service.js";
const delayRight = "plan.delay.edit";
const planner = (g) => {
  const base = store(g.deps, g.actor);
  return base.person(base.role("PLAN", g.projectId)?.id);
};
const schedule = (g) =>
  g.s.one(
    "SELECT id FROM plan_documents WHERE company_id=? AND project_id=? AND kind='SCHEDULE' AND state='APPROVED' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  )?.id;
// The affected activities as they stand in the schedule in force.
const critical = (g, row, scheduleId) =>
  g.s.one(
    `SELECT 1 FROM site_hindrance_works w JOIN plan_activities a ON a.id=w.activity_id JOIN plan_activities n ON n.schedule_id=? AND n.code=a.code AND n.deleted_at IS NULL AND n.critical=1
     WHERE w.company_id=? AND w.hindrance_id=? AND w.deleted_at IS NULL`,
    scheduleId,
    g.s.c,
    row.id,
  );
// Why no draft can be made, or null.
export function noDelay(g, row) {
  if (!Object.hasOwn(delayCauses, row.cause))
    return "Only a client or weather hindrance asks for more time";
  if (!optionOf(g.s, g.projectId, "site.opt.hindrance_to_delay"))
    return "The draft of a delay is switched off for this project";
  if (
    !["ff.plan.p1301", "ff.plan.p1305"].every((flag) =>
      isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c),
    )
  )
    return "Planning is switched off";
  const id = schedule(g);
  if (!id) return "The project has no approved schedule";
  if (!critical(g, row, id)) return "No critical activity is affected";
  const person = planner(g);
  return person && can(person, delayRight, { projectId: g.projectId })
    ? null
    : "The project has no Planning Engineer";
}
/**
 * A client or weather hindrance on a critical activity makes a draft delay in the
 * name of the Planning Engineer, who checks and sends it. While it is an untouched
 * draft it takes the final days when the hindrance is closed.
 */
export function draftDelay(g, row) {
  const old = row.delay_id && g.s.find("plan_documents", row.delay_id),
    from = indiaDay(row.from_at),
    to = row.to_at ? indiaDay(row.to_at) : today(g.deps),
    days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1,
    photos = g.s.one(
      "SELECT count(*) n FROM core_record_files WHERE company_id=? AND entity_type='site_hindrances' AND entity_id=? AND deleted_at IS NULL",
      g.s.c,
      row.id,
    ).n,
    hindrance = { id: row.id, reference: row.reference, photos };
  if (old) {
    const payload = JSON.parse(old.payload);
    if (old.state === "DRAFT" && old.version === 1 && payload.hindrance)
      store(g.deps, planner(g) ?? g.actor).save(
        "plan_documents",
        {
          payload: JSON.stringify({
            ...payload,
            to,
            days,
            impactDays: days,
            hindrance,
          }),
        },
        old,
      );
    return old.id;
  }
  if (row.delay_id || noDelay(g, row)) return null;
  const id = planning(
    g.deps,
    planner(g),
    g.projectId,
    delayRight,
  ).create("DELAY", row.reference + " · " + row.title, {
    schedule: schedule(g),
    days,
    from,
    to,
    cause: row.cause === "WEATHER" ? "Weather" : "Client",
    responsibility: delayCauses[row.cause],
    impactDays: days,
    hindrance,
  });
  g.s.save(
    "site_hindrances",
    { delay_id: id },
    g.s.find("site_hindrances", row.id),
  );
  return id;
}
export function delayOf(g, row) {
  const doc = row.delay_id && g.s.find("plan_documents", row.delay_id);
  return doc
    ? {
        id: doc.id,
        reference: doc.reference,
        state: doc.state,
        days: JSON.parse(doc.payload).days,
        maker: nameOf(g.s, doc.created_by),
      }
    : null;
}
// The penalty for lost days is the one that the work order names, and only the
// Project Manager raises it. Nothing is ever deducted by itself.
export function debitOf(g, row) {
  if (row.cause !== "SUBCONTRACTOR") return null;
  const note = may(g, "ctr.debitnote.view")
      ? (liveNote(g.s, "HINDRANCE", row.id) ?? null)
      : null,
    order = g.s.find("ctr_work_orders", row.work_order_id),
    [weekBp = 0] = JSON.parse(order?.ld_terms || "[]"),
    raises =
      !note &&
      ["OPEN", "CLOSED"].includes(row.state) &&
      isEnabled(g.deps.db, debitFlag, g.deps.config.mode, g.s.c) &&
      canMake(g, "DELAY");
  return {
    note: note && { id: note.id, reference: note.reference, state: note.state },
    raises,
    // The same words as the check of the debit note itself.
    why: !raises
      ? null
      : !(weekBp > 0 && order.ends_on)
        ? "The work order has no delay terms"
        : order.ends_on >= today(g.deps)
          ? "The work order has not passed its end date"
          : null,
  };
}
// A draft in plain words, from the facts of the record only. The project has no
// register of letters yet: it is numbered and sent outside the application.
export function letterOf(g, view) {
  const at = (v) =>
      new Date(v).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Kolkata",
      }),
    project = g.s.one(
      "SELECT name,client FROM proj_projects WHERE company_id=? AND code=?",
      g.s.c,
      g.projectId,
    ),
    work = view.works
      .map((w) => [w.title, w.code].filter(Boolean).join(" · "))
      .join("; ");
  return {
    to: view.partyName || project.client,
    project: project.name,
    on: today(g.deps),
    reference: view.reference,
    subject: "Work stopped: " + view.title,
    paragraphs: [
      `Work${view.location ? " at " + view.location : ""} stopped on ${at(view.from)}. Reason: ${view.title}.`,
      view.detail,
      work && "Work affected: " + work + ".",
      view.drawings.length
        ? "Drawings: " +
          view.drawings.map((d) => d.drawingNo + " Rev " + d.revision).join(", ") +
          "."
        : null,
      view.to
        ? `Work started again on ${at(view.to)}. Days lost: ${dayCount(view.daysMilli)}, of these ${dayCount(view.workingMilli)} working days.`
        : `The work has not started again. Days lost up to ${fullDate(today(g.deps))}: ${dayCount(view.daysMilli)}, of these ${dayCount(view.workingMilli)} working days.`,
      view.to
        ? "Please record these days for the extension of time under the contract."
        : "Please remove the hindrance and record these days for the extension of time under the contract.",
    ].filter(Boolean),
  };
}
