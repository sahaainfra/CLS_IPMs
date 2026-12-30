// One drawing with its revisions, and two revisions side by side.
import {
  approvalFlag,
  copyAcknowledge,
  drawingCreate,
  drawingView,
  issueType,
  registerFlag as flag,
  releaseFlag,
  responses,
  statusCodes,
  transmittalView,
  unreleasedView,
  withdrawalType,
} from "../../../shared/engg.js";
import { waitsForRelease } from "../../../shared/enggRegister.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { banded } from "../../platform/files/band.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { copiesOf, copyWord } from "./copies.js";
import { elementRows } from "./elements.js";
import { noteOpening } from "./fileOpens.js";
import { blockedBy, releasesOf } from "./issue.js";
import { instanceOf, protocolOf } from "./papers.js";
import { bandOf, linksOf, revisionWord, waitsAtClient } from "./register.js";
import { fileUrl } from "./registerList.js";
import { canWithdraw, withdrawalOf } from "./withdrawals.js";
import {
  drawings,
  inUse,
  isReleased,
  managesRelease,
  may,
  maySee,
  partnerName,
  recordScope,
  revisions,
  revisionScope,
  revisionsOf,
} from "./service.js";
// The page opens by the drawing, by its number, or by one of its revisions: a
// link to a revision that was replaced since still finds its drawing.
function find(deps, actor, asked) {
  check(actor?.userId, 401, "Sign in required");
  check(valid(asked), 404, "Record not found");
  const s = store(deps, actor),
    revision = s.find(revisions, asked),
    id =
      revision?.drawing_id ??
      s.one(
        "SELECT id FROM engg_drawings WHERE company_id=? AND (id=? OR drawing_no=? COLLATE NOCASE) AND deleted_at IS NULL",
        s.c,
        asked,
        asked,
      )?.id,
    { row: drawing, ...g } = recordScope(deps, actor, drawings, id, drawingView, flag),
    all = revisionsOf(g, drawing.id),
    seen = all.filter((r) => maySee(g, r));
  check(seen.length || may(g, unreleasedView), 404, "Record not found");
  check(!revision || maySee(g, revision), 404, "Record not found");
  return { g, drawing, all, seen, asked: revision?.id ?? null };
}
const nameOf = (g, id) =>
  id
    ? (g.s.one("SELECT name FROM iam_users WHERE company_id=? AND id=?", g.s.c, id)?.name ?? null)
    : null;
