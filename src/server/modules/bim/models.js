// The register: a model of one building and discipline, its versions, and what
// belongs to it. A version gets its file from a finished upload.
import {
  canBeSent,
  disciplines,
  modelFileKind,
  modelManage,
  modelRelease,
  modelStates,
  modelView,
  releaseType,
  versionMoves,
} from "../../../shared/bim.js";
import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { unreleasedView } from "../../../shared/engg.js";
import { isReleased } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { versionFields } from "./events.js";
import { sheetOn } from "./requirements.js";
import {
  bimScope,
  chosenProjects,
  listOf,
  may,
  maySee,
  models,
  modelScope,
  openJob,
  partnerName,
  partnerOf,
  personName,
  releasedOf,
  reportRow,
  seesUnreleased,
  textOf,
  uploads,
  usesBim,
  versionDrawings,
  versions,
  versionsOf,
} from "./service.js";
import { openUploads } from "./uploads.js";
// ---------- the list ----------
// The version that a row of the list speaks of: the newest one that this person
// may see. `released` is the one that the site works with.
const shownVersion = `SELECT v.id FROM bim_model_versions v WHERE v.model_id=m.id AND v.deleted_at IS NULL
 AND (v.state IN ('RELEASED','SUPERSEDED') OR m.project_id IN (SELECT value FROM json_each(?))) ORDER BY v.version_no DESC LIMIT 1`;
export function list(deps, r) {
  const { actor, query: q = {} } = r,
    { s, projects } = chosenProjects(deps, actor, q.projectId),
    page = Number(q.page ?? 1),
    size = Number(q.size ?? 25),
    codes = projects.map((p) => p.code),
    // Where this person sees the versions that are not released.
    early = codes.filter((projectId) => seesUnreleased({ actor, projectId }));
  check(
    Number.isSafeInteger(page) && page >= 1 && Number.isSafeInteger(size) && size >= 1 && size <= 200,
    422,
    "Check the page",
  );
  check(!q.discipline || Object.hasOwn(disciplines, q.discipline), 422, "Choose a discipline");
  check(!q.state || Object.hasOwn(modelStates, q.state), 422, "Check the status");
  check(!q.q || (typeof q.q === "string" && q.q.length <= 100), 422, "Check the search words");
  // A site that sees released versions only does not learn of a model without one.
  const args = [JSON.stringify(early), s.c, JSON.stringify(codes)],
    where = [
      "m.company_id=? AND m.project_id IN (SELECT value FROM json_each(?)) AND m.deleted_at IS NULL",
      "(v.id IS NOT NULL OR m.project_id IN (SELECT value FROM json_each(?)))",
      "m.state=?",
    ];
  args.push(JSON.stringify(early), q.state || "ACTIVE");
  if (q.discipline) {
    where.push("m.discipline=?");
    args.push(q.discipline);
  }
  if (q.q?.trim()) {
    where.push("(instr(lower(m.title),lower(?))>0 OR instr(lower(m.building),lower(?))>0)");
    args.push(q.q.trim(), q.q.trim());
  }
  const from = `FROM bim_models m LEFT JOIN bim_model_versions v ON v.id=(${shownVersion})
   LEFT JOIN mdm_catalog a ON a.id=m.author_id LEFT JOIN iam_users u ON u.id=v.created_by AND u.company_id=m.company_id
   WHERE ${where.join(" AND ")}`;
  const total = s.one("SELECT count(*) n " + from, ...args).n,
    rows = s.all(
      `SELECT m.id,m.project_id AS projectId,m.title,m.building,m.discipline,m.state AS modelState,a.name AS author,
        v.id AS versionId,v.version_no AS versionNo,v.state,v.sent,v.size_bytes AS size,u.name AS sentBy,v.created_at AS sentAt,
        (SELECT x.version_no FROM bim_model_versions x WHERE x.model_id=m.id AND x.state='RELEASED' AND x.deleted_at IS NULL) AS releasedNo
       ${from} ORDER BY m.project_id,m.building,m.title,m.id LIMIT ? OFFSET ?`,
      ...args,
      size,
      (page - 1) * size,
    );
  return {
    projects,
    rows: rows.map((x) => ({ ...x, sent: !!x.sent })),
    total,
    page,
    size,
    // Somebody who may add a model does so in one of these projects.
    canAdd: codes.filter((projectId) => can(actor, modelManage, { projectId })),
    canSettings: can(actor, "bim.settings"),
  };
}
// ---------- a model ----------
// The location of Step 11 is the site. The building stands beside it in words,
// because the locations of the projects have no buildings and floors yet.
function modelInput(g, b) {
  const site = b.siteId ? g.s.find("proj_sites", b.siteId) : null,
    author = partnerOf(g, b.authorId, "Choose the author firm");
  check(!b.siteId || site?.project_id === g.projectId, 422, "Choose the location");
  check(Object.hasOwn(disciplines, b.discipline), 422, "Choose a discipline");
  return {
    title: textOf(b.title, "Write the name of the model", { needed: true, most: 120 }),
    building: textOf(b.building, "Write the building or area", { needed: true, most: 80 }),
    site_id: site?.id ?? null,
    discipline: b.discipline,
    author_id: author?.id ?? null,
    lod: textOf(b.lod, "Check the level of detail", { most: 40 }),
  };
}
const freeTitle = (g, title, id = "") =>
  check(
    !g.s.one(
      "SELECT 1 FROM bim_models WHERE company_id=? AND project_id=? AND title=? COLLATE NOCASE AND id<>? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      title,
      id,
    ),
    409,
    "A model with this name is already in the register",
  );
