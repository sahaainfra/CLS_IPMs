// Controlled copies: who holds which revision, and who said that it arrived.
import { emit } from "../../platform/events/index.js";
import {
  copyAcknowledge,
  transmittalCreate,
  transmittalFlag as flag,
} from "../../../shared/engg.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant } from "../updates/store.js";
import { drawingFields } from "./events.js";
import { optionOf } from "./options.js";
import {
  drawings,
  isReleased,
  may,
  partnerOf,
  recordScope,
  revisions,
  textOf,
} from "./service.js";
export const copies = "engg_copies";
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
// One copy for each holder: a person of the project, a firm, or a place that is
// only a name. A holder who has this revision already gets no second copy.
export function sendCopies(g, revision, holders, transmittalId = null) {
  if (!holders.length) return [];
  check(isReleased(revision), 409, "Release the drawing before you send copies");
  const has = new Set(
      copiesOf(g, revision.id).map(
        (c) => c.holder_id ?? c.partner_id ?? c.holder_name,
      ),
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
    if (has.has(holder)) continue;
    has.add(holder);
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
  return atomic(deps.db, () => {
    g.s.save(
      copies,
      {
        state: "ACKNOWLEDGED",
        acknowledged_at: at,
        acknowledged_by: actor.userId,
        device,
        photo_id: valid(body?.photoId) ? body.photoId : null,
      },
      row,
    );
    const revision = g.s.find(revisions, row.revision_id),
      drawing = g.s.find(drawings, revision.drawing_id);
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
const recordScopeOfCopy = (deps, actor, id) =>
  recordScope(deps, actor, copies, id, "engg.transmittal.view", flag);
// The word of a copy. After the hours of the setting an open copy is late.
export function copyWord(g, c) {
  if (c.state === "ACKNOWLEDGED") return "Acknowledged";
  if (c.state === "SUPERSEDED") return "Superseded";
  const hours = optionOf(g.s, g.projectId, "engg.copy_ack_hours");
  return Date.parse(c.sent_at) + hours * 3600000 <
    Date.parse(instant(g.deps))
    ? "Late"
    : "To acknowledge";
}
// ERP-085 adds the lists and the acknowledge page here.
export const routes = [
  ["post", "/engg/copies/:id/acknowledge", copyAcknowledge, (d, r) => ({ id: acknowledgeCopy(d, r) })],
];
