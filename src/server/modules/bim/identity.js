// Which element of which version of which model of which project. Picks in the
// viewer, links to the BOQ and the records of quality carry this whole identity,
// and every reader of it comes through this door: the rights of the project are
// checked again each time, and an old version keeps its own identity after a new
// one is released.
import {
  elementKey,
  isElementGuid,
  modelView,
} from "../../../shared/bim.js";
import { check } from "../eng/validators.js";
import { releasedOf, versionScope } from "./service.js";
// A version, and whether it is the one that the site works with now.
export function versionIdentity(deps, actor, versionId, { projectId } = {}) {
  const g = versionScope(deps, actor, versionId),
    { version: v, model } = g,
    released = releasedOf(g, model.id);
  check(!projectId || projectId === v.project_id, 403, "This model belongs to another project");
  return {
    g,
    identity: {
      projectId: v.project_id,
      modelId: model.id,
      model: model.title,
      building: model.building,
      discipline: model.discipline,
      versionId: v.id,
      versionNo: v.version_no,
      state: v.state,
      fileHash: v.file_hash,
      current: released?.id === v.id,
      releasedVersionId: released?.id ?? null,
      releasedVersionNo: released?.version_no ?? null,
      // An older version, or one that is not released, is for reading only. It
      // never stands for a release.
      readOnly: released?.id !== v.id,
    },
  };
}
// One element. The elements are read out of the file by ERP-463, which registers
// deps.bimElements(g, version, guid). Until then nothing is made up here.
export function resolveElement(deps, actor, { projectId, versionId, guid }) {
  check(isElementGuid(guid), 422, "This is not the GUID of an element");
  const { g, identity } = versionIdentity(deps, actor, versionId, { projectId });
  check(
    typeof deps.bimElements === "function",
    409,
    "The elements of this model are not read yet",
  );
  const element = deps.bimElements(g, g.version, guid);
  check(element, 404, "This version has no such element");
  return { ...identity, guid, key: elementKey({ ...identity, guid }), element };
}
export const routes = [
  [
    "get",
    "/bim/versions/:id",
    modelView,
    (deps, r) => versionIdentity(deps, r.actor, r.params.id).identity,
  ],
];
