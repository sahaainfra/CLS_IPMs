// What the pages of the design submittals read: the list, one submittal with its
// cycles, the pipeline, and what a new one can start from.
import {
  holders,
  passes,
  slaStages,
  submittalCreate,
  submittalFlag as flag,
  submittalRecord,
  submittalStages,
  submittalView,
  transmittalCreate,
} from "../../../shared/engg.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { offset, store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import { chosenProjects, enggScope, may, maySee, recordScope, revisions } from "./service.js";
import {
  allowedDays,
  clientName,
  createSubmittal,
  isDesignCoordinator,
  isOut,
  lettersOf,
  needsLetter,
  nextStage,
  planOf,
  prepareLetter,
  recordStage,
  remarksOf,
  revisionTitle,
  stagesOf,
  switchedOn,
} from "./submittals.js";
const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;
// ---------- the rows ----------
const from = `engg_design_submittals d
  LEFT JOIN engg_drawings w ON w.id=d.drawing_id
  LEFT JOIN engg_drawing_revisions r ON r.id=d.revision_id
  LEFT JOIN engg_deliverables l ON l.id=d.deliverable_id
  LEFT JOIN engg_rfis q ON q.id=d.waits_for_id
  LEFT JOIN mdm_catalog designer ON designer.id=d.designer_id
  LEFT JOIN mdm_catalog proof ON proof.id=d.proof_id
  LEFT JOIN iam_users u ON u.id=r.released_by`,
  columns = `d.*,w.drawing_no,w.title,r.revision,r.released_at,u.name AS released_name,l.code AS planned_no,l.title AS planned_title,l.planned_ifr,l.planned_ifa,l.planned_ifc,
  designer.name AS designer,proof.name AS proof,CASE WHEN q.state IN ('DRAFT','SUBMITTED','WITH_DESIGNER') THEN q.reference END AS held_by,
  (SELECT x.party FROM engg_dsp_stages x WHERE x.submittal_id=d.id AND x.stage='WITH_CLIENT' AND x.deleted_at IS NULL ORDER BY x.position DESC LIMIT 1) AS client`;
const holderOf = (stage) =>
  Object.keys(holders).find((k) => holders[k].includes(stage)) ?? null;
