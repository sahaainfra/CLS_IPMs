// Transmittals: what goes out with drawings and what comes in, and the answers
// A to D of the client or the consultant.
import {
  passes,
  priorities,
  responses,
  transmittalCreate,
  transmittalFlag as flag,
  transmittalRespond,
  transmittalType as type,
  transmittalView,
} from "../../../shared/engg.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store } from "../updates/store.js";
import { sendCopies } from "./copies.js";
import { paperResolver, sendForApproval } from "./papers.js";
import {
  dayOf,
  enggScope,
  isReleased,
  listOf,
  maySee,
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
// OUT starts as a draft and is sent with sendTransmittal. IN is recorded as it
// came. `on` is the day it came, or null for a draft.
export function createTransmittal(deps, actor, b, key) {
  const g = enggScope(deps, actor, b?.projectId, transmittalCreate, flag),
    incoming = b.direction === "IN",
    ids = [...new Set(listOf(b.revisionIds, "Add a drawing"))],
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
  return atomic(deps.db, () => {
    const id = g.s.save(transmittals, {
      project_id: g.projectId,
      reference: nextNumber(g, "ENGG_TRN", key),
      direction: b.direction,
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
      ...(incoming && {
        state: "RECEIVED",
        sent_on: dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
      }),
    });
    list.forEach((r, n) =>
      g.s.save(items, {
        project_id: g.projectId,
        transmittal_id: id,
        revision_id: r.id,
        position: n + 1,
      }),
    );
    return id;
  });
}
const goesOut = (g, t) =>
  g.s.save(
    transmittals,
    { state: "SENT", sent_on: t.sent_on ?? g.day, sent_back: null },
    t,
  );
// A transmittal for approval goes out after the Design Coordinator agrees. The
// others go at once. Copies go to the people named here.
export function sendTransmittal(deps, r, key) {
  const { row: t, ...g } = recordScope(
    deps,
    r.actor,
    transmittals,
    r.params.id,
    transmittalCreate,
    flag,
  );
  check(t.direction === "OUT" && t.state === "DRAFT", 409, "Choose a draft");
  const list = itemsOf(g, t.id),
    to = listOf(r.body?.copies, "Choose who gets the copy");
  check(
    t.purpose !== "CONSTRUCTION" ||
      list.every((x) => {
        const revision = g.s.find(revisions, x.revision_id);
        return isReleased(revision) && !revision.superseded_at;
      }),
    409,
    "Only a released drawing goes out for construction",
  );
  return atomic(deps.db, () => {
    if (t.purpose === "APPROVAL") {
      g.s.save(transmittals, { state: "SUBMITTED", sent_back: null }, t);
      return sendForApproval(g, { type, id: t.id, number: t.reference }, key);
    }
    goesOut(g, t);
    for (const item of list)
      sendCopies(g, g.s.find(revisions, item.revision_id), to, t.id);
    return null;
  });
}
export const transmittalResolver = (deps) =>
  paperResolver(deps, {
    type,
    table: transmittals,
    right: transmittalView,
    flag,
    waiting: "SUBMITTED",
    link: (x) => "/engg/transmittals?id=" + x.doc_id + "&project=" + x.project_id,
    approved: (g, row) => goesOut({ ...g, day: dayNow(g) }, row),
    returned: (g, row, words) =>
      g.s.save(transmittals, { state: "DRAFT", sent_back: words }, row),
    send: sendTransmittal,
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
  const on = dayOf(b.on, "Check the date", { needed: true, latest: g.day }),
    note = textOf(b.note, "The note is too long", { most: 1000 });
  check(passes(b.code) || note, 422, "Give the comments");
  // It counts for the approval for construction when the client or the
  // consultant answers a letter for approval. The answer of the proof
  // consultant does not: that one is a drawing with the stamp.
  const proof = submittalOf(g, item.revision_id)?.proof_id,
    vetted = !!proof && proof === t.partner_id,
    file = valid(b.fileId) ? g.s.find("core_files", b.fileId) : null;
  check(!b.fileId || file, 422, "Choose the file again");
  check(!vetted || !passes(b.code) || file, 422, "Add the stamped drawing");
  return atomic(deps.db, () => {
    g.s.save(items, { response_code: b.code, response_on: on, response_note: note }, item);
    const answer = g.s.save(answers, {
      project_id: g.projectId,
      item_id: item.id,
      code: b.code,
      responded_on: on,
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
      revision.state === "DRAFT" &&
      !vetted
    )
      setClientResponse(g, revision, { code: b.code, on, note });
    return item.id;
  });
}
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
// ERP-085 adds the lists, the pages and the record thread here.
export const routes = [];