export function createModel(deps, actor, b) {
  const g = bimScope(deps, actor, b?.projectId, modelManage),
    input = modelInput(g, b);
  return atomic(deps.db, () => {
    freeTitle(g, input.title);
    return g.s.save(models, { project_id: g.projectId, ...input });
  });
}
function putModel(deps, r) {
  const b = r.body ?? {},
    g = modelScope(deps, r.actor, r.params.id, modelManage),
    { model } = g,
    input = modelInput(g, b),
    state = b.state ?? model.state;
  check(Object.hasOwn(modelStates, state), 422, "Check the status");
  check(b.version === model.version, 409, "Record changed");
  return atomic(deps.db, () => {
    freeTitle(g, input.title, model.id);
    check(
      state === "ACTIVE" || !versionsOf(g, model.id).some((v) => v.sent),
      409,
      "A version of this model waits for approval",
    );
    g.s.save(models, { ...input, state }, model);
    return record(deps, r.actor, model.id);
  });
}
// What the form of a model offers.
function formOptions(deps, r) {
  const g = bimScope(deps, r.actor, r.query?.projectId, modelManage);
  return {
    sites: g.s.all(
      "SELECT id,name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      g.s.c,
      g.projectId,
    ),
    buildings: g.s
      .all(
        "SELECT DISTINCT building FROM bim_models WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY building",
        g.s.c,
        g.projectId,
      )
      .map((x) => x.building),
    firms: g.s.all(
      "SELECT id,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
      g.s.c,
    ),
    drawings: drawingChoices(g),
  };
}
// A revision of a drawing is not told before its release, here as on the pages
// of the drawings.
const seesDrawing = (g, revision) => isReleased(revision) || may(g, unreleasedView);
const drawingChoices = (g) =>
  g.s
    .all(
      `SELECT r.id,r.state,r.source,r.released_at,d.drawing_no AS number,d.title,r.revision FROM engg_drawings d JOIN engg_drawing_revisions r ON r.drawing_id=d.id
       WHERE d.company_id=? AND d.project_id=? AND d.deleted_at IS NULL AND r.deleted_at IS NULL AND r.state<>'WITHDRAWN' ORDER BY d.drawing_no,r.sequence DESC`,
      g.s.c,
      g.projectId,
    )
    .filter((x) => seesDrawing(g, x))
    .map(({ id, number, title, revision }) => ({ id, number, title, revision }));