function shape(d, day) {
  const kind = holderOf(d.stage),
    // The designer is late for a drawing that has not come yet, too.
    late = d.stage !== "IFC" && !!d.due_on && day > d.due_on,
    waiting = kind === "DESIGNER";
  return {
    id: d.id,
    projectId: d.project_id,
    reference: d.reference,
    drawingNo: d.drawing_no ?? d.planned_no,
    title: d.title ?? d.planned_title,
    revision: d.revision ?? null,
    stage: d.stage,
    cycle: d.cycle,
    holder: kind,
    with: { CLIENT: d.client, PROOF: d.proof, DESIGNER: d.designer }[kind] ?? null,
    since: d.since_on,
    days: d.since_on && d.stage !== "IFC" ? daysBetween(d.since_on, day) : null,
    allowed:
      d.since_on && d.due_on && slaStages[d.stage]
        ? daysBetween(d.since_on, d.due_on)
        : null,
    dueOn: d.stage === "IFC" ? null : d.due_on,
    word: late ? "Late" : d.since_on && d.due_on && d.stage !== "IFC" ? "On time" : null,
    heldBy: waiting ? d.held_by : null,
    releasedBy: d.stage === "IFC" ? d.released_name : null,
    released: !!d.released_at,
  };
}
// The projects of a person that follow design submittals.
function scopes(deps, r, right = submittalView) {
  const { actor, query = {} } = r,
    projects = chosenProjects(deps, actor, query.projectId, right, flag),
    s = store(deps, actor),
    on = projects.filter((p) => optionOf(s, p.code, "engg.opt.design_submittals"));
  check(on.length, 404, "Design submittals are not enabled");
  return { s, day: today(deps), projects: on, codes: on.map((p) => p.code) };
}
const within = (codes) => "d.company_id=? AND d.project_id IN (" + codes.map(() => "?").join() + ") AND d.deleted_at IS NULL";
const lateSql = "d.stage<>'IFC' AND d.due_on<?";
const pageOf = (value, standard, most) => {
  const n = value === undefined ? standard : Number(value);
  check(Number.isSafeInteger(n) && n >= 0 && n <= most, 422, "Check the page");
  return n;
};
function listSubmittals(deps, r) {
  const { s, day, projects, codes } = scopes(deps, r),
    { stage, with: who, late } = r.query ?? {},
    limit = pageOf(r.query?.limit, 50, 200) || 50,
    start = pageOf(r.query?.offset, 0, 1e6),
    parts = [within(codes)],
    args = [s.c, ...codes];
  check(!stage || Object.hasOwn(submittalStages, stage), 422, "Choose a stage");
  check(!who || Object.hasOwn(holders, who), 422, "Choose with whom it is");
  if (stage) (parts.push("d.stage=?"), args.push(stage));
  if (who) {
    parts.push("d.stage IN (" + holders[who].map(() => "?").join() + ")");
    args.push(...holders[who]);
  }
  if (late === "true") (parts.push(lateSql), args.push(day));
  const where = parts.join(" AND ");
  return {
    projects,
    total: s.one("SELECT count(*) n FROM engg_design_submittals d WHERE " + where, ...args).n,
    offset: start,
    limit,
    canCreate: codes.some((projectId) => can(r.actor, submittalCreate, { projectId })),
    // What is still open first, in the order of the numbers.
    rows: s
      .all(
        `SELECT ${columns} FROM ${from} WHERE ${where} ORDER BY d.stage='IFC',CASE WHEN d.stage<>'IFC' THEN d.reference END,d.reference DESC LIMIT ? OFFSET ?`,
        ...args,
        limit,
        start,
      )
      .map((d) => shape(d, day)),
  };
}
// ---------- the pipeline ----------
// Counts per stage, who has what, and the days that each stage took so far.
export function pipeline(deps, r) {
  const { s, day, projects, codes } = scopes(deps, r),
    args = [s.c, ...codes],
    counts = Object.fromEntries(
      s
        .all(
          `SELECT d.stage,count(*) n FROM engg_design_submittals d WHERE ${within(codes)} GROUP BY d.stage`,
          ...args,
        )
        .map((x) => [x.stage, x.n]),
    ),
    took = Object.fromEntries(
      s
        .all(
          `SELECT x.stage,count(*) n,round(avg(julianday(x.left_on)-julianday(x.entered_on)),1) days
           FROM engg_dsp_stages x JOIN engg_design_submittals d ON d.id=x.submittal_id
           WHERE ${within(codes)} AND x.left_on IS NOT NULL AND x.deleted_at IS NULL GROUP BY x.stage`,
          ...args,
        )
        .map((x) => [x.stage, x]),
    );
  return {
    projects,
    stages: Object.entries(submittalStages).map(([stage, label]) => ({
      stage,
      label,
      count: counts[stage] ?? 0,
    })),
    holders: Object.fromEntries(
      Object.entries(holders).map(([who, list]) => [
        who,
        list.reduce((n, stage) => n + (counts[stage] ?? 0), 0),
      ]),
    ),
    late: s.one(
      `SELECT count(*) n FROM engg_design_submittals d WHERE ${within(codes)} AND ${lateSql}`,
      ...args,
      day,
    ).n,
    averages: Object.keys(slaStages).map((stage) => ({
      stage,
      days: took[stage]?.days ?? null,
      answers: took[stage]?.n ?? 0,
    })),
    pending: s
      .all(
        `SELECT ${columns} FROM ${from} WHERE ${within(codes)} AND d.stage<>'IFC' ORDER BY d.reference LIMIT 100`,
        ...args,
      )
      .map((d) => shape(d, day)),
  };
}
// ---------- one submittal ----------
function getSubmittal(deps, r) {
  const { row, ...g } = recordScope(
    deps,
    r.actor,
    "engg_design_submittals",
    r.params.id,
    submittalView,
    flag,
  );
  switchedOn(g);
  return record(g, row);
}
// A file that this person may open, or null.
function fileOf(g, id) {
  if (!id) return null;
  try {
    const f = files(g.deps).get(g.actor, id);
    return { id: f.id, name: f.name, url: f.downloadUrl };
  } catch (e) {
    if ([403, 404].includes(e.status)) return null;
    throw e;
  }
}
function record(g, d) {
  const { s, day } = g,
    row = s.one(`SELECT ${columns} FROM ${from} WHERE d.company_id=? AND d.id=?`, s.c, d.id),
    all = s.all(
      `SELECT x.*,r.revision,r.file_id,r.released_at,p.name AS person,m.name AS maker,t.reference AS transmittal,t.contact,i.id AS item_id
       FROM engg_dsp_stages x LEFT JOIN engg_drawing_revisions r ON r.id=x.revision_id
        LEFT JOIN iam_users p ON p.id=x.person_id LEFT JOIN iam_users m ON m.id=x.created_by
        LEFT JOIN engg_transmittals t ON t.id=x.transmittal_id
        LEFT JOIN engg_transmittal_items i ON i.transmittal_id=x.transmittal_id AND i.revision_id=x.revision_id AND i.deleted_at IS NULL
       WHERE x.company_id=? AND x.submittal_id=? AND x.deleted_at IS NULL ORDER BY x.position`,
      s.c,
      d.id,
    ),
    remarks = remarksOf(g, d.id),
    answers = s.all(
      `SELECT a.item_id,a.file_id FROM engg_transmittal_responses a JOIN engg_dsp_stages x ON x.submittal_id=? JOIN engg_transmittal_items i ON i.transmittal_id=x.transmittal_id AND i.revision_id=x.revision_id AND i.id=a.item_id
       WHERE a.company_id=? AND a.file_id IS NOT NULL AND a.deleted_at IS NULL ORDER BY a.created_at`,
      d.id,
      s.c,
    ),
    sees = (revisionId) => {
      const revision = revisionId && s.find(revisions, revisionId);
      return !!revision && maySee(g, revision);
    },
    seen = new Map([...new Set(all.map((x) => x.revision_id))].map((id) => [id, sees(id)])),
    stages = all.map((x) => ({
      id: x.id,
      cycle: x.cycle,
      stage: x.stage,
      revision: x.revision,
      on: x.entered_on,
      leftOn: x.left_on,
      dueOn: x.due_on,
      days: slaStages[x.stage] ? daysBetween(x.entered_on, x.left_on ?? day) : null,
      allowed: x.due_on ? daysBetween(x.entered_on, x.due_on) : null,
      party: x.party,
      person: x.person,
      recordedBy: x.maker,
      transmittal: x.transmittal,
      contact: x.contact,
      responseCode: x.response_code,
      returned: !!x.response_code && !passes(x.response_code),
      commentCount: x.comment_count,
      note: x.note,
      comments: remarks
        .filter((c) => c.stage_id === x.id)
        .map((c) => ({
          id: c.id,
          text: c.comment,
          answer: c.answer,
          answeredOn: c.answered_on,
          state: c.state,
        })),
      files: [
        x.stage === "FROM_DESIGNER" && seen.get(x.revision_id) && x.file_id,
        ...answers.filter((a) => a.item_id === x.item_id).map((a) => a.file_id),
      ]
        .filter(Boolean)
        .map((id) => fileOf(g, id))
        .filter(Boolean),
    })),
    plan = planOf(d.planned, row);
  return {
    ...shape(row, day),
    designer: row.designer,
    proof: row.proof,
    package: d.package,
    discipline: d.discipline,
    cycles: [...new Set(stages.map((x) => x.cycle))].map((cycle) => ({
      cycle,
      revision: stages.find((x) => x.cycle === cycle).revision,
      stages: stages.filter((x) => x.cycle === cycle),
    })),
    plan: Object.entries(plan).map(([stage, planned]) => {
      // The drawing came once. Every later stage counts when it is reached last.
      const reached = stages.filter((x) => x.stage === stage),
        actual = (stage === "FROM_DESIGNER" ? reached[0] : reached.at(-1))?.on ?? null,
        until = actual ?? (day > planned ? day : null);
      return { stage, planned, actual, delay: until ? daysBetween(planned, until) : null };
    }),
    next: next(g, d),
  };
}
// What the form of the next step needs, for the person who may record it.
function next(g, d) {
  if (!may(g, submittalRecord)) return null;
  const last = stagesOf(g, d.id).at(-1),
    stage = nextStage(g, d, last);
  if (!stage)
    return d.stage === "CLIENT_APPROVED" ? { stage: "IFC", mayRecord: false } : null;
  const open = remarksOf(g, d.id)
    .filter((c) => c.state === "OPEN")
    .map((c) => c.comment);
  const out = {
    stage,
    mayRecord: stage !== "OUR_CHECK" || isDesignCoordinator(g),
    since: last?.left_on ?? last?.entered_on ?? null,
  };
  if (["VETTED", "CLIENT_APPROVED"].includes(stage)) {
    // An answer that is on the letter already is only confirmed here.
    const item = g.s.one(
      "SELECT response_code AS code,response_on AS 'on',response_note AS note FROM engg_transmittal_items WHERE transmittal_id=? AND revision_id=? AND response_code IS NOT NULL AND deleted_at IS NULL",
      last.transmittal_id,
      last.revision_id,
    );
    return { ...out, party: last.party, transmittal: transmittalNo(g, last), given: item ?? null };
  }
  if (!needsLetter(stage)) return out;
  const letter = (t) => ({
    id: t.id,
    reference: t.reference,
    sentOn: t.sent_on,
    state: t.state,
    sentBack: t.sent_back,
  });
  if (stage === "FROM_DESIGNER") {
    const list = freeRevisions(g, d);
    return {
      ...out,
      comments: open,
      mayAdd: may(g, transmittalCreate),
      revisions: list.map((x) => ({
        ...x,
        letters: lettersOf(g, d, stage, x.id).filter(isOut).map(letter),
      })),
    };
  }
  const letters = lettersOf(g, d, stage, d.revision_id),
    proof = stage === "PROOF_CHECK";
  return {
    ...out,
    comments: open,
    letters: letters.filter(isOut).map(letter),
    waiting: letters.filter((t) => !isOut(t)).map(letter)[0] ?? null,
    mayAdd: may(g, transmittalCreate),
    needsProof: proof && !d.proof_id,
    consultants: proof && !d.proof_id ? consultants(g) : [],
    party: proof ? null : clientName(g),
    subject:
      revisionTitle(g, g.s.find(revisions, d.revision_id)) +
      (proof ? " for proof check" : " for approval"),
    dueOn: offset(g.day, allowedDays(g, stage)),
  };
}
const transmittalNo = (g, stage) =>
  stage.transmittal_id
    ? g.s.find("engg_transmittals", stage.transmittal_id)?.reference
    : null;