function tell(g, r, all) {
  const letter = r.state === "DRAFT" ? waitsAtClient(g, r.id) : null,
    next = r.superseded_by_id && all.find((x) => x.id === r.superseded_by_id);
  return {
    id: r.id,
    revision: r.revision,
    statusCode: r.status_code,
    status: statusCodes[r.status_code],
    state: r.state,
    word: revisionWord(g, r, letter),
    usable: inUse(r),
    receivedOn: r.received_on,
    issuedAt: r.issued_at,
    releasedAt: r.released_at,
    note: r.note,
    fileUrl: fileUrl(r),
    client: r.client_response && {
      code: r.client_response,
      word: responses[r.client_response],
      on: r.client_response_at,
      note: r.client_response_note,
    },
    withClient: letter && {
      reference: letter.reference,
      party: letter.party_name,
      sentOn: letter.sent_on,
      dueOn: letter.due_on,
    },
    superseded: r.superseded_at
      ? { at: r.superseded_at, byId: next?.id ?? null, by: next?.revision ?? null }
      : null,
    withdrawn: r.withdrawn_at ? { at: r.withdrawn_at, why: r.withdrawn_reason } : null,
  };
}
export function drawingPage(deps, r) {
  const { g, drawing, all, seen, asked } = find(deps, r.actor, r.params.id),
    maker = may(g, drawingCreate),
    current = seen.find(inUse) ?? null,
    newer = all.find(
      (x) =>
        x.state === "APPROVED" &&
        !isReleased(x) &&
        !x.superseded_at &&
        x.sequence > (current?.sequence ?? -1),
    ),
    approvals = isEnabled(deps.db, approvalFlag, deps.config.mode, r.actor.companyId),
    releases = isEnabled(deps.db, releaseFlag, deps.config.mode, r.actor.companyId),
    links = linksOf(g, drawing.id),
    shown = current ?? seen[0] ?? null,
    pictures = new Set(
      g.s
        .all(
          "SELECT id FROM core_files WHERE company_id=? AND mime LIKE 'image/%' AND id IN (SELECT value FROM json_each(?))",
          g.s.c,
          JSON.stringify(seen.map((x) => x.file_id)),
        )
        .map((x) => x.id),
    );
  return {
    id: drawing.id,
    projectId: drawing.project_id,
    number: drawing.drawing_no,
    title: drawing.title,
    discipline: drawing.discipline,
    package: drawing.package,
    location: drawing.location,
    size: drawing.sheet_size,
    scale: drawing.scale,
    originator: partnerName(g.s, drawing.originator_id),
    word: shown ? revisionWord(g, shown) : "Not usable",
    currentId: current?.id ?? null,
    asked,
    // Not which revision, and nothing of its file.
    notice: newer && !maySee(g, newer) ? waitsForRelease : null,
    links: links
      .filter((l) => l.kind !== "CONSTRAINT")
      .map(({ kind, code, name }) => ({ kind, code, name })),
    revisions: seen.map((x) => {
      const out = releasesOf(g, x.id),
        open = x.state === "APPROVED" && !x.superseded_at,
        stop = maker && x.state === "DRAFT" ? blockedBy(g, drawing, x) : null,
        withdrawal = approvals ? withdrawalOf(g, x.id) : null;
      return {
        ...tell(g, x, all),
        pictureUrl: pictures.has(x.file_id) ? fileUrl(x) + "?variant=preview" : null,
        sentBack: maker ? x.sent_back : null,
        // Why it cannot go for approval yet.
        stop,
        waitingWith:
          x.state === "SUBMITTED"
            ? (protocolOf(g, issueType, x.id)?.waitingWith?.names ?? [])
            : [],
        // The papers of this revision, the newest first.
        papers: [
          [withdrawalType, withdrawal?.id],
          [issueType, x.id],
        ]
          .filter(([type, id]) => id && instanceOf(g, type, id))
          .map(([docType, docId]) => ({ docType, docId })),
        withdrawal: withdrawal && {
          state: withdrawal.state,
          reason: withdrawal.reason,
          sentBack: maker ? withdrawal.sent_back : null,
        },
        releases: out.map((o) => ({
          id: o.id,
          scope: o.scope,
          wbsCodes: o.wbsCodes,
          note: o.note,
          at: o.released_at,
          by: nameOf(g, o.released_by),
        })),
        can: {
          submit:
            maker &&
            x.state === "DRAFT" &&
            !stop &&
            !all.some((y) => y.sequence > x.sequence && y.state === "APPROVED"),
          file:
            maker &&
            (x.state === "DRAFT" || (x.source === "EARLIER" && !x.file_id)),
          withdraw: maker && approvals && canWithdraw(g, x),
          elements: maker && !x.superseded_at && x.state !== "WITHDRAWN",
          release:
            releases &&
            open &&
            managesRelease(g) &&
            !out.some((o) => o.scope === "PROJECT"),
        },
      };
    }),
    copies: may(g, transmittalView) && shown ? copyRows(g, shown) : null,
    elements: elementRows(g, { drawingId: drawing.id }),
    // The WBS codes of the release sheet: those of the drawing and its work.
    wbs: managesRelease(g) ? workOf(g, drawing.id) : [],
    can: { revise: maker, compare: seen.length > 1 },
  };
}
function copyRows(g, revision) {
  return copiesOf(g, revision.id)
    .filter((c) => c.state !== "SUPERSEDED" || revision.superseded_at)
    .map((c) => ({
      id: c.id,
      name: c.holder_name,
      role: c.holder_id ? (g.s.person(c.holder_id)?.designation ?? null) : null,
      place: c.place,
      sentAt: c.sent_at,
      at: c.acknowledged_at,
      device: c.device,
      word: copyWord(g, c),
      mine:
        c.state === "SENT" &&
        c.holder_id === g.actor.userId &&
        may(g, copyAcknowledge),
    }));
}
const workOf = (g, drawingId) =>
  g.s.all(
    `SELECT DISTINCT w.code,w.name FROM engg_drawing_links l JOIN proj_wbs w ON w.company_id=l.company_id AND w.project_id=l.project_id AND w.deleted_at IS NULL
      AND (w.code=l.code OR w.code IN (SELECT a.wbs_code FROM plan_activities a WHERE a.company_id=l.company_id AND a.project_id=l.project_id AND a.code=l.code AND a.deleted_at IS NULL))
     WHERE l.company_id=? AND l.drawing_id=? AND l.kind IN ('WBS','ACTIVITY') AND l.deleted_at IS NULL ORDER BY w.code`,
    g.s.c,
    drawingId,
  );
// ---------- two revisions ----------
export function compareRevisions(deps, r) {
  const { from, to } = r.query ?? {},
    first = find(deps, r.actor, from),
    { g, drawing, all, seen } = first,
    pair = [from, to].map((id) => seen.find((x) => x.id === id));
  check(pair.every(Boolean) && from !== to, 422, "Choose two revisions of one drawing");
  pair.sort((a, b) => a.sequence - b.sequence);
  const [old, now] = pair.map((x) => tell(g, x, all)),
    codes = pair.map(
      (x) =>
        new Set(
          g.s
            .all(
              "SELECT code FROM engg_elements WHERE company_id=? AND revision_id=? AND deleted_at IS NULL ORDER BY length(code),code",
              g.s.c,
              x.id,
            )
            .map((e) => e.code),
        ),
    );
  return {
    drawingId: drawing.id,
    number: drawing.drawing_no,
    title: drawing.title,
    from: old,
    to: now,
    changed: ["statusCode", "receivedOn", "issuedAt", "note", "word"].filter(
      (k) => old[k] !== now[k],
    ),
    elements: {
      added: [...codes[1].difference(codes[0])],
      removed: [...codes[0].difference(codes[1])],
      same: codes[0].intersection(codes[1]).size,
    },
  };
}
// ---------- the file ----------
// The file of a revision under an address that stays. A replaced one comes with
// its band on every page.
export async function revisionFile(deps, r) {
  const { s, revision } = revisionScope(deps, r.actor, r.params.id, drawingView, flag),
    band = bandOf({ s }, revision),
    kind = r.query?.variant ?? "original";
  check(revision.file_id, 404, "No file yet");
  check(["original", "preview"].includes(kind), 422, "Check the filter");
  const all = files(deps),
    x = all.get(r.actor, revision.file_id),
    link = kind === "preview" ? x.previewUrl : x.downloadUrl;
  check(link, 404, "No picture of this file");
  const file = all.download(
    r.actor,
    revision.file_id,
    Object.fromEntries(new URL(link, "http://erp").searchParams),
  );
  if (kind === "original") noteOpening({ deps, actor: r.actor, s }, revision);
  // The revision says it, not the record that let the person read the file.
  return band ? banded(file, band) : file;
}
