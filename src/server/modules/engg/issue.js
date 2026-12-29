// How a revision becomes the one that the site works to: the check of the
// document, the approval for construction, the release by the Project Manager,
// and what happens to the revision it replaces.
import { emit } from "../../platform/events/index.js";
import {
  drawingCreate,
  drawingRelease,
  issueType as type,
  passes,
  registerFlag,
  releaseFlag as flag,
  submittalStages,
  drawingView,
} from "../../../shared/engg.js";
import { drawingPath } from "../../../shared/enggRegister.js";
import { fullDate } from "../../../shared/longDate.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant } from "../updates/store.js";
import { copiesOf, sendCopies, stillHere, supersedeCopies } from "./copies.js";
import { closeElements } from "./elements.js";
import { drawingFields } from "./events.js";
import { optionOf } from "./options.js";
import { paperResolver, sendForApproval } from "./papers.js";
import { waitsAtClient } from "./register.js";
import {
  drawings,
  isReleased,
  listOf,
  managesRelease,
  maySee,
  named,
  revisions,
  revisionScope,
  revisionsOf,
  textOf,
} from "./service.js";
import { markIssued, submittalOf, withWhom } from "./submittals.js";
// ---------- before the approval ----------
// The document control check: what must be right on the drawing itself.
export function documentCheck(drawing, revision) {
  return [
    ["NUMBER", "Drawing number", valid(drawing.drawing_no)],
    ["TITLE", "Title", valid(drawing.title)],
    ["REVISION", "Revision", valid(revision.revision)],
    ["FILE", "File of the drawing", !!revision.file_id],
  ].map(([code, label, ok]) => ({ code, label, ok }));
}
// Why this revision may not go for approval yet, or null.
export function blockedBy(g, drawing, revision) {
  const missing = documentCheck(drawing, revision).find((x) => !x.ok);
  if (missing) return "Add this first: " + missing.label;
  const on = (key) => optionOf(g.s, g.projectId, key);
  if (
    on("engg.opt.client_approval_before_ifc") &&
    !passes(revision.client_response)
  ) {
    const open = waitsAtClient(g, revision.id);
    return open
      ? "Waiting for the client's approval: transmittal " + open.reference
      : "Record the client's approval first";
  }
  if (on("engg.opt.design_submittals")) {
    const d = submittalOf(g, revision.id);
    if (!d) return "Add the design submittal of this revision first";
    if (d.stage !== "CLIENT_APPROVED") {
      const who = withWhom(g, d);
      return `${d.reference} is not approved yet. ${submittalStages[d.stage]}${who ? ": " + who : ""}${d.since_on ? ", since " + fullDate(d.since_on) : ""}`;
    }
  }
  return null;
}
export function submitForIssue(deps, r, key) {
  const g = revisionScope(deps, r.actor, r.params.id, drawingCreate, registerFlag),
    { drawing, revision } = g;
  check(revision.state === "DRAFT", 409, "This revision is not a draft");
  check(
    !revisionsOf(g, drawing.id).some(
      (x) => x.sequence > revision.sequence && x.state === "APPROVED",
    ),
    409,
    "A newer revision is already approved",
  );
  const stop = blockedBy(g, drawing, revision);
  check(!stop, 422, stop ?? "");
  return atomic(deps.db, () => {
    g.s.save(revisions, { state: "SUBMITTED", sent_back: null }, revision);
    return sendForApproval(
      g,
      { type, id: revision.id, number: named(drawing, revision) },
      key,
    );
  });
}
// ---------- the approval ----------
// The revisions that a new one replaces: an as-built drawing replaces only an
// as-built one, a drawing for construction every earlier one that is not.
export const replacedBy = (g, revision) =>
  revisionsOf(g, revision.drawing_id).filter(
    (x) =>
      x.sequence < revision.sequence &&
      x.state !== "WITHDRAWN" &&
      !x.superseded_at &&
      (x.status_code === "AB") === (revision.status_code === "AB"),
  );
function issued(g, row) {
  // A newer revision went to the site while this one waited: it can only go back.
  check(!row.superseded_at, 409, "A newer revision is in use");
  const at = instant(g.deps);
  g.s.save(
    revisions,
    {
      state: "APPROVED",
      status_code: row.status_code === "AB" ? "AB" : "IFC",
      issued_at: at,
    },
    row,
  );
  const revision = g.s.find(revisions, row.id),
    drawing = g.s.find(drawings, row.drawing_id);
  markIssued(g, revision);
  emit(g.deps, g.actor, "engg.revision.issued", {
    ...drawingFields(drawing, revision),
    issuedAt: at,
    supersedes: replacedBy(g, revision).map((x) => x.id),
  });
  // With the option off, approved and released are the same moment.
  if (!optionOf(g.s, g.projectId, "engg.opt.pm_release"))
    release({ ...g, revision, drawing }, { scope: "PROJECT", codes: [] });
}
export const issueResolver = (deps) =>
  paperResolver(deps, {
    type,
    table: revisions,
    right: drawingView,
    flag: registerFlag,
    waiting: "SUBMITTED",
    sees: maySee,
    // The drawing page finds its drawing by one of its revisions too.
    link: (x) =>
      drawingPath + "?id=" + x.doc_id + "&project=" + x.project_id + "&tab=Approvals",
    approved: issued,
    returned: (g, row, words) =>
      g.s.save(revisions, { state: "DRAFT", sent_back: words }, row),
    send: submitForIssue,
  });