const consultants = (g) =>
  g.s.all(
    "SELECT id,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND json_extract(details,'$.kind')='Consultant' AND deleted_at IS NULL ORDER BY name",
    g.s.c,
  );
// The revisions that can come with the next letter of the designer: the one that
// went back, or a newer one that no submittal has. A drawing that was only
// planned takes any of the project, the one with its number first.
function freeRevisions(g, d = null) {
  const planned = d?.deliverable_id && g.s.find("engg_deliverables", d.deliverable_id);
  return g.s
    .all(
      `SELECT r.id,r.revision,r.drawing_id AS drawingId,w.drawing_no AS drawingNo,w.title,w.originator_id AS designerId,r.file_id IS NOT NULL AS hasFile
       FROM engg_drawing_revisions r JOIN engg_drawings w ON w.id=r.drawing_id
       WHERE r.company_id=? AND r.project_id=? AND r.state<>'WITHDRAWN' AND r.source='RECEIVED' AND r.superseded_at IS NULL AND r.deleted_at IS NULL
        AND (r.id=? OR NOT EXISTS(SELECT 1 FROM engg_dsp_stages x WHERE x.revision_id=r.id AND x.deleted_at IS NULL))
        AND (? IS NULL OR r.drawing_id=?)
       ORDER BY w.drawing_no=? DESC,w.drawing_no,r.sequence DESC LIMIT 200`,
      g.s.c,
      g.projectId,
      d?.revision_id ?? null,
      d?.drawing_id ?? null,
      d?.drawing_id ?? null,
      planned?.code ?? "",
    )
    .map((x) => ({ ...x, hasFile: !!x.hasFile }));
}
// ---------- a new one ----------
function choices(deps, r) {
  const g = enggScope(deps, r.actor, r.query?.projectId, submittalCreate, flag);
  switchedOn(g);
  const last = g.s.one(
    "SELECT proof_id FROM engg_design_submittals WHERE company_id=? AND project_id=? AND proof_id IS NOT NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    g.s.c,
    g.projectId,
  );
  return {
    needsProof: optionOf(g.s, g.projectId, "engg.opt.proof_check"),
    proofId: last?.proof_id ?? null,
    mayAdd: may(g, transmittalCreate),
    consultants: consultants(g),
    revisions: freeRevisions(g),
    planned: g.s.all(
      `SELECT l.id,l.code AS drawingNo,l.title,l.designer_id AS designerId,l.planned_ifr AS plannedOn FROM engg_deliverables l
       WHERE l.company_id=? AND l.project_id=? AND l.drawing_id IS NULL AND l.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM engg_design_submittals d WHERE d.deliverable_id=l.id AND d.deleted_at IS NULL) ORDER BY l.code`,
      g.s.c,
      g.projectId,
    ),
    // Letters of a designer that can carry a new submittal, by revision.
    letters: g.s.all(
      `SELECT t.id,t.reference,t.partner_id AS designerId,t.sent_on AS sentOn,i.revision_id AS revisionId FROM engg_transmittals t JOIN engg_transmittal_items i ON i.transmittal_id=t.id AND i.deleted_at IS NULL
       WHERE t.company_id=? AND t.project_id=? AND t.direction='IN' AND t.state='RECEIVED' AND t.partner_id IS NOT NULL AND t.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM engg_dsp_stages x WHERE x.revision_id=i.revision_id AND x.deleted_at IS NULL) ORDER BY t.sent_on DESC LIMIT 200`,
      g.s.c,
      g.projectId,
    ),
  };
}
// ---------- the look-ahead ----------
// Why a constraint of kind Drawing still waits: the submittal of its drawing,
// with the day that is expected. Keyed by the id of the constraint.
export function constraintStages(g) {
  if (
    !may(g, submittalView) ||
    !optionOf(g.s, g.projectId, "engg.opt.design_submittals")
  )
    return new Map();
  return new Map(
    g.s
      .all(
        `SELECT k.code AS constraint_id,${columns} FROM engg_drawing_links k JOIN ${from.replace("engg_design_submittals d", "engg_design_submittals d ON d.drawing_id=k.drawing_id AND d.deleted_at IS NULL")}
         WHERE k.company_id=? AND k.project_id=? AND k.kind='CONSTRAINT' AND k.deleted_at IS NULL ORDER BY d.stage<>'IFC',d.reference`,
        g.s.c,
        g.projectId,
      )
      .map((d) => {
        const x = shape(d, today(g.deps)),
          plan = planOf(d.planned, d);
        return [
          d.constraint_id,
          {
            id: x.id,
            reference: x.reference,
            stage: x.stage,
            label: submittalStages[x.stage],
            with: x.with,
            expectedOn: plan.IFC ?? plan.CLIENT_APPROVED ?? x.dueOn,
          },
        ];
      }),
  );
}
// A write answers the record as it stands now.
const answered = (write, made = false) => (deps, r, key) => {
  const id = write(deps, r, key);
  return getSubmittal(deps, { actor: r.actor, params: { id: made ? id : r.params.id } });
};
const root = "/engg/design-submittals";
export const routes = [
  ["get", root, submittalView, listSubmittals],
  ["get", root + "/pipeline", submittalView, pipeline],
  ["get", root + "/choices", submittalCreate, choices],
  ["get", root + "/:id", submittalView, getSubmittal],
  ["post", root, submittalCreate, answered(createSubmittal, true), 201],
  ["post", root + "/:id/stage", submittalRecord, answered(recordStage)],
  ["post", root + "/:id/letter", transmittalCreate, answered(prepareLetter)],
];
