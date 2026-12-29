// Controlled copies: who holds which revision, and who said that it arrived.
import { emit } from "../../platform/events/index.js";
import {
  copyAcknowledge,
  transmittalCreate,
  transmittalFlag as flag,
  transmittalView,
} from "../../../shared/engg.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { drawingFields } from "./events.js";
import { optionOf } from "./options.js";
import {
  drawings,
  isReleased,
  listOf,
  may,
  partnerOf,
  recordScope,
  revisions,
  textOf,
} from "./service.js";
export const copies = "engg_copies";
const photoKind = "SITE_FILE";
export const copiesOf = (g, revisionId) =>
  g.s.all(
    "SELECT * FROM engg_copies WHERE company_id=? AND revision_id=? AND deleted_at IS NULL ORDER BY sent_at,holder_name",
    g.s.c,
    revisionId,
  );
const onProject = (g, person) =>
  !!person?.roles.some((r) => !r.projectId || r.projectId === g.projectId);
export const stillHere = (g, copy) =>
  copy.holder_id
    ? onProject(g, g.s.person(copy.holder_id))
    : !copy.partner_id ||
      !!g.s.one(
        "SELECT 1 FROM mdm_catalog WHERE company_id=? AND id=? AND state='APPROVED' AND deleted_at IS NULL",
        g.s.c,
        copy.partner_id,
      );
// The people and firms that a letter names, checked and in one form. A person who
// has no right to acknowledge would hold a copy that stays open for ever.
export const holdersOf = (g, list) =>
  listOf(list ?? undefined, "Choose who gets the copy").map((h) => {
    const person = h?.personId ? g.s.person(h.personId) : null,
      partner = h?.partnerId
        ? partnerOf(g, h.partnerId, "Choose who gets the copy")
        : null;
    check(
      !h?.personId ||
        (onProject(g, person) &&
          can(person, copyAcknowledge, { projectId: g.projectId })),
      422,
      "Choose a person of the site who can acknowledge the copy",
    );
    return {
      ...(person && { personId: person.userId }),
      ...(partner && { partnerId: partner.id }),
      name:
        person?.name ??
        partner?.name ??
        textOf(h?.name, "Choose who gets the copy", { needed: true }),
      place: textOf(h?.place, "Check the place"),
    };
  });
// One copy for each holder: a person of the project, a firm, or a place that is
// only a name. A holder who has this revision already gets no second copy.
export function sendCopies(g, revision, holders, transmittalId = null) {
  if (!holders.length) return [];
  check(isReleased(revision), 409, "Release the drawing before you send copies");
  check(!revision.superseded_at, 409, "A newer revision is in use");
  const has = new Map(
      copiesOf(g, revision.id).map((c) => [
        c.holder_id ?? c.partner_id ?? c.holder_name,
        c,
      ]),
    ),
    ids = [];
  for (const h of holders) {
    const person = h.personId ? g.s.person(h.personId) : null,
      partner = h.partnerId
        ? partnerOf(g, h.partnerId, "Choose who gets the copy")
        : null;
    check(
      !h.personId || onProject(g, person),
      422,
      "Choose who gets the copy",
    );
    const name =
      person?.name ??
      partner?.name ??
      textOf(h.name, "Choose who gets the copy", { needed: true });
    const holder = person?.userId ?? partner?.id ?? name;
    if (has.has(holder)) {
      // The copy that came with the release belongs to this letter now.
      const old = has.get(holder);
      if (transmittalId && old && !old.transmittal_id)
        g.s.save(copies, { transmittal_id: transmittalId }, old);
      continue;
    }
    has.set(holder, null);
    ids.push(
      g.s.save(copies, {
        project_id: g.projectId,
        revision_id: revision.id,
        transmittal_id: transmittalId,
        holder_id: person?.userId ?? null,
        partner_id: partner?.id ?? null,
        holder_name: name,
        place: textOf(h.place, "Check the place"),
        sent_at: instant(g.deps),
      }),
    );
  }
  return ids;
}
export function supersedeCopies(g, revisionId, at) {
  for (const c of copiesOf(g, revisionId))
    if (c.state !== "SUPERSEDED")
      g.s.save(copies, { state: "SUPERSEDED", superseded_at: at }, c);
}
// The holder says that the copy arrived. The Document Controller records it for
// a firm, which does not sign in.
export function acknowledgeCopy(deps, r) {
  const { actor, body } = r,
    copy = recordScopeOfCopy(deps, actor, r.params.id),
    { row, ...g } = copy;
  check(row.state !== "SUPERSEDED", 409, "A newer revision is in use");
  check(row.state === "SENT", 409, "This copy is already acknowledged");
  check(
    row.holder_id
      ? row.holder_id === actor.userId && may(g, copyAcknowledge)
      : may(g, transmittalCreate),
    403,
    "Only the holder acknowledges a copy",
  );
  const device = body?.device ?? "WEB",
    at = instant(deps);
  check(["WEB", "PHONE"].includes(device), 422, "Check the device");
  const photo = body?.photoId ? g.s.find("core_files", String(body.photoId)) : null;
  check(!body?.photoId || photo, 422, "Take the photo again");
  return atomic(deps.db, () => {
    g.s.save(
      copies,
      {
        state: "ACKNOWLEDGED",
        acknowledged_at: at,
        acknowledged_by: actor.userId,
        device,
        photo_id: photo?.id ?? null,
      },
      row,
    );
    const revision = g.s.find(revisions, row.revision_id),
      drawing = g.s.find(drawings, revision.drawing_id);
    // The photo of the file at the site stays with the copy.
    if (photo) {
      check(photo.mime.startsWith("image/"), 422, "Take the photo again");
      attaching.add(row.id);
      try {
        files(deps).attach(
          actor,
          {
            entityType: copies,
            entityId: row.id,
            fileId: photo.id,
            kind: photoKind,
            caption: drawing.drawing_no + " Rev " + revision.revision,
          },
          "engg-copy-" + row.id,
        );
      } finally {
        attaching.delete(row.id);
      }
    }
    emit(deps, actor, "engg.copy.acknowledged", {
      ...drawingFields(drawing, revision),
      copyId: row.id,
      holderId: row.holder_id,
      holderName: row.holder_name,
      at,
    });
    return row.id;
  });
}
// The photo comes with the acknowledgement, never later.
const attaching = new Set();
export const copyFiles = (deps) => (actor, id) => {
  const row = store(deps, actor).find(copies, id);
  check(row, 404, "Record not found");
  return {
    projectId: row.project_id,
    canView: can(actor, transmittalView, { projectId: row.project_id }),
    canAttach: attaching.has(id),
    canRemove: false,
    attachmentKinds: [photoKind],
  };
};
export const recordScopeOfCopy = (deps, actor, id) =>
  recordScope(deps, actor, copies, id, transmittalView, flag);
// The word of a copy. After the hours of the setting an open copy is late.
export function copyWord(g, c) {
  if (c.state === "ACKNOWLEDGED") return "Acknowledged";
  if (c.state === "SUPERSEDED") return "Superseded";
  return c.sent_at < lateSince(g) ? "Late" : "To acknowledge";
}
// A copy that was sent before this moment, and is still open, is late.
export const lateSince = (g) =>
  new Date(
    Date.parse(instant(g.deps)) -
      optionOf(g.s, g.projectId, "engg.copy_ack_hours") * 3600000,
  ).toISOString();