// ---------- the release ----------
function release(g, { scope, codes, note = null }) {
  const { revision, drawing, s } = g,
    at = instant(g.deps),
    old = replacedBy(g, revision);
  const id = s.save("engg_releases", {
    project_id: g.projectId,
    revision_id: revision.id,
    scope,
    wbs_codes: JSON.stringify(codes),
    note,
    superseded: JSON.stringify(old.map((x) => x.id)),
    released_at: at,
    released_by: g.actor.userId,
  });
  s.save(
    revisions,
    { released_at: revision.released_at ?? at, released_by: g.actor.userId },
    revision,
  );
  if (revision.status_code === "IFC")
    s.save(drawings, { current_revision_id: revision.id }, s.find(drawings, drawing.id));
  const holders = old.flatMap((x) => copiesOf(g, x.id));
  for (const x of old) {
    s.save(revisions, { superseded_at: at, superseded_by_id: revision.id }, x);
    supersedeCopies(g, x.id, at);
    closeElements(g, x.id, revision.id, at);
    emit(g.deps, g.actor, "engg.revision.superseded", {
      ...drawingFields(drawing, x),
      byRevisionId: revision.id,
      byRevision: revision.revision,
      at,
    });
  }
  // Who holds a copy of the old revision gets one of the new revision, unless
  // the person has left the project or the firm is no longer a partner.
  sendCopies(
    g,
    s.find(revisions, revision.id),
    holders
      .filter((c) => c.state !== "SUPERSEDED" && stillHere(g, c))
      .map((c) => ({
        personId: c.holder_id,
        partnerId: c.partner_id,
        name: c.holder_name,
        place: c.place,
      })),
  );
  emit(g.deps, g.actor, "engg.revision.released", {
    ...drawingFields(drawing, revision),
    scope,
    wbsCodes: codes,
    supersedes: old.map((x) => x.id),
    releasedAt: at,
    constraintIds: waitedFor(g, revision),
  });
  return id;
}
// The constraints of the look-ahead that this revision meets: they wait for this
// drawing, and for no later revision of it than this one.
const waitedFor = (g, revision) =>
  revision.status_code === "IFC"
    ? g.s
        .all(
          `SELECT l.code FROM engg_drawing_links l WHERE l.company_id=? AND l.drawing_id=? AND l.kind='CONSTRAINT' AND l.deleted_at IS NULL
           AND (l.needed_revision IS NULL OR ?>=(SELECT n.sequence FROM engg_drawing_revisions n WHERE n.drawing_id=l.drawing_id AND n.revision=l.needed_revision AND n.deleted_at IS NULL))`,
          g.s.c,
          revision.drawing_id,
          revision.sequence,
        )
        .map((x) => x.code)
    : [];
// The Project Manager gives an approved revision to the whole project or to
// named WBS codes. A second release can widen the first one.
export function releaseRevision(deps, r) {
  const g = revisionScope(deps, r.actor, r.params.id, drawingRelease, flag),
    { revision } = g,
    { scope, wbsCodes, note } = r.body ?? {},
    codes =
      scope === "WBS"
        ? [...new Set(listOf(wbsCodes, "Check the WBS codes"))]
        : [];
  check(managesRelease(g), 403, "Only the Project Manager releases a drawing");
  check(revision.state === "APPROVED", 409, "Approve this revision first");
  check(!revision.superseded_at, 409, "A newer revision is in use");
  check(["PROJECT", "WBS"].includes(scope), 422, "Choose who gets the drawing");
  check(
    scope === "PROJECT" ||
      (codes.length > 0 &&
        codes.every(
          (code) =>
            valid(code) &&
            g.s.one(
              "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
              g.s.c,
              g.projectId,
              code,
            ),
        )),
    422,
    "Check the WBS codes",
  );
  check(
    !releasesOf(g, revision.id).some((x) => x.scope === "PROJECT"),
    409,
    "This revision is already with the whole project",
  );
  return atomic(deps.db, () =>
    release(g, {
      scope,
      codes,
      note: textOf(note, "The note is too long", { most: 500 }),
    }),
  );
}
export const releasesOf = (g, revisionId) =>
  g.s
    .all(
      "SELECT * FROM engg_releases WHERE company_id=? AND revision_id=? AND deleted_at IS NULL ORDER BY released_at",
      g.s.c,
      revisionId,
    )
    .map((x) => ({ ...x, wbsCodes: JSON.parse(x.wbs_codes) }));
// Is this revision out for the work of these WBS codes? A code covers the codes
// under it.
export function releasedFor(g, revision, wbsCodes) {
  if (!isReleased(revision)) return false;
  const all = releasesOf(g, revision.id);
  if (!all.length || all.some((x) => x.scope === "PROJECT")) return true;
  const out = all.flatMap((x) => x.wbsCodes);
  return wbsCodes.some((code) =>
    out.some((x) => code === x || code.startsWith(x + ".")),
  );
}
