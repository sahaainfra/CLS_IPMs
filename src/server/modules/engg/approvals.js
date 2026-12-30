// Drawings approvals: every paper of Drawings that waits, with its steps, who has
// it and since when, and the history of one revision. The papers are those of the
// one approval engine; nothing is stored here.
import {
  approvalFlag as flag,
  drawingCreate,
  drawingView,
  enggTypes,
  issueType,
  queryCloseType,
  queryIssueType,
  releaseFlag,
  releaseType,
  transmittalType,
  transmittalView,
  unreleasedView,
  withdrawalType,
} from "../../../shared/engg.js";
import { drawingPath } from "../../../shared/enggRegister.js";
import { workflow } from "../../platform/workflow/service.js";
import { repository } from "../../platform/workflow/repository.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { copiesOf } from "./copies.js";
import { recordHistory } from "./history.js";
import { instanceOf } from "./papers.js";
import {
  chosenProjects,
  managesRelease,
  may,
  named,
  revisions,
  revisionScope,
} from "./service.js";
import { copyTold } from "./transmittalPages.js";
import { withdrawalOf, withdrawRevision } from "./withdrawals.js";
const pageSize = 25,
  // A paper waits this long at a step before it is late, like in papers.js.
  lateHours = 24,
  late = (at) => new Date(Date.parse(at) + lateHours * 3600000).toISOString();
// What a paper is about, in the words of its own record.
const aboutSql = {
  [issueType]:
    "SELECT r.id,d.title about FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id",
  [withdrawalType]:
    "SELECT r.id,r.reason about FROM engg_withdrawals r",
  [transmittalType]: "SELECT r.id,r.subject about FROM engg_transmittals r",
  [queryIssueType]: "SELECT r.id,r.question about FROM engg_rfis r",
  [queryCloseType]: "SELECT r.id,r.question about FROM engg_rfis r",
};
const aboutOf = (s, d) =>
  s.one(aboutSql[d.doc_type] + " WHERE r.company_id=? AND r.id=?", s.c, d.doc_id)
    ?.about ?? null;
// The approved revisions that the Project Manager has not given to the site yet.
// The option decides whether there is such a step (issue.js).
function toRelease(deps, actor, s, projects) {
  if (!isEnabled(deps.db, releaseFlag, deps.config.mode, actor.companyId)) return [];
  return s
    .all(
      `SELECT r.*,d.drawing_no,d.title FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id
       WHERE r.company_id=? AND r.project_id IN (SELECT value FROM json_each(?)) AND r.state='APPROVED' AND r.source='RECEIVED' AND r.released_at IS NULL AND r.superseded_at IS NULL AND r.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY r.issued_at`,
      s.c,
      JSON.stringify(projects.map((p) => p.code)),
    )
    .map((r) => ({ r, g: { deps, actor, s, projectId: r.project_id } }))
    .filter(({ g }) => may(g, unreleasedView))
    .map(({ r, g }) => ({
      id: releaseType + "~" + r.id,
      project: r.project_id,
      since: r.issued_at,
      due: late(r.issued_at),
      mine: managesRelease(g),
      row: () => releaseRow(g, r),
    }));
}
function releaseRow(g, r) {
  const paper = instanceOf(g, issueType, r.id),
    steps = paper ? workflow(g.deps).describe(g.actor, paper.id).steps : [],
    pm = g.s.role("PM", r.project_id)?.name;
  return {
    docType: releaseType,
    docId: r.id,
    reference: named(r, r),
    about: r.title,
    cycle: paper?.cycle ?? 1,
    state: "WAITING",
    step: "Release to site",
    names: pm ? [pm] : [],
    maker: null,
    steps: [
      ...steps.map(shownStep),
      { code: "RELEASE", label: "Release to site", state: "WAITING", by: null },
    ],
    link: `${drawingPath}?id=${r.id}&project=${r.project_id}`,
  };
}
const shownStep = ({ code, label, state, by, at, on }) => ({
  code,
  label,
  state,
  by: by ?? null,
  at: at ?? on ?? null,
});
function paperRow(s, flow, actor, d) {
  const p = flow.describe(actor, d.id),
    back = d.status === "RETURNED";
  return {
    docType: d.doc_type,
    docId: d.doc_id,
    reference: d.doc_no,
    about: aboutOf(s, d),
    cycle: p.cycle,
    state: back ? "RETURNED" : "WAITING",
    step: p.waitingWith?.step ?? null,
    names: p.waitingWith?.names ?? [],
    maker: p.generatedBy.name,
    remark: back ? (p.history.findLast((h) => h.action === "return")?.remark ?? null) : null,
    steps: p.steps.map(shownStep),
    link: p.card?.link ?? null,
  };
}
/** What waits on this person, and everything that waits. GET engg/approvals:
 * projectId, waitingWith=me, page. */
