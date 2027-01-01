// Transmittals: what goes out with drawings and what comes in, and the answers
// A to D of the client or the consultant.
import {
  issueType,
  passes,
  priorities,
  responses,
  transmittalCreate,
  transmittalFlag as flag,
  transmittalRespond,
  transmittalType as type,
  transmittalView,
  unreleasedView,
} from "../../../shared/engg.js";
import { recordLink, transmittalsPath } from "../../../shared/enggMovement.js";
import { can } from "../../platform/authz/index.js";
import { on } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, offset, store } from "../updates/store.js";
import { holdersOf, sendCopies, stillHere } from "./copies.js";
import { optionOf } from "./options.js";
import { dropPaper, instanceOf, sendForApproval } from "./papers.js";
import { checkFact, checkLetter, drawingPaper } from "./recorded.js";
import "./events.js";
import {
  dayOf,
  drawings,
  enggScope,
  isReleased,
  listOf,
  maySee,
  named,
  nextNumber,
  partnerOf,
  recordScope,
  revisions,
  textOf,
} from "./service.js";
import { submittalOf } from "./submittals.js";
export const transmittals = "engg_transmittals";
const items = "engg_transmittal_items",
  answers = "engg_transmittal_responses",
  answerKind = "ANSWER";
export const itemsOf = (g, id) =>
  g.s.all(
    "SELECT * FROM engg_transmittal_items WHERE company_id=? AND transmittal_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    id,
  );
// The drawings of a letter, for the document control check.
const sheetsOf = (g, id) =>
  itemsOf(g, id).map((x) => {
    const revision = g.s.find(revisions, x.revision_id);
    return { revision, drawing: g.s.find(drawings, revision.drawing_id) };
  });
// The people of the site do not know a revision before its release, so a letter
// about one does not exist for them. transmittalPages.js has the same in SQL.
export const seesLetter = (g, t) =>
  can(g.actor, unreleasedView, { projectId: t.project_id }) ||
  itemsOf(g, t.id).every((x) => isReleased(g.s.find(revisions, x.revision_id)));
// What a letter says, checked. The drawings come in the order of the letter.
function letterOf(g, b) {
  const ids = [...new Set(listOf(b.revisionIds, "Add a drawing"))],
    partner = partnerOf(g, b.partnerId, "Choose the other party");
  check(["IN", "OUT"].includes(b.direction), 422, "Choose in or out");
  check(
    ["APPROVAL", "CONSTRUCTION", "INFORMATION"].includes(b.purpose),
    422,
    "Choose the purpose",
  );
  check(
    ["CLIENT", "CONSULTANT", "SITE", "SUBCONTRACTOR"].includes(b.partyKind),
    422,
    "Choose the other party",
  );
  check(
    !b.priority || Object.hasOwn(priorities, b.priority),
    422,
    "Choose the priority",
  );
  check(ids.length > 0 && ids.every(valid), 422, "Add a drawing");
  const list = ids.map((id) => {
    const r = g.s.find(revisions, id);
    check(r?.project_id === g.projectId, 422, "Choose a drawing from the register");
    return r;
  });
  return {
    list,
    fields: {
      purpose: b.purpose,
      party_kind: b.partyKind,
      partner_id: partner?.id ?? null,
      party_name: textOf(b.partyName ?? partner?.name, "Name the other party", {
        needed: true,
      }),
      contact: textOf(b.contact, "Check the contact"),
      subject: textOf(b.subject, "Say what it is about", { needed: true }),
      priority: b.priority ?? null,
      due_on: dayOf(b.dueOn, "Check the due date"),
      copies_json: JSON.stringify(
        b.purpose === "APPROVAL" ? [] : holdersOf(g, b.copies),
      ),
    },
  };
}
const addItems = (g, id, list) =>
  list.forEach((r, n) =>
    g.s.save(items, {
      project_id: g.projectId,
      transmittal_id: id,
      revision_id: r.id,
      position: n + 1,
    }),
  );
