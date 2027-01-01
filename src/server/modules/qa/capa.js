// The corrective and preventive actions of an NCR: what is done so that it does not come
// again, by whom and until when. The one who has an action closes it with what was done. A
// Major or Critical NCR stays open while a corrective action is open.
import {
  actionKinds,
  ncrCreate,
  ncrDecide,
  ncrDone,
  ncrFlag,
  ncrView,
  serious,
} from "../../../shared/qa.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { may, nameOf, personOf, photosOf, sameVersion } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { linkPhotos, oneOf, qaRecord } from "./service.js";
export const actions = "qa_capa_actions";
const ncrs = "qa_ncrs";
export const actionsOf = (g, id) =>
  g.s.all(
    `SELECT * FROM ${actions} WHERE company_id=? AND ncr_id=? AND deleted_at IS NULL ORDER BY kind,due_on,created_at`,
    g.s.c,
    id,
  );
// The open corrective actions that keep an NCR from its closure.
export const openActions = (g, row) =>
  serious(row.severity)
    ? actionsOf(g, row.id).filter((a) => a.kind === "CORRECTIVE" && a.state === "OPEN")
    : [];
export function nothingOpen(g, row) {
  const open = openActions(g, row);
  check(!open.length, 409, "A corrective action is open: " + (open[0]?.action ?? "").slice(0, 120));
}
const mayEnd = (g, a) => a.state === "OPEN" && (a.owner_id === g.actor.userId || may(g, ncrDecide));
export const actionView = (g, a) => ({
  id: a.id,
  version: a.version,
  kind: a.kind,
  kindWord: actionKinds[a.kind],
  action: a.action,
  owner: nameOf(g.s, a.owner_id),
  ownerId: a.owner_id,
  dueOn: a.due_on,
  state: a.state,
  late: a.state === "OPEN" && a.due_on < g.day,
  evidence: a.evidence,
  photoIds: JSON.parse(a.photo_ids_json),
  doneBy: a.done_by && nameOf(g.s, a.done_by),
  doneAt: a.done_at,
  canEnd: mayEnd(g, a),
});
const list = (g, id) => ({ actions: actionsOf(g, id).map((a) => actionView(g, a)) });
// GET qa/ncrs/:id/people : who can be given an action of this NCR.
export function actionPeople(deps, { actor, params }) {
  const { row: _row, ...g } = qaRecord(deps, actor, ncrs, params?.id, ncrCreate, ncrFlag);
  return g.s
    .all("SELECT id,name FROM iam_users WHERE company_id=? AND deleted_at IS NULL ORDER BY name", g.s.c)
    .filter(({ id }) => {
      const person = g.s.person(id);
      return person && can(person, ncrView, { projectId: g.projectId });
    });
}
export function addAction(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, ncrs, params?.id, ncrCreate, ncrFlag);
  check(!ncrDone.includes(row.status), 409, "This NCR is closed");
  const owner = personOf(g, b.ownerId, ncrView, "Choose a person of this project");
  check(owner, 422, "Choose a person of this project");
  return atomic(deps.db, () => {
    g.s.save(actions, {
      project_id: g.projectId,
      ncr_id: row.id,
      kind: oneOf(b.kind, actionKinds, "Choose corrective or preventive"),
      action: textOf(b.action, "Write what is done", { needed: true, most: 500 }),
      owner_id: owner.userId,
      due_on: dayOf(b.dueOn, "Check the date", { needed: true }),
    });
    return list(g, row.id);
  });
}
export function endAction(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, actions, params?.id, ncrView, ncrFlag);
  sameVersion(row, b, () => actionView(g, row));
  check(row.state === "OPEN", 409, "This action is done already");
  check(mayEnd(g, row), 403, "Quality access denied");
  const photos = photosOf(g, b.photoIds),
    evidence = textOf(b.evidence, "Write what was done", { needed: true, most: 1000 });
  return atomic(deps.db, () => {
    linkPhotos(g, actions, row.id, photos);
    g.s.save(
      actions,
      {
        state: "DONE",
        evidence,
        photo_ids_json: JSON.stringify(photos),
        done_by: actor.userId,
        done_at: instant(deps),
      },
      row,
    );
    return list(g, row.ncr_id);
  });
}
export const routes = [
  ["get", "/qa/ncrs/:id/people", ncrCreate, actionPeople],
  ["post", "/qa/ncrs/:id/actions", ncrCreate, addAction, 201],
  ["post", "/qa/ncr-actions/:id/done", ncrView, endAction],
];