export function listApprovals(deps, { actor, query: q = {} }) {
  const projects = chosenProjects(deps, actor, q.projectId, drawingView, flag),
    s = store(deps, actor),
    flow = workflow(deps),
    repo = repository(deps.db),
    at = instant(deps);
  check(!q.waitingWith || q.waitingWith === "me", 422, "Check the filter");
  const one = projects.length === 1 ? projects[0].code : undefined,
    own = new Set(
      ["waiting", "sent-back"].flatMap((status) =>
        flow
          .homeItems(actor, status, one)
          .filter((d) => enggTypes.includes(d.docType))
          .map((d) => d.id),
      ),
    ),
    papers = s
      .all(
        `SELECT w.id,t.created_at since,t.due_by due FROM wf_instances w LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL
         WHERE w.company_id=? AND w.project_id IN (SELECT value FROM json_each(?)) AND w.doc_type IN (SELECT value FROM json_each(?)) AND w.status IN ('SUBMITTED','RETURNED') AND w.deleted_at IS NULL`,
        s.c,
        JSON.stringify(projects.map((p) => p.code)),
        JSON.stringify(enggTypes),
      )
      .map((x) => ({ ...x, d: repo.instance(x.id) }))
      .filter(({ d }) => flow.canRead(actor, d))
      .map(({ d, id, since, due }) => ({
        // The page keeps it in its address.
        id: d.doc_type + "~" + d.doc_id,
        project: d.project_id,
        since,
        due,
        mine: own.has(id),
        row: () => paperRow(s, flow, actor, d),
      })),
    all = [...papers, ...toRelease(deps, actor, s, projects)]
      .map((x) => ({ ...x, overdue: !!x.due && x.due < at }))
      // The late ones first, then who waits longest.
      .sort((a, b) => b.overdue - a.overdue || a.since.localeCompare(b.since)),
    chosen = q.waitingWith ? all.filter((x) => x.mine) : all,
    page = Math.max(1, Math.trunc(Number(q.page)) || 1);
  return {
    projects,
    counts: {
      mine: all.filter((x) => x.mine).length,
      all: all.length,
      overdue: all.filter((x) => x.overdue).length,
    },
    rows: chosen
      .slice((page - 1) * pageSize, page * pageSize)
      .map(({ row, ...x }) => ({ ...x, ...row() })),
    page: { page, size: pageSize, total: chosen.length },
  };
}
// ---------- the history of a revision ----------
const told = {
  DRAFT_SUBMITTED: "Sent for approval",
  SUBMITTED_APPROVED: "Issued for construction",
  APPROVED_WITHDRAWN: "Withdrawn",
};
// The fields of a revision that people know, as they stood before and after.
const fields = {
  status_code: "Status code",
  received_on: "Received on",
  client_response: "Client's answer",
  note: "Note",
};
const changesOf = (after, before) =>
  before
    ? Object.entries(fields)
        .filter(([k]) => (before[k] ?? null) !== (after[k] ?? null))
        .map(([k, label]) => ({ label, from: before[k] ?? null, to: after[k] ?? null }))
    : [];
function revisionTold(after, before) {
  if (!before) return { what: "Revision recorded", note: after.note };
  const changes = changesOf(after, before);
  if (before.state !== after.state)
    return {
      what:
        before.state === "SUBMITTED" && after.state === "DRAFT"
          ? after.sent_back
            ? "Sent back"
            : "Taken back"
          : told[before.state + "_" + after.state],
      note: { DRAFT: after.sent_back, WITHDRAWN: after.withdrawn_reason }[after.state] ?? null,
      changes,
    };
  if (!before.superseded_at && after.superseded_at) return { what: "Superseded" };
  if (before.file_id !== after.file_id) return { what: "File added", changes };
  return changes.length ? { what: "Details changed", changes } : null;
}
const idsOf = (s, sql, ...args) => s.all(sql, s.c, ...args).map((x) => x.id);
/** Everything that happened to one revision: made, sent, checked, approved, sent
 * back, issued, released, replaced, given out, acknowledged, answered, withdrawn,
 * and who opened its file. Read from the audit log. */
