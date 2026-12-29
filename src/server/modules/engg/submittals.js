// Design submittals of EPC work: one row for each drawing that our designer
// gives, and one stage row for every step it takes, cycle by cycle.
//
// `stage` says where it is now. A step is recorded with recordStage:
//   FROM_DESIGNER    it came from the designer (a new cycle); our check starts
//   OUR_CHECK        our check is done: A accepts, C gives it back
//   PROOF_CHECK      it went to the proof consultant
//   VETTED           their answer: A or B, or C or D gives it back
//   WITH_CLIENT      it went to the client
//   CLIENT_APPROVED  their answer: A or B, or C or D gives it back
//   IFC              set by the approval for construction in issue.js
import { emit } from "../../platform/events/index.js";
import {
  disciplines,
  passes,
  responses,
  stageDays,
  submittalCreate,
  submittalFlag as flag,
  submittalRecord,
  submittalStages,
} from "../../../shared/engg.js";
import { check } from "../eng/validators.js";
import { atomic, offset, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import {
  dayOf,
  enggScope,
  listOf,
  nextNumber,
  partnerName,
  partnerOf,
  recordScope,
  revisions,
  revisionsOf,
  textOf,
} from "./service.js";
import { setClientResponse } from "./transmittals.js";
export const submittals = "engg_design_submittals";
const stages = "engg_dsp_stages",
  deliverables = "engg_deliverables";
export const switchedOn = (g) =>
  check(
    optionOf(g.s, g.projectId, "engg.opt.design_submittals"),
    404,
    "Design submittals are not enabled",
  );
export const submittalOf = (g, revisionId) =>
  g.s.one(
    "SELECT * FROM engg_design_submittals WHERE company_id=? AND revision_id=? AND deleted_at IS NULL",
    g.s.c,
    revisionId,
  );
export const stagesOf = (g, id) =>
  g.s.all(
    "SELECT * FROM engg_dsp_stages WHERE company_id=? AND submittal_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    id,
  );
// With whom a submittal is now: the designer, the proof consultant, the client,
// or null while it is with our own team.
export function withWhom(g, d) {
  if (d.stage === "FROM_DESIGNER") return partnerName(g.s, d.designer_id);
  if (d.stage === "PROOF_CHECK") return partnerName(g.s, d.proof_id);
  if (d.stage === "WITH_CLIENT") return stagesOf(g, d.id).at(-1)?.party ?? null;
  return null;
}
// ---------- what the designers still have to give ----------
export function addDeliverable(deps, actor, b) {
  const g = enggScope(deps, actor, b?.projectId, submittalCreate, flag),
    designer = partnerOf(g, b.designerId, "Choose the designer", "Consultant");
  switchedOn(g);
  const code = textOf(b.code, "Check the drawing number", {
    needed: true,
    most: 60,
  });
  check(Object.hasOwn(disciplines, b.discipline), 422, "Choose a discipline");
  check(
    !g.s.one(
      "SELECT 1 FROM engg_deliverables WHERE company_id=? AND project_id=? AND code=?",
      g.s.c,
      g.projectId,
      code,
    ),
    409,
    "This drawing is already planned",
  );
  return g.s.save(deliverables, {
    project_id: g.projectId,
    code,
    title: textOf(b.title, "Check the title", { needed: true }),
    discipline: b.discipline,
    package: textOf(b.package, "Check the package"),
    designer_id: designer?.id ?? null,
    planned_ifr: dayOf(b.plannedIfr, "Check the date"),
    planned_ifa: dayOf(b.plannedIfa, "Check the date"),
    planned_ifc: dayOf(b.plannedIfc, "Check the date"),
    hold_reason: textOf(b.holdReason, "The reason is too long", { most: 500 }),
  });
}
// ---------- a submittal ----------
// The first cycle of a revision counts the revisions of the drawing before it:
// Rev 1 was cycle 1, so Rev 2 starts with cycle 2.
export function createSubmittal(deps, r, key) {
  const { actor, body: b } = r,
    g = enggScope(deps, actor, b?.projectId, submittalCreate, flag);
  switchedOn(g);
  const revision = b.revisionId ? g.s.find(revisions, b.revisionId) : null,
    planned = b.deliverableId ? g.s.find(deliverables, b.deliverableId) : null,
    waits = b.waitsForId ? g.s.find("engg_rfis", b.waitsForId) : null,
    designer = partnerOf(g, b.designerId, "Choose the designer", "Consultant"),
    proof = partnerOf(g, b.proofId, "Choose the proof consultant", "Consultant");
  check(
    [revision, planned].filter((x) => x?.project_id === g.projectId).length === 1,
    422,
    "Choose the drawing",
  );
  check(designer, 422, "Choose the designer");
  check(!b.waitsForId || waits?.project_id === g.projectId, 422, "Choose the query");
  check(
    !revision || !submittalOf(g, revision.id),
    409,
    "This revision already has its submittal",
  );
  check(
    Object.keys(b.planned ?? {}).every((x) => Object.hasOwn(submittalStages, x)),
    422,
    "Check the planned date",
  );
  const plan = Object.fromEntries(
    Object.entries(b.planned ?? {}).map(([stage, day]) => [
      stage,
      dayOf(day, "Check the planned date", { needed: true }),
    ]),
  );
  return atomic(deps.db, () => {
    const id = g.s.save(submittals, {
      project_id: g.projectId,
      reference: nextNumber(g, "ENGG_DSP", key),
      deliverable_id: planned?.id ?? null,
      drawing_id: revision?.drawing_id ?? planned?.drawing_id ?? null,
      revision_id: revision?.id ?? null,
      package: textOf(b.package, "Check the package"),
      discipline: b.discipline ?? planned?.discipline ?? null,
      designer_id: designer.id,
      proof_id: proof?.id ?? null,
      stage: "FROM_DESIGNER",
      cycle: revision
        ? revisionsOf(g, revision.drawing_id).filter(
            (x) => x.sequence < revision.sequence,
          ).length
        : 0,
      due_on: plan.FROM_DESIGNER ?? null,
      planned: JSON.stringify(plan),
      waits_for_id: waits?.id ?? null,
    });
    if (revision)
      step({ ...g, d: g.s.find(submittals, id) }, { stage: "FROM_DESIGNER", on: b.on });
    return id;
  });
}
const proofChecked = (g, d) =>
  !!d.proof_id && optionOf(g.s, g.projectId, "engg.opt.proof_check");
const accepted = (row) => row?.stage === "OUR_CHECK" && passes(row.response_code);
// What must have happened just before each step.
const follows = {
  FROM_DESIGNER: (g, d) => d.stage === "FROM_DESIGNER",
  OUR_CHECK: (g, d, last) => d.stage === "OUR_CHECK" && !accepted(last),
  PROOF_CHECK: (g, d, last) => accepted(last) && proofChecked(g, d),
  VETTED: (g, d) => d.stage === "PROOF_CHECK",
  WITH_CLIENT: (g, d, last) =>
    d.stage === "VETTED" || (accepted(last) && !proofChecked(g, d)),
  CLIENT_APPROVED: (g, d) => d.stage === "WITH_CLIENT",
};
// Steps that carry an answer: they end the stage that was open.
const answers = ["OUR_CHECK", "VETTED", "CLIENT_APPROVED"];
export function recordStage(deps, r) {
  const { row: d, ...g } = recordScope(
    deps,
    r.actor,
    submittals,
    r.params.id,
    submittalRecord,
    flag,
  );
  switchedOn(g);
  return atomic(deps.db, () => step({ ...g, d }, r.body ?? {}));
}
function step(g, b) {
  const { d, s } = g,
    { stage } = b,
    all = stagesOf(g, d.id),
    last = all.at(-1),
    on = dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
    note = textOf(b.note, "The note is too long", { most: 1000 }),
    comments = listOf(b.comments, "Write the comment");
  check(d.revision_id, 422, "Add the drawing to the register first");
  check(
    Object.hasOwn(follows, stage) && follows[stage](g, d, last),
    422,
    "This step does not come next",
  );
  check(
    stage !== "OUR_CHECK" ||
      g.actor.roles.some(
        (x) =>
          x.code === "DESIGN" && (!x.projectId || x.projectId === g.projectId),
      ),
    403,
    "The Design Coordinator checks the design",
  );
  check(!last || on >= last.entered_on, 422, "This step is before the last one");
  const letter =
    b.transmittalId && s.find("engg_transmittals", b.transmittalId);
  check(
    !b.transmittalId || letter?.project_id === g.projectId,
    422,
    "Choose the transmittal",
  );
  let cycle = d.cycle,
    position = all.length;
  const enter = (name, more = {}) =>
    s.save(stages, {
      project_id: g.projectId,
      submittal_id: d.id,
      cycle,
      position: ++position,
      stage: name,
      entered_on: on,
      ...more,
    });
  const now = (name, more = {}) =>
    s.save(
      submittals,
      {
        stage: name,
        cycle,
        since_on: on,
        due_on: stageDays[name] ? offset(on, stageDays[name]) : null,
        ...more,
      },
      s.find(submittals, d.id),
    );
  if (answers.includes(stage)) {
    const code = b.responseCode;
    check(Object.hasOwn(responses, code), 422, "Choose the answer");
    s.save(
      stages,
      {
        left_on: on,
        response_code: code,
        person_id: stage === "OUR_CHECK" ? g.actor.userId : null,
        comment_count: comments.length,
        ...(note && { note }),
      },
      last,
    );
    comment(g, last, comments, on);
    if (stage === "CLIENT_APPROVED")
      setClientResponse(g, s.find(revisions, d.revision_id), { code, on, note });
    if (!passes(code)) {
      check(comments.length || note, 422, "Give the comments");
      now("FROM_DESIGNER");
    } else if (stage === "OUR_CHECK") {
      // It stays with our team until it is sent on.
      now("OUR_CHECK", { due_on: null });
    } else {
      enter(stage, { response_code: code });
      now(stage);
      // A submittal that is entered after its drawing went to the site.
      if (stage === "CLIENT_APPROVED") markIssued(g, s.find(revisions, d.revision_id));
    }
  } else {
    if (last && !last.left_on) s.save(stages, { left_on: on }, last);
    if (stage === "FROM_DESIGNER") {
      cycle++;
      reply(g, listOf(b.answers, "Write the answer"), on);
      enter(stage, {
        left_on: on,
        party: partnerName(s, d.designer_id),
        transmittal_id: letter?.id ?? null,
        note,
      });
      enter("OUR_CHECK");
      now("OUR_CHECK");
    } else {
      const party =
        stage === "PROOF_CHECK"
          ? partnerName(s, d.proof_id)
          : textOf(b.party ?? letter?.party_name, "Name the client", {
              needed: true,
            });
      enter(stage, { party, transmittal_id: letter?.id ?? null, note });
      now(stage, b.dueOn ? { due_on: dayOf(b.dueOn, "Check the due date") } : {});
    }
  }
  tell(g, d.id, on, b.responseCode ?? null);
  return d.id;
}
function tell(g, id, on, responseCode) {
  const d = g.s.find(submittals, id);
  emit(g.deps, g.actor, "engg.dsp.stage_changed", {
    projectId: g.projectId,
    docId: d.id,
    docNo: d.reference,
    stage: d.stage,
    cycle: d.cycle,
    on,
    responseCode,
  });
}
// The approval for construction of the revision ends its submittal.
export function markIssued(g, revision) {
  const d = submittalOf(g, revision.id);
  if (d?.stage !== "CLIENT_APPROVED" || !revision.issued_at) return;
  const all = stagesOf(g, d.id),
    on = today({ clock: () => Date.parse(revision.issued_at) });
  g.s.save(stages, { left_on: on }, all.at(-1));
  g.s.save(stages, {
    project_id: g.projectId,
    submittal_id: d.id,
    cycle: d.cycle,
    position: all.length + 1,
    stage: "IFC",
    entered_on: on,
  });
  g.s.save(submittals, { stage: "IFC", since_on: on, due_on: null }, d);
  tell(g, d.id, on, null);
}
// ---------- the comment sheet ----------
// comments: [{ text, answer?, closed? }]
function comment(g, stage, list, on) {
  const first = commentsOf(g, g.d.revision_id).length;
  list.forEach((c, n) =>
    g.s.save("engg_crs", {
      project_id: g.projectId,
      revision_id: g.d.revision_id,
      stage_id: stage.id,
      position: first + n + 1,
      party: stage.party ?? g.actor.name,
      comment: textOf(c?.text, "Write the comment", { needed: true, most: 2000 }),
      answer: textOf(c.answer, "The answer is too long", { most: 2000 }),
      answered_on: c.answer ? on : null,
      state: c.closed ? "CLOSED" : c.answer ? "RESPONDED" : "OPEN",
      closed_on: c.closed ? on : null,
    }),
  );
}
export const commentsOf = (g, revisionId) =>
  g.s.all(
    "SELECT * FROM engg_crs WHERE company_id=? AND revision_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    revisionId,
  );
// The answers of the designer come back with the drawing. answers: texts in the
// order of the open comments.
function reply(g, list, on) {
  const open = commentsOf(g, g.d.revision_id).filter((c) => c.state === "OPEN");
  check(list.length <= open.length, 422, "There are more answers than comments");
  list.forEach((text, n) =>
    g.s.save(
      "engg_crs",
      {
        answer: textOf(text, "Write the answer", { needed: true, most: 2000 }),
        answered_on: on,
        state: "RESPONDED",
      },
      open[n],
    ),
  );
}
// ERP-086 adds the list, the page, the pipeline and the days of each stage here.
export const routes = [];
