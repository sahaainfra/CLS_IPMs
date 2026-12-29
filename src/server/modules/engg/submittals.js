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
//
// No step is a date alone. What comes or goes names its transmittal, and an
// answer is the answer on that transmittal, so both always say the same.
import { emit } from "../../platform/events/index.js";
import {
  disciplines,
  passes,
  responses,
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
  drawings,
  enggScope,
  listOf,
  named,
  nextNumber,
  partnerName,
  partnerOf,
  recordScope,
  revisions,
  revisionsOf,
  textOf,
} from "./service.js";
import {
  createTransmittal,
  itemsOf,
  recordResponse,
  sendTransmittal,
  setClientResponse,
} from "./transmittals.js";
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
// The planned day of each stage: the dates of the designer's list, and over them
// the dates that this submittal has of its own.
export function planOf(planned, listed) {
  const plan = {
    FROM_DESIGNER: listed?.planned_ifr,
    WITH_CLIENT: listed?.planned_ifa,
    IFC: listed?.planned_ifc,
    ...JSON.parse(planned),
  };
  return Object.fromEntries(
    Object.keys(submittalStages)
      .filter((stage) => plan[stage])
      .map((stage) => [stage, plan[stage]]),
  );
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
const cyclesBefore = (g, revision) =>
  revisionsOf(g, revision.drawing_id).filter((x) => x.sequence < revision.sequence)
    .length;
// The body names a revision with the letter it came with, or a planned drawing
// that has not come yet.
export function createSubmittal(deps, r, key) {
  const { actor, body: b = {} } = r,
    g = enggScope(deps, actor, b.projectId, submittalCreate, flag);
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
  check(
    proof || !optionOf(g.s, g.projectId, "engg.opt.proof_check"),
    422,
    "Choose the proof consultant",
  );
  check(
    proof?.id !== designer.id,
    422,
    "The designer cannot check the own design",
  );
  check(!b.waitsForId || waits?.project_id === g.projectId, 422, "Choose the query");
  if (revision) isFree(g, revision);
  check(
    !planned ||
      !g.s.one(
        "SELECT 1 FROM engg_design_submittals WHERE company_id=? AND deliverable_id=? AND deleted_at IS NULL",
        g.s.c,
        planned.id,
      ),
    409,
    "This drawing already has its submittal",
  );
  const own = b.planned ?? {};
  check(
    typeof own === "object" &&
      Object.keys(own).every((x) => Object.hasOwn(submittalStages, x)),
    422,
    "Check the planned date",
  );
  const dates = Object.fromEntries(
      Object.entries(own).map(([stage, day]) => [
        stage,
        dayOf(day, "Check the planned date", { needed: true }),
      ]),
    ),
    plan = planOf(JSON.stringify(dates), planned);
  return atomic(deps.db, () => {
    const id = g.s.save(submittals, {
      project_id: g.projectId,
      reference: nextNumber(g, "ENGG_DSP", key),
      deliverable_id: planned?.id ?? null,
      drawing_id: revision?.drawing_id ?? planned?.drawing_id ?? null,
      revision_id: revision?.id ?? null,
      package: textOf(b.package ?? planned?.package, "Check the package"),
      discipline:
        planned?.discipline ?? g.s.find(drawings, revision.drawing_id).discipline,
      designer_id: designer.id,
      proof_id: proof?.id ?? null,
      stage: "FROM_DESIGNER",
      cycle: revision ? cyclesBefore(g, revision) : 0,
      due_on: plan.FROM_DESIGNER ?? null,
      planned: JSON.stringify(dates),
      waits_for_id: waits?.id ?? null,
    });
    if (revision)
      step(
        { ...g, d: g.s.find(submittals, id) },
        { stage: "FROM_DESIGNER", transmittalId: b.transmittalId, letter: b.letter, note: b.note },
        key,
      );
    return id;
  });
}
// One revision goes through one submittal, also when that has moved on to a
// newer revision since.
function isFree(g, revision) {
  check(revision.state !== "WITHDRAWN", 422, "Withdrawn");
  check(
    !submittalOf(g, revision.id) &&
      !g.s.one(
        "SELECT 1 FROM engg_dsp_stages WHERE company_id=? AND revision_id=? AND deleted_at IS NULL",
        g.s.c,
        revision.id,
      ),
    409,
    "This revision already has its submittal",
  );
}
const proofChecked = (g) => optionOf(g.s, g.projectId, "engg.opt.proof_check");
const accepted = (row) => row?.stage === "OUR_CHECK" && passes(row.response_code);
// What must have happened just before each step.
const follows = {
  FROM_DESIGNER: (g, d) => d.stage === "FROM_DESIGNER",
  OUR_CHECK: (g, d, last) => d.stage === "OUR_CHECK" && !accepted(last),
  PROOF_CHECK: (g, d, last) => accepted(last) && proofChecked(g),
  VETTED: (g, d) => d.stage === "PROOF_CHECK",
  WITH_CLIENT: (g, d, last) =>
    d.stage === "VETTED" || (accepted(last) && !proofChecked(g)),
  CLIENT_APPROVED: (g, d) => d.stage === "WITH_CLIENT",
};
// The step that comes next, or null when only the approval for construction is
// left.
export const nextStage = (g, d, last) =>
  Object.keys(follows).find((stage) => follows[stage](g, d, last)) ?? null;
// Steps that carry an answer: they end the stage that was open.
const answers = ["OUR_CHECK", "VETTED", "CLIENT_APPROVED"];
export const isDesignCoordinator = (g) =>
  g.actor.roles.some(
    (x) => x.code === "DESIGN" && (!x.projectId || x.projectId === g.projectId),
  );
// ---------- the letters ----------
// The transmittals that can carry a step and were not used for one before.
const belongs = {
  FROM_DESIGNER: (t, d) => t.direction === "IN" && t.partner_id === d.designer_id,
  PROOF_CHECK: (t, d) =>
    t.direction === "OUT" && !!d.proof_id && t.partner_id === d.proof_id,
  WITH_CLIENT: (t, d) =>
    t.direction === "OUT" &&
    ["CLIENT", "CONSULTANT"].includes(t.party_kind) &&
    (!t.partner_id || ![d.designer_id, d.proof_id].includes(t.partner_id)),
};
export const needsLetter = (stage) => Object.hasOwn(belongs, stage ?? "");
export const lettersOf = (g, d, stage, revisionId) =>
  g.s
    .all(
      `SELECT t.* FROM engg_transmittals t JOIN engg_transmittal_items i ON i.transmittal_id=t.id AND i.deleted_at IS NULL
       WHERE t.company_id=? AND t.project_id=? AND i.revision_id=? AND t.state<>'WITHDRAWN' AND (t.direction='IN' OR t.purpose='APPROVAL') AND t.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM engg_dsp_stages x WHERE x.submittal_id=? AND x.transmittal_id=t.id AND x.deleted_at IS NULL)
       ORDER BY t.sent_on DESC,t.reference DESC`,
      g.s.c,
      g.projectId,
      revisionId,
      d.id,
    )
    .filter((t) => belongs[stage](t, d));
export const isOut = (t) => ["RECEIVED", "SENT", "ANSWERED"].includes(t.state);
// The letter of a step: the one that is named, or for a drawing that came just
// now a new one.
function letterOf(g, { stage, revision, transmittalId, letter }, key) {
  if (!transmittalId && letter && stage === "FROM_DESIGNER")
    transmittalId = createTransmittal(
      g.deps,
      g.actor,
      {
        projectId: g.projectId,
        direction: "IN",
        purpose: "APPROVAL",
        partyKind: "CONSULTANT",
        partnerId: g.d.designer_id,
        contact: letter.contact,
        subject: letter.subject || revisionTitle(g, revision) + " from the designer",
        revisionIds: [revision.id],
        on: letter.on,
      },
      key && key + "-letter",
    );
  check(transmittalId, 422, "Choose the transmittal of this step");
  const found = lettersOf(g, g.d, stage, revision.id).find(
    (t) => t.id === transmittalId,
  );
  check(found, 422, "Choose the transmittal of this step");
  check(isOut(found), 409, "The transmittal waits for the Design Coordinator");
  return found;
}
export const revisionTitle = (g, revision) =>
  named(g.s.find(drawings, revision.drawing_id), revision);
// The client of the project, as the last letter named them.
export const clientName = (g) =>
  g.s.one(
    "SELECT party_name AS name FROM engg_transmittals WHERE company_id=? AND project_id=? AND party_kind='CLIENT' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    g.s.c,
    g.projectId,
  )?.name ??
  g.s.one(
    "SELECT client AS name FROM proj_projects WHERE company_id=? AND code=?",
    g.s.c,
    g.projectId,
  ).name;
// The covering letter to the proof consultant or the client. It goes out when
// the Design Coordinator agrees, like every transmittal for approval.
export function prepareLetter(deps, r, key) {
  const { row: d, ...g } = recordScope(
      deps,
      r.actor,
      submittals,
      r.params.id,
      submittalRecord,
      flag,
    ),
    b = r.body ?? {},
    stage = nextStage(g, d, stagesOf(g, d.id).at(-1)),
    proof = stage === "PROOF_CHECK";
  switchedOn(g);
  check(proof || stage === "WITH_CLIENT", 422, "This step does not come next");
  // A submittal from before the proof check was switched on has no consultant.
  const consultant =
    proof &&
    partnerOf(g, d.proof_id ?? b.proofId, "Choose the proof consultant", "Consultant");
  check(!proof || consultant, 422, "Choose the proof consultant");
  check(consultant?.id !== d.designer_id, 422, "The designer cannot check the own design");
  return atomic(deps.db, () => {
    if (proof && !d.proof_id) {
      g.s.save(submittals, { proof_id: consultant.id }, d);
      d.proof_id = consultant.id;
    }
    const made = lettersOf(g, d, stage, d.revision_id)[0];
    check(!made || made.state === "DRAFT", 409, "The transmittal is already there");
    const revision = g.s.find(revisions, d.revision_id),
      id =
        made?.id ??
        createTransmittal(
          deps,
          r.actor,
          {
            projectId: g.projectId,
            direction: "OUT",
            purpose: "APPROVAL",
            partyKind: proof ? "CONSULTANT" : "CLIENT",
            partnerId: consultant?.id,
            partyName: proof ? consultant.name : b.partyName || clientName(g),
            contact: b.contact,
            subject:
              b.subject ||
              revisionTitle(g, revision) + (proof ? " for proof check" : " for approval"),
            revisionIds: [revision.id],
            dueOn: b.dueOn || offset(g.day, allowedDays(g, stage)),
          },
          key,
        );
    sendTransmittal(deps, { actor: r.actor, params: { id }, body: {} }, key && key + "-send");
    return id;
  });
}
// ---------- the steps ----------
export const allowedDays = (g, stage) =>
  optionOf(g.s, g.projectId, "engg.dsp_sla_days")[stage] ?? null;
export function recordStage(deps, r, key) {
  const { row: d, ...g } = recordScope(
    deps,
    r.actor,
    submittals,
    r.params.id,
    submittalRecord,
    flag,
  );
  switchedOn(g);
  return atomic(deps.db, () => step({ ...g, d }, r.body ?? {}, key));
}
function step(g, b, key) {
  const { d, s } = g,
    { stage } = b,
    all = stagesOf(g, d.id),
    last = all.at(-1),
    comments = listOf(b.comments, "Write the comment"),
    back = stage === "FROM_DESIGNER",
    // The designer may answer with a new revision, or give the first one of a
    // drawing that was only planned.
    revision = s.find(revisions, (back && b.revisionId) || d.revision_id);
  let note = textOf(b.note, "The note is too long", { most: 1000 });
  check(
    Object.hasOwn(follows, stage) && follows[stage](g, d, last),
    422,
    "This step does not come next",
  );
  check(revision?.project_id === g.projectId, 422, "Add the drawing to the register first");
  if (revision.id !== d.revision_id) {
    check(
      !d.drawing_id || revision.drawing_id === d.drawing_id,
      422,
      "Choose a revision of this drawing",
    );
    isFree(g, revision);
  }
  check(!back || revision.file_id, 422, "Add this first: File of the drawing");
  check(
    stage !== "OUR_CHECK" || isDesignCoordinator(g),
    403,
    "The Design Coordinator checks the design",
  );
  let cycle = d.cycle,
    position = all.length;
  const plan = planOf(d.planned, d.deliverable_id && s.find(deliverables, d.deliverable_id)),
    letter =
      needsLetter(stage) && letterOf(g, { ...b, stage, revision }, key);
  const enter = (name, on, more = {}) =>
    s.save(stages, {
      project_id: g.projectId,
      submittal_id: d.id,
      revision_id: revision.id,
      cycle,
      position: ++position,
      stage: name,
      entered_on: on,
      ...more,
    });
  const now = (name, on, due_on, more = {}) =>
    s.save(
      submittals,
      { stage: name, cycle, since_on: on, due_on, ...more },
      s.find(submittals, d.id),
    );
  const dueOf = (name, on) => offset(on, allowedDays(g, name)),
    inOrder = (on) =>
      check(
        !last || on >= (last.left_on ?? last.entered_on),
        422,
        "This step is before the last one",
      );
  if (answers.includes(stage)) {
    let { responseCode: code, on } = b;
    if (stage !== "OUR_CHECK" && last.transmittal_id) {
      const given = answerOf(g, last, b, note, comments);
      ({ code, on } = given);
      note ??= given.note;
    }
    check(Object.hasOwn(responses, code), 422, "Choose the answer");
    on = dayOf(on ?? (stage === "OUR_CHECK" ? g.day : null), "Check the date", {
      needed: true,
      latest: g.day,
    });
    inOrder(on);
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
    if (passes(code)) closeAnswered(g, last.stage, on);
    comment(g, last, comments, on);
    if (stage === "CLIENT_APPROVED") {
      // The letter may have told the revision already: read it again. A drawing
      // that went to the site before its submittal was followed stays as it is.
      const told = s.find(revisions, revision.id);
      if (told.state === "DRAFT" || (told.state === "SUBMITTED" && !passes(code)))
        setClientResponse(g, told, { code, on, note });
    }
    if (!passes(code)) {
      check(comments.length || note, 422, "Give the comments");
      now("FROM_DESIGNER", on, null);
    } else {
      if (stage === "OUR_CHECK")
        // It stays with our team until it is sent on.
        now("OUR_CHECK", on, plan[proofChecked(g) ? "PROOF_CHECK" : "WITH_CLIENT"] ?? null);
      else {
        enter(stage, on, { response_code: code });
        now(stage, on, plan[stage === "VETTED" ? "WITH_CLIENT" : "IFC"] ?? null);
        // A submittal that is entered after its drawing went to the site.
        if (stage === "CLIENT_APPROVED") markIssued(g, s.find(revisions, revision.id));
      }
    }
    tell(g, d.id, on, code);
    return d.id;
  }
  // The day of the letter is the day of the step.
  const on = letter.sent_on;
  inOrder(on);
  if (last && !last.left_on) s.save(stages, { left_on: on }, last);
  reply(g, listOf(b.answers, "Write the answer"), on);
  if (back) {
    // The first revision of a planned drawing starts to count here.
    cycle = d.revision_id ? cycle + 1 : cyclesBefore(g, revision) + 1;
    const due = dueOf("OUR_CHECK", on);
    enter(stage, on, {
      left_on: on,
      party: partnerName(s, d.designer_id),
      transmittal_id: letter.id,
      note,
    });
    enter("OUR_CHECK", on, { due_on: due });
    now("OUR_CHECK", on, due, {
      revision_id: revision.id,
      drawing_id: revision.drawing_id,
    });
    const listed = d.deliverable_id && s.find(deliverables, d.deliverable_id);
    if (listed && !listed.drawing_id)
      s.save(deliverables, { drawing_id: revision.drawing_id }, listed);
  } else {
    const due = letter.due_on ?? dueOf(stage, on);
    enter(stage, on, {
      party: letter.party_name,
      transmittal_id: letter.id,
      due_on: due,
      note,
    });
    now(stage, on, due);
  }
  tell(g, d.id, on, null);
  return d.id;
}
// What the proof consultant or the client said: the answer that stands on the
// letter, or a new one that is written there.
function answerOf(g, last, b, note, comments) {
  const read = () =>
    itemsOf(g, last.transmittal_id).find((x) => x.revision_id === last.revision_id);
  let item = read();
  // Written here, the comments keep their own lines. The letter has them as one.
  const written = !item?.response_code;
  if (written) {
    check(passes(b.responseCode) || note || comments.length, 422, "Give the comments");
    recordResponse(g.deps, {
      actor: g.actor,
      params: { id: last.transmittal_id },
      body: {
        revisionId: last.revision_id,
        code: b.responseCode,
        on: b.on,
        by: b.by ?? last.party,
        note: note ?? (comments.map((c) => c?.text).join("; ").slice(0, 1000) || null),
        fileId: b.fileId,
      },
    });
    item = read();
  }
  check(
    !b.responseCode || b.responseCode === item.response_code,
    409,
    "The transmittal has another answer",
  );
  return { code: item.response_code, on: item.response_on, note: written ? null : item.response_note };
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
    on = today({ clock: () => Date.parse(revision.issued_at) }),
    last = all.at(-1);
  g.s.save(stages, { left_on: on > last.entered_on ? on : last.entered_on }, last);
  g.s.save(stages, {
    project_id: g.projectId,
    submittal_id: d.id,
    revision_id: revision.id,
    person_id: g.actor.userId,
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
const commentsOf = (g, revisionId) =>
  g.s.all(
    "SELECT * FROM engg_crs WHERE company_id=? AND revision_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    revisionId,
  );
// The comments of a submittal in the order they came, over all its revisions: one
// that Rev 0 left open is still open when Rev 1 comes.
export const remarksOf = (g, id) =>
  g.s.all(
    "SELECT c.* FROM engg_crs c JOIN engg_dsp_stages x ON x.id=c.stage_id WHERE c.company_id=? AND x.submittal_id=? AND c.deleted_at IS NULL ORDER BY x.position,c.position",
    g.s.c,
    id,
  );
// The answers of the designer come back with the drawing. answers: texts in the
// order of the open comments; an empty one leaves its comment open.
function reply(g, list, on) {
  const open = remarksOf(g, g.d.id).filter((c) => c.state === "OPEN");
  check(list.length <= open.length, 422, "There are more answers than comments");
  list.forEach((words, n) => {
    const answer = textOf(words, "The answer is too long", { most: 2000 });
    if (answer)
      g.s.save("engg_crs", { answer, answered_on: on, state: "RESPONDED" }, open[n]);
  });
}
// Who wrote the comments accepts the drawing now: the comments with an answer are
// closed, in every cycle of this submittal.
function closeAnswered(g, stage, on) {
  for (const c of g.s.all(
    "SELECT c.* FROM engg_crs c JOIN engg_dsp_stages x ON x.id=c.stage_id WHERE c.company_id=? AND x.submittal_id=? AND x.stage=? AND c.state='RESPONDED' AND c.deleted_at IS NULL",
    g.s.c,
    g.d.id,
    stage,
  ))
    g.s.save("engg_crs", { state: "CLOSED", closed_on: on }, c);
}
