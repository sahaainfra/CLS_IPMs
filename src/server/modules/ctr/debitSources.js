// Quality and safety records whose cost comes back from the subcontractor. The
// server makes the draft; the Quantity Surveyor sends it.
import { defineEvent, on } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import {
  debitFlag as flag,
  debitKinds,
  debitMake as make,
  debitView,
  safetyOption,
} from "../../../shared/debitNotes.js";
import {
  ncrOrder,
  notes,
  partnerOrder,
  penaltyOf,
  workOut,
} from "./debitWorking.js";
import { draft, entry } from "./debitNotes.js";
import { ctrOption } from "./values.js";
import { party } from "./workOrders.js";
const tables = { NCR: "qa_ncrs", SAFETY: "hse_observations", INCIDENT: "hse_incidents" };
defineEvent("qa.ncr.backcharge", { module: "qa", fields: ["projectId", "docNo"] });
defineEvent("hse.observation.raised", {
  module: "hse",
  fields: ["projectId", "docNo"],
});
defineEvent("hse.penalty.approved", {
  module: "hse",
  fields: ["projectId", "docNo"],
});
defineEvent("hse.incident.backcharge", {
  module: "hse",
  fields: ["projectId", "docNo"],
});
export const liveNote = (s, type, id) =>
  s.one(
    "SELECT * FROM ctr_debit_notes WHERE company_id=? AND source_type=? AND source_id=? AND state<>'CANCELLED' AND deleted_at IS NULL",
    s.c,
    type,
    id,
  );
function scope(deps, actor, projectId, orderOf) {
  if (!isEnabled(deps.db, flag, deps.config.mode, actor.companyId)) return null;
  const base = store(deps, actor),
    // The draft is the Quantity Surveyor's to send.
    qs = base.person(base.role("QS", projectId)?.id),
    who = qs && can(qs, make, { projectId }) ? qs : actor;
  if (!can(who, make, { projectId })) return null;
  const s = store(deps, who),
    g = { deps, actor: who, s, projectId, day: today(deps) },
    o = orderOf(g);
  if (!o || !["APPROVED", "ISSUED"].includes(o.state)) return null;
  return { ...g, o, firm: party(g, o.subcontractor_id) };
}
const count = (s, id) =>
  s.one(
    "SELECT count(*) n FROM ctr_debit_notes WHERE company_id=? AND source_id=?",
    s.c,
    id,
  ).n;