// ---------- versions ----------
// The reading of the file is a process of its own (ERP-463). It registers itself
// as deps.bimReader. Without it no file is read, and a person checks the version.
const reader = (deps) => (typeof deps.bimReader === "function" ? deps.bimReader : null);
// The one door for a change of the state of a version, but for the release.
export function moveVersion(g, version, state, reason = null) {
  check(
    versionMoves[version.state]?.includes(state) && !version.sent,
    409,
    "This version cannot change its state now",
  );
  g.s.save(versions, { state, state_reason: reason }, version);
  const now = g.s.find(versions, version.id);
  emit(g.deps, g.actor, "bim.version.state_changed", {
    ...versionFields(now),
    from: version.state,
    state,
  });
  return now;
}
export function addVersion(deps, actor, modelId, b, key) {
  const g = modelScope(deps, actor, modelId, modelManage),
    { model, s } = g,
    upload = s.find(uploads, String(b?.uploadId ?? "")),
    note = textOf(b?.note, "The note is too long", { most: 500 }),
    drawings = [
      ...new Set(listOf(b?.drawingRevisionIds, "Choose a drawing from the register")),
    ];
  check(model.state === "ACTIVE", 409, "This model is retired");
  check(
    upload?.created_by === s.me &&
      upload.project_id === g.projectId &&
      (upload.model_id ?? model.id) === model.id,
    422,
    "Choose the uploaded file",
  );
  check(upload.state !== "USED", 409, "This file is in the register already");
  check(upload.state === "STORED", 409, "Finish the upload first");
  check(
    drawings.every((id) => {
      const revision = valid(id) && s.find("engg_drawing_revisions", id);
      return revision?.project_id === g.projectId && seesDrawing(g, revision);
    }),
    422,
    "Choose a drawing from the register",
  );
  return atomic(deps.db, () => {
    const all = versionsOf(g, model.id),
      same = all.find((v) => v.file_hash === upload.sha256);
    check(!same, 409, "This file is version " + same?.version_no + " of the model already");
    const id = s.save(versions, {
      project_id: g.projectId,
      model_id: model.id,
      version_no: (all[0]?.version_no ?? 0) + 1,
      file_id: upload.file_id,
      file_name: upload.name,
      file_hash: upload.sha256,
      size_bytes: upload.size_bytes,
      schema_name: upload.schema_name,
      software: upload.software,
      note,
    });
    for (const revisionId of drawings)
      s.save(versionDrawings, {
        project_id: g.projectId,
        version_id: id,
        revision_id: revisionId,
      });
    s.save(uploads, { state: "USED" }, upload);
    files(deps).attach(
      actor,
      {
        entityType: versions,
        entityId: id,
        fileId: upload.file_id,
        kind: modelFileKind,
        caption: model.title,
      },
      (key ?? id) + "-file",
    );
    const version = s.find(versions, id);
    emit(deps, actor, "bim.version.added", versionFields(version));
    const read = reader(deps);
    if (read) read(g, version);
    else moveVersion(g, version, "CHECK");
    return id;
  });
}
// The file of a version follows the version: who may not see it, may not open
// its file either.
export const versionFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    v = s.find(versions, id);
  check(v, 404, "Record not found");
  const g = { deps, actor, s, projectId: v.project_id };
  return {
    projectId: v.project_id,
    canView: usesBim(s, v.project_id) && may(g, modelView) && maySee(g, v),
    canAttach: may(g, modelManage) && v.state === "UPLOADED",
    canRemove: false,
    attachmentKinds: [modelFileKind],
  };
};
// ---------- the record ----------
const drawingsOf = (g, ids) =>
  Map.groupBy(
    g.s.all(
      `SELECT x.version_id AS versionId,r.id,r.state,r.source,r.released_at,d.drawing_no AS number,d.title,r.revision,r.superseded_at AS superseded
       FROM bim_version_drawings x JOIN engg_drawing_revisions r ON r.id=x.revision_id JOIN engg_drawings d ON d.id=r.drawing_id
       WHERE x.company_id=? AND x.version_id IN (SELECT value FROM json_each(?)) AND x.deleted_at IS NULL ORDER BY d.drawing_no,r.sequence`,
      g.s.c,
      JSON.stringify(ids),
    )
      .filter((x) => seesDrawing(g, x))
      .map(({ state: _s, source: _r, released_at: _a, ...x }) => x),
    (x) => x.versionId,
  );