export function revisionHistory(deps, { actor, params }) {
  const g = revisionScope(deps, actor, params?.id, drawingView, flag),
    { revision, s } = g,
    id = revision.id,
    papers = idsOf(
      s,
      "SELECT id FROM wf_instances WHERE company_id=? AND ((doc_type=? AND doc_id=?) OR (doc_type=? AND doc_id=?))",
      issueType,
      id,
      withdrawalType,
      withdrawalOf(g, id)?.id ?? "",
    ),
    labels = new Map(
      papers.map((x) => [
        x,
        JSON.parse(
          s.one(
            "SELECT f.steps FROM wf_instances w JOIN wf_definitions f ON f.id=w.definition_id WHERE w.id=?",
            x,
          ).steps,
        ),
      ]),
    ),
    letters = may(g, transmittalView);
  return recordHistory(g, [
    { entity: revisions, ids: [id], tell: revisionTold },
    {
      // The approvals step by step. The rest of the paper shows on the records.
      entity: "wf_instances",
      ids: papers,
      tell: ({ event, id: paper, cycle }) =>
        event?.action === "approve"
          ? {
              what: "Approved: {step}",
              values: { step: labels.get(paper)[event.seq - 1].label },
              note: event.comment || null,
              cycle,
            }
          : null,
    },
    {
      entity: "engg_releases",
      ids: idsOf(s, "SELECT id FROM engg_releases WHERE company_id=? AND revision_id=?", id),
      tell: (after, before) =>
        before
          ? null
          : after.scope === "PROJECT"
            ? { what: "Released to the whole project", note: after.note }
            : {
                what: "Released for {codes}",
                values: { codes: JSON.parse(after.wbs_codes).join(", ") },
                note: after.note,
              },
    },
    {
      entity: "engg_withdrawals",
      ids: idsOf(s, "SELECT id FROM engg_withdrawals WHERE company_id=? AND revision_id=?", id),
      tell: (after, before) =>
        after.state === "SUBMITTED"
          ? { what: "Withdrawal asked for", note: after.reason }
          : before?.state === "SUBMITTED" && after.state === "DRAFT"
            ? { what: "Withdrawal sent back", note: after.sent_back }
            : null,
    },
    ...(letters
      ? [
          {
            entity: "engg_transmittal_responses",
            ids: idsOf(
              s,
              "SELECT a.id FROM engg_transmittal_responses a JOIN engg_transmittal_items i ON i.id=a.item_id WHERE a.company_id=? AND i.revision_id=?",
              id,
            ),
            tell: (after, before) =>
              before
                ? null
                : {
                    what: "Answer {code} recorded",
                    values: { code: after.code },
                    note:
                      [after.responded_by, after.note].filter(Boolean).join(": ") || null,
                  },
          },
          { entity: "engg_copies", ids: copiesOf(g, id).map((c) => c.id), tell: copyTold },
        ]
      : []),
    // Who opened a file is for the office.
    ...(may(g, unreleasedView)
      ? [
          {
            entity: "engg_file_opens",
            ids: idsOf(
              s,
              "SELECT id FROM engg_file_opens WHERE company_id=? AND revision_id=? ORDER BY created_at DESC LIMIT 200",
              id,
            ),
            tell: () => ({ what: "File opened or downloaded" }),
          },
        ]
      : []),
  ]);
}
// The reader of a browser asks for a file more than once, so the same person
// within a minute is one opening.
export function noteOpening(g, revision) {
  const at = instant(g.deps);
  if (
    g.s.one(
      "SELECT 1 FROM engg_file_opens WHERE company_id=? AND revision_id=? AND created_by=? AND created_at>?",
      g.s.c,
      revision.id,
      g.actor.userId,
      new Date(Date.parse(at) - 60000).toISOString(),
    )
  )
    return;
  atomic(g.deps.db, () =>
    g.s.save("engg_file_opens", {
      project_id: revision.project_id,
      revision_id: revision.id,
    }),
  );
}
export const routes = [
  ["get", "/engg/approvals", drawingView, listApprovals],
  ["get", "/engg/revisions/:id/history", drawingView, revisionHistory],
  [
    "post",
    "/engg/revisions/:id/withdraw",
    drawingCreate,
    (d, r, key) => ({ id: withdrawRevision(d, r, key) }),
  ],
];