// OUT starts as a draft and is sent with sendTransmittal. IN is recorded as it
// came. `on` is the day it came, or null for a draft.
export function createTransmittal(deps, actor, b, key) {
  const g = enggScope(deps, actor, b?.projectId, transmittalCreate, flag),
    incoming = b.direction === "IN";
  check(["IN", "OUT"].includes(b.direction), 422, "Choose in or out");
  const { list, fields } = letterOf(g, b);
  return atomic(deps.db, () => {
    const id = g.s.save(transmittals, {
      project_id: g.projectId,
      reference: nextNumber(g, "ENGG_TRN", key),
      direction: b.direction,
      ...fields,
      ...(incoming && {
        state: "RECEIVED",
        sent_on: dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
      }),
    });
    addItems(g, id, list);
    return id;
  });
}
const draftOf = (deps, r) => {
  const g = recordScope(deps, r.actor, transmittals, r.params.id, transmittalCreate, flag);
  check(g.row.direction === "OUT" && g.row.state === "DRAFT", 409, "Choose a draft");
  return g;
};
// A letter that has not gone out, or that came back, can still be changed.
export function changeTransmittal(deps, r) {
  const { row: t, ...g } = draftOf(deps, r),
    { list, fields } = letterOf(g, { direction: "OUT", ...r.body }),
    old = itemsOf(g, t.id);
  return atomic(deps.db, () => {
    g.s.save(transmittals, { ...fields, on_release: 0 }, t);
    // One row for each drawing of a letter: it is moved, taken off or put back.
    const every = g.s.all(
      "SELECT * FROM engg_transmittal_items WHERE company_id=? AND transmittal_id=?",
      g.s.c,
      t.id,
    );
    for (const x of old)
      if (!list.some((r) => r.id === x.revision_id))
        g.s.save(items, { deleted_at: instantOf(g) }, x);
    list.forEach((revision, n) => {
      const x = every.find((e) => e.revision_id === revision.id);
      if (!x)
        g.s.save(items, {
          project_id: g.projectId,
          transmittal_id: t.id,
          revision_id: revision.id,
          position: n + 1,
        });
      else if (x.position !== n + 1 || x.deleted_at)
        g.s.save(items, { position: n + 1, deleted_at: null }, x);
    });
    return t.id;
  });
}
// A draft that nobody needs. Its number stays with it.
export function withdrawTransmittal(deps, r, key) {
  const { row: t, ...g } = draftOf(deps, r),
    reason = textOf(r.body?.reason, "Give a reason", { needed: true, most: 300 });
  check(reason.length >= 5, 422, "Give a reason");
  return atomic(deps.db, () => {
    dropPaper(g, type, t.id, key + "-paper");
    return g.s.save(
      transmittals,
      { state: "WITHDRAWN", withdrawn_reason: reason, on_release: 0 },
      t,
    );
  });
}
const instantOf = (g) => new Date((g.deps.clock ?? Date.now)()).toISOString();
// The day of the answer: the one on the letter, else the days for its priority.
const goesOut = (g, t) => {
  const sent = t.sent_on ?? g.day,
    days =
      t.purpose === "APPROVAL" &&
      t.priority &&
      optionOf(g.s, g.projectId, "engg.tq_sla_days")[t.priority];
  return g.s.save(
    transmittals,
    {
      state: "SENT",
      sent_on: sent,
      due_on: t.due_on ?? (days ? offset(sent, days) : null),
      sent_back: null,
      on_release: 0,
    },
    t,
  );
};
const forConstruction = (g, x) => {
  const revision = g.s.find(revisions, x.revision_id);
  return isReleased(revision) && !revision.superseded_at;
};
// A transmittal for approval goes out after the Design Coordinator agrees. The
// others go at once. Copies go to the people named here or on the draft. With
// onRelease a letter for construction waits, and goes out by itself when the
// last of its drawings is released.
export function sendTransmittal(deps, r, key) {
  const { row: t, ...g } = draftOf(deps, r),
    list = itemsOf(g, t.id),
    to = r.body?.copies
      ? listOf(r.body.copies, "Choose who gets the copy")
      : JSON.parse(t.copies_json),
    ready = t.purpose !== "CONSTRUCTION" || list.every((x) => forConstruction(g, x));
  if (!ready && r.body?.onRelease === true) {
    check(
      list.every((x) => {
        const v = g.s.find(revisions, x.revision_id);
        return !v.superseded_at && v.state !== "WITHDRAWN";
      }),
      409,
      "A newer revision is in use",
    );
    check(!t.on_release, 409, "This letter already waits for the release");
    return g.s.save(
      transmittals,
      { on_release: 1, copies_json: JSON.stringify(holdersOf(g, to)) },
      t,
    );
  }
  check(ready, 409, "Only a released drawing goes out for construction");
  return atomic(deps.db, () => {
    if (t.purpose === "APPROVAL") {
      checkLetter(sheetsOf(g, t.id), named);
      g.s.save(transmittals, { state: "SUBMITTED", sent_back: null }, t);
      return sendForApproval(g, { type, id: t.id, number: t.reference }, key);
    }
    goesOut(g, t);
    for (const item of list)
      sendCopies(g, g.s.find(revisions, item.revision_id), to, t.id);
    return null;
  });
}
// The release of a drawing sends the letters that waited for it.
on("engg.revision.released", (p, actor, deps) => {
  const s = store(deps, actor);
  for (const t of s.all(
    `SELECT t.* FROM engg_transmittals t WHERE t.company_id=? AND t.project_id=? AND t.state='DRAFT' AND t.on_release=1 AND t.deleted_at IS NULL
     AND EXISTS(SELECT 1 FROM engg_transmittal_items i WHERE i.transmittal_id=t.id AND i.revision_id=? AND i.deleted_at IS NULL) ORDER BY t.reference`,
    s.c,
    p.projectId,
    p.revisionId,
  )) {
    const g = { deps, actor, s, projectId: p.projectId },
      list = itemsOf(g, t.id);
    if (!list.every((x) => forConstruction(g, x))) continue;
    goesOut({ ...g, day: dayNow(g) }, t);
    // Who has left since the letter was written gets no copy.
    const to = JSON.parse(t.copies_json).filter((h) =>
      stillHere(g, { holder_id: h.personId, partner_id: h.partnerId }),
    );
    for (const x of list) sendCopies(g, s.find(revisions, x.revision_id), to, t.id);
  }
});
export const transmittalResolver = (deps) =>
  drawingPaper(deps, {
    facts: (g, t) => ({ docCheck: checkFact(sheetsOf(g, t.id)) }),
    type,
    table: transmittals,
    right: transmittalView,
    flag,
    waiting: "SUBMITTED",
    sees: seesLetter,
    link: (x) => recordLink(transmittalsPath, x.doc_id, x.project_id),
    approved: (g, row) => goesOut({ ...g, day: dayNow(g) }, row),
    returned: (g, row, words) =>
      g.s.save(transmittals, { state: "DRAFT", sent_back: words }, row),
    send: sendTransmittal,
    withdrawReturned: true,
  });