function fromNcr(p, actor, deps) {
  const n = store(deps, actor).find(tables.NCR, p.id || "");
  if (!n || n.backcharge_status !== "PENDING") return;
  const g = scope(deps, actor, n.project_id, (x) => ncrOrder(x, n));
  if (!g) return;
  const working = { ncrId: n.id },
    old = liveNote(g.s, "NCR", n.id);
  if (!old) {
    const debit_note_id = draft(
      g,
      {
        kind: "NCR_REWORK",
        words: n.defect + " · " + n.location,
        costCode: debitKinds.NCR_REWORK.costCode,
        working,
      },
      "ncr-" + n.id + "-" + count(g.s, n.id),
    );
    g.s.save(tables.NCR, { debit_note_id }, g.s.find(tables.NCR, n.id));
    return;
  }
  if (old.state !== "DRAFT") return;
  const own = { ...g, note: old },
    next = workOut(own, "NCR_REWORK", working, old.day);
  if (next.amount !== old.amount_paise)
    g.s.save(
      notes,
      {
        amount_paise: next.amount,
        asked_paise: next.amount,
        detail: JSON.stringify({ ...JSON.parse(old.detail), ...next.detail }),
        history: entry(own, "Changed", "Cost of the NCR"),
      },
      old,
    );
}
on("qa.ncr.backcharge", fromNcr);
function fromObservation(p, actor, deps) {
  const r = store(deps, actor).find(tables.SAFETY, p.id || "");
  if (!r?.responsible_id || r.recovery_status === "POSTED") return;
  const g = scope(deps, actor, r.project_id, (x) => {
    // The order of the record, and the newest one of the party where that is over.
    const own = r.work_order_id && x.s.find("ctr_work_orders", r.work_order_id);
    return ["APPROVED", "ISSUED"].includes(own?.state) ? own : partnerOrder(x, r.responsible_id);
  });
  if (
    !g ||
    !ctrOption(g.s, g.projectId, safetyOption) ||
    !(penaltyOf(g.o, r).amountPaise > 0) ||
    liveNote(g.s, "SAFETY", r.id)
  )
    return;
  draft(
    g,
    {
      kind: "SAFETY_PENALTY",
      day: r.day,
      words: (r.finding + " · " + r.location).slice(0, 500),
      // The part of the work of the record, when the order has it.
      ...(r.wbs_code &&
        g.s.one(
          "SELECT 1 FROM ctr_work_order_items WHERE company_id=? AND work_order_id=? AND wbs_code=? AND deleted_at IS NULL",
          g.s.c,
          g.o.id,
          r.wbs_code,
        ) && { wbs: r.wbs_code }),
      working: { observationId: r.id },
    },
    "safety-" + r.id + "-" + count(g.s, r.id),
  );
}
on("hse.observation.raised", fromObservation);
// The penalty that the approval steps of Safety agreed to.
on("hse.penalty.approved", fromObservation);
// The cost of an incident that the Project Manager charges back (ERP-123).
function fromIncident(p, actor, deps) {
  const r = store(deps, actor).find(tables.INCIDENT, p.id || "");
  if (!r || r.backcharge_state !== "APPROVED") return;
  const g = scope(deps, actor, r.project_id, (x) =>
    r.work_order_id
      ? x.s.find("ctr_work_orders", r.work_order_id)
      : partnerOrder(x, x.s.find("ctr_subcontractors", r.subcontractor_id || "")?.partner_id),
  );
  if (!g || liveNote(g.s, "INCIDENT", r.id)) return;
  draft(
    g,
    {
      kind: "OTHER",
      words: (r.reference + " · " + r.words).slice(0, 500),
      working: { incidentId: r.id, amountPaise: r.backcharge_paise, reason: r.backcharge_clause },
    },
    "incident-" + r.id + "-" + count(g.s, r.id),
  );
}
on("hse.incident.backcharge", fromIncident);
const fields = (type, status, reason) =>
  type === "INCIDENT"
    ? { backcharge_state: status === "POSTED" ? "RECOVERED" : "APPROVED" }
    :
  type === "NCR"
    ? { backcharge_status: status, backcharge_reason: reason }
    : { recovery_status: status, recovery_reason: reason };
function mark(s, note, status, reason) {
  const table = tables[note.source_type],
    row = table && s.find(table, note.source_id);
  if (row) s.save(table, fields(note.source_type, status, reason), row);
}
// A cancelled note gives the record back, with the reason.
export const releaseSource = (g, reason) =>
  mark(g.s, g.note, "PENDING", reason || null);
// The bill with the note is approved: the record is recovered, once.
export const settleSource = (s, note) => mark(s, note, "POSTED", null);
// The photos of a record are open to its own readers, and to the readers of
// the debit note that was made from it.
export const sourceFiles =
  (deps, type, right, makers) =>
  (actor, id) => {
    const s = store(deps, actor),
      row = s.find(tables[type], id);
    if (!row) return null;
    const projectId = row.project_id;
    return {
      projectId,
      canView:
        can(actor, right, { projectId }) ||
        (can(actor, debitView, { projectId }) &&
          !!s.one(
            "SELECT 1 FROM ctr_debit_notes WHERE company_id=? AND source_type=? AND (source_id=? OR source_id IN (SELECT id FROM hse_observations WHERE origin_id=?)) AND deleted_at IS NULL",
            s.c,
            type,
            id,
            id,
          )),
      canAttach: actor.roles.some(
        (r) =>
          makers.includes(r.code) && (!r.projectId || r.projectId === projectId),
      ),
      canRemove: false,
      attachmentKinds: ["PHOTO"],
    };
  };
export function openCost(s, type, id) {
  const note = liveNote(s, type, id);
  check(
    !note || note.state === "DRAFT",
    409,
    "The cost is already on " + note?.reference,
  );
}