const said = {
  submit: "Sent for release",
  resubmit: "Sent for release",
  return: "Sent back",
};
function historyOf(g, model, shown) {
  const rows = [
    { what: "Model added", by: personName(g.s, model.created_by), at: model.created_at },
  ];
  for (const v of shown) {
    rows.push({
      what: "Version added",
      no: v.version_no,
      by: personName(g.s, v.created_by),
      at: v.created_at,
      words: v.note,
    });
    if (v.released_at)
      rows.push({ what: "Released", no: v.version_no, by: personName(g.s, v.released_by), at: v.released_at });
    if (v.superseded_at)
      rows.push({
        what: "Replaced",
        no: v.version_no,
        by: personName(g.s, v.updated_by),
        at: v.superseded_at,
      });
  }
  // Who sent and who sent back is for those who see a version before its release.
  if (seesUnreleased(g))
    for (const h of g.s.all(
      `SELECT h.action,h.actor_name AS by,h.created_at AS at,h.comment,v.version_no AS no FROM wf_history h
       JOIN wf_instances i ON i.id=h.instance_id JOIN bim_model_versions v ON v.id=i.doc_id
       WHERE i.company_id=? AND i.doc_type=? AND v.model_id=? ORDER BY h.ordinal`,
      g.s.c,
      releaseType,
      model.id,
    ))
      if (h.action !== "approve")
        rows.push({ what: said[h.action], no: h.no, by: h.by, at: h.at, words: h.comment });
  return rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
export function record(deps, actor, id) {
  const g = modelScope(deps, actor, id),
    { model, s } = g,
    all = versionsOf(g, model.id),
    shown = all.filter((v) => maySee(g, v)),
    early = seesUnreleased(g);
  // Without a released version the site does not learn of the model.
  check(shown.length || early, 403, "No version of this model is released yet");
  const drawings = drawingsOf(g, shown.map((v) => v.id)),
    released = releasedOf(g, model.id),
    manage = may(g, modelManage) && model.state === "ACTIVE",
    disk = files(deps);
  return {
    id: model.id,
    version: model.version,
    projectId: model.project_id,
    project: s.one("SELECT name FROM proj_projects WHERE company_id=? AND code=?", s.c, model.project_id).name,
    title: model.title,
    building: model.building,
    siteId: model.site_id,
    site: model.site_id ? s.find("proj_sites", model.site_id)?.name : null,
    discipline: model.discipline,
    authorId: model.author_id,
    author: partnerName(s, model.author_id),
    lod: model.lod,
    state: model.state,
    releasedId: released?.id ?? null,
    // The page says that nobody has read the elements, while that is so.
    reads: !!reader(deps),
    versions: shown.map((v) => ({
      id: v.id,
      no: v.version_no,
      state: v.state,
      reason: v.state_reason,
      sent: !!v.sent,
      sentBack: v.sent_back,
      file: v.file_name,
      hash: v.file_hash,
      size: v.size_bytes,
      schema: v.schema_name,
      software: v.software,
      note: v.note,
      by: personName(s, v.created_by),
      at: v.created_at,
      releasedAt: v.released_at,
      releasedBy: personName(s, v.released_by),
      supersededAt: v.superseded_at,
      url: disk.get(actor, v.file_id).downloadUrl,
      drawings: (drawings.get(v.id) ?? []).map(({ versionId: _, superseded, ...d }) => ({
        ...d,
        superseded: !!superseded,
      })),
      // read: its elements are in the ERP. job: its file waits or is being read.
      read: !!reportRow(s, v.id),
      job: openJob(s, v.id)?.state ?? null,
      canRead:
        manage &&
        !v.sent &&
        !openJob(s, v.id) &&
        (["RELEASED", "SUPERSEDED"].includes(v.state) ? !reportRow(s, v.id) : true),
      canSend:
        manage &&
        !v.sent &&
        canBeSent.includes(v.state) &&
        !(released && released.version_no > v.version_no),
      // The approval of a version stands beside it for those who may see it.
      approval:
        early &&
        !!s.one(
          "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
          s.c,
          releaseType,
          v.id,
        ),
    })),
    others: s
      .all(
        `SELECT m.id,m.title,m.discipline,(SELECT max(v.version_no) FROM bim_model_versions v WHERE v.model_id=m.id AND v.state='RELEASED' AND v.deleted_at IS NULL) AS releasedNo
         FROM bim_models m WHERE m.company_id=? AND m.project_id=? AND m.building=? AND m.id<>? AND m.state='ACTIVE' AND m.deleted_at IS NULL ORDER BY m.title`,
        s.c,
        g.projectId,
        model.building,
        model.id,
      )
      .filter((x) => early || x.releasedNo),
    history: historyOf(g, model, shown),
    uploads: manage ? openUploads(g, model.id) : [],
    sheet: sheetOn(s),
    canManage: may(g, modelManage),
    canAddVersion: manage,
    canRelease: may(g, modelRelease),
    today: instant(deps),
  };
}
const send = (deps, r) => record(deps, r.actor, r.params.id);
export const routes = [
  ["get", "/bim/models", modelView, list],
  ["get", "/bim/model-options", modelManage, formOptions],
  [
    "post",
    "/bim/models",
    modelManage,
    (deps, r) => record(deps, r.actor, createModel(deps, r.actor, r.body)),
    201,
  ],
  ["get", "/bim/models/:id", modelView, send],
  ["put", "/bim/models/:id", modelManage, putModel],
  [
    "post",
    "/bim/models/:id/versions",
    modelManage,
    (deps, r, key) => {
      addVersion(deps, r.actor, r.params.id, r.body, key);
      return record(deps, r.actor, r.params.id);
    },
    201,
  ],
];