const dayNow = (g) =>
  new Date((g.deps.clock ?? Date.now)()).toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
// ---------- the answers ----------
// What the client said about a revision. A or B lets it go for the approval for
// construction. C or D gives it back to the Document Controller with the words.
export function setClientResponse(g, revision, { code, on, note = null }) {
  check(Object.hasOwn(responses, code), 422, "Choose the answer");
  if (revision.client_response === code && revision.client_response_at === on)
    return;
  // The client sends back a revision that already waits for our approval: the
  // approval stops, and the revision is a draft again.
  if (revision.state === "SUBMITTED" && !passes(code)) {
    const paper = instanceOf(g, issueType, revision.id),
      flow = workflow(g.deps);
    check(
      flow.protocol(g.actor, { docType: issueType, docId: revision.id }).canWithdraw,
      409,
      "This revision waits for the approval for construction. Send it back there first",
    );
    flow.transition(g.actor, paper.id, "withdraw", {}, "client-" + paper.id + "-" + paper.cycle);
    revision = g.s.find(revisions, revision.id);
  }
  check(
    revision.state === "DRAFT",
    409,
    "This revision is already with the approvers or issued",
  );
  g.s.save(
    revisions,
    {
      client_response: code,
      client_response_at: on,
      client_response_note: note,
      ...(!passes(code) && { sent_back: note }),
    },
    revision,
  );
}
export function recordResponse(deps, r) {
  const { row: t, ...g } = recordScope(
      deps,
      r.actor,
      transmittals,
      r.params.id,
      transmittalRespond,
      flag,
    ),
    b = r.body ?? {},
    all = itemsOf(g, t.id),
    item = all.find((x) => x.revision_id === b.revisionId);
  check(["SENT", "RECEIVED"].includes(t.state), 409, "Nothing waits for an answer");
  check(item, 422, "Choose the drawing of this transmittal");
  check(!item.response_code, 409, "This drawing already has its answer");
  check(Object.hasOwn(responses, b.code), 422, "Choose the answer");
  const day = dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
    note = textOf(b.note, "The note is too long", { most: 1000 });
  check(passes(b.code) || note, 422, "Give the comments");
  check(
    t.direction === "IN" || day >= t.sent_on,
    422,
    "The answer cannot be older than the letter",
  );
  // It counts for the approval for construction when the client or the
  // consultant answers a letter for approval. The answer of the proof
  // consultant does not: that one is a drawing with the stamp.
  const proof = submittalOf(g, item.revision_id)?.proof_id,
    vetted = !!proof && proof === t.partner_id,
    file = valid(b.fileId) ? g.s.find("core_files", b.fileId) : null;
  check(!b.fileId || file, 422, "Choose the file again");
  check(!vetted || !passes(b.code) || file, 422, "Add the stamped drawing");
  return atomic(deps.db, () => {
    g.s.save(items, { response_code: b.code, response_on: day, response_note: note }, item);
    const answer = g.s.save(answers, {
      project_id: g.projectId,
      item_id: item.id,
      code: b.code,
      responded_on: day,
      responded_by: textOf(b.by, "Check the name"),
      note,
      file_id: file?.id ?? null,
    });
    // Only the person who sent the file up can hang it on a record.
    if (file)
      files(deps).attach(
        r.actor,
        { entityType: answers, entityId: answer, fileId: file.id, kind: answerKind, caption: t.reference },
        "engg-answer-" + answer,
      );
    if (t.state === "SENT" && all.every((x) => x.id === item.id || x.response_code))
      g.s.save(transmittals, { state: "ANSWERED" }, g.s.find(transmittals, t.id));
    // An answer that comes after the approval changes nothing.
    const revision = g.s.find(revisions, item.revision_id);
    if (
      t.purpose === "APPROVAL" &&
      ["CLIENT", "CONSULTANT"].includes(t.party_kind) &&
      (revision.state === "DRAFT" ||
        (revision.state === "SUBMITTED" && !passes(b.code))) &&
      !vetted
    )
      setClientResponse(g, revision, { code: b.code, on: day, note });
    return item.id;
  });
}
// The revisions that the client sent back, until a new revision comes or the same
// one goes out again. The Document Controller has to do something about them.
export const returnedRevisions = (g) =>
  g.s.all(
    `SELECT r.id,r.revision,r.client_response AS code,r.client_response_at AS 'on',r.client_response_note AS note,r.updated_at,d.id AS drawingId,d.drawing_no AS drawingNo,d.title
     FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id
     WHERE r.company_id=? AND r.project_id=? AND r.state='DRAFT' AND r.client_response IN ('C','D') AND r.superseded_at IS NULL AND r.deleted_at IS NULL AND d.deleted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM engg_drawing_revisions n WHERE n.drawing_id=r.drawing_id AND n.sequence>r.sequence AND n.state<>'WITHDRAWN' AND n.deleted_at IS NULL)
      AND NOT EXISTS(SELECT 1 FROM engg_transmittal_items i JOIN engg_transmittals t ON t.id=i.transmittal_id WHERE i.revision_id=r.id AND i.response_code IS NULL AND i.deleted_at IS NULL AND t.direction='OUT' AND t.purpose='APPROVAL' AND t.state IN ('DRAFT','SUBMITTED','SENT') AND t.deleted_at IS NULL)
     ORDER BY r.client_response_at,d.drawing_no`,
    g.s.c,
    g.projectId,
  );
// The file of an answer follows the drawing it is about.
export const answerFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    answer = s.find(answers, id);
  check(answer, 404, "Record not found");
  const { project_id: projectId } = answer,
    revision = s.find(revisions, s.find(items, answer.item_id).revision_id);
  return {
    projectId,
    canView:
      can(actor, transmittalView, { projectId }) &&
      maySee({ deps, actor, s, projectId }, revision),
    canAttach: can(actor, transmittalRespond, { projectId }),
    canRemove: false,
    attachmentKinds: [answerKind],
  };
};
