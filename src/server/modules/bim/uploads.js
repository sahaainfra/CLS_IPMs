// A model file comes in parts of at most 8 MB. A broken upload goes on with the
// parts that are missing, and the hash proves that the whole file arrived.
import {
  MiB,
  modelManage,
  modelMime,
  partLeast,
  partLimit,
  sizeKey,
  wrongFile,
} from "../../../shared/bim.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, offset } from "../updates/store.js";
import { readHeader } from "./fileHeader.js";
import { optionOf } from "./options.js";
import { parts } from "./parts.js";
import { bimScope, models, opened, uploads } from "./service.js";
// An upload that nobody went on with is cleared after this many days.
const keptDays = 14;
const tooLarge = (mb) =>
  Object.assign(
    Error(`The model file is larger than ${mb} MB, the largest that is allowed`),
    { status: 413, limitSaid: true },
  );
export function checkSize(s, size) {
  const mb = optionOf(s, sizeKey);
  check(Number.isSafeInteger(size) && size > 0, 422, "Check the size of the file");
  if (size > mb * MiB) throw tooLarge(mb);
}
const describe = (deps, u) => {
  const disk = parts(deps),
    missing = u.state === "OPEN" ? disk.missing(u) : [];
  return {
    id: u.id,
    projectId: u.project_id,
    modelId: u.model_id,
    name: u.name,
    size: u.size_bytes,
    hash: u.sha256,
    partSize: u.part_bytes,
    partCount: u.part_count,
    state: u.state,
    missing,
    // How much of the file is on the server, in hundredths.
    percent: Math.floor((100 * disk.arrived(u, missing)) / u.size_bytes),
  };
};
// The person who began an upload goes on with it. For anybody else it is not there.
function ownUpload(deps, actor, id) {
  const s = opened(deps, actor),
    u = s.find(uploads, String(id ?? ""));
  check(u && u.created_by === actor.userId, 404, "Upload not found");
  return { ...bimScope(deps, actor, u.project_id, modelManage), u };
}
export const openUploads = (g, modelId) =>
  g.s
    .all(
      "SELECT * FROM bim_uploads WHERE company_id=? AND model_id=? AND created_by=? AND state IN ('OPEN','STORED') AND deleted_at IS NULL ORDER BY created_at DESC",
      g.s.c,
      modelId,
      g.s.me,
    )
    .map((u) => describe(g.deps, u));
function dropUpload(g, u) {
  g.s.save(uploads, { state: "DROPPED" }, u);
  parts(g.deps).drop(u.id);
}
function clearOld(g) {
  const before = offset(g.day, -keptDays);
  for (const u of g.s.all(
    "SELECT * FROM bim_uploads WHERE company_id=? AND project_id=? AND state='OPEN' AND updated_at<? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    before,
  ))
    dropUpload(g, u);
}
export function begin(deps, r) {
  const { actor } = r,
    b = r.body ?? {},
    model = b.modelId ? opened(deps, actor).find(models, String(b.modelId)) : null;
  check(!b.modelId || model, 404, "Record not found");
  const g = bimScope(deps, actor, model?.project_id ?? b.projectId, modelManage),
    { name, size, hash, partSize = partLimit } = b;
  check(!model || model.state === "ACTIVE", 409, "This model is retired");
  check(
    valid(name) && !/[\\/\x00-\x1f]/.test(name) && /\.ifc$/i.test(name.trim()),
    422,
    wrongFile,
  );
  checkSize(g.s, size);
  check(/^[0-9a-f]{64}$/.test(hash ?? ""), 422, "Send the SHA-256 of the file");
  check(
    Number.isSafeInteger(partSize) && partSize >= partLeast && partSize <= partLimit,
    422,
    "One part holds 64 KB to 8 MB",
  );
  return atomic(deps.db, () => {
    clearOld(g);
    const open = g.s.all(
        "SELECT * FROM bim_uploads WHERE company_id=? AND project_id=? AND created_by=? AND coalesce(model_id,'')=? AND state IN ('OPEN','STORED') AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        g.s.me,
        model?.id ?? "",
      ),
      same = open.find((u) => u.sha256 === hash && u.size_bytes === size);
    if (same) return describe(deps, same);
    // Another file for the same model takes the place of the one that stopped.
    if (model) for (const u of open) dropUpload(g, u);
    const id = g.s.save(uploads, {
      project_id: g.projectId,
      model_id: model?.id ?? null,
      name: name.trim(),
      size_bytes: size,
      sha256: hash,
      part_bytes: partSize,
      part_count: Math.ceil(size / partSize),
    });
    return describe(deps, g.s.find(uploads, id));
  });
}
export const status = (deps, r) =>
  describe(deps, ownUpload(deps, r.actor, r.params.id).u);
export async function putPart(deps, req) {
  const { u } = ownUpload(deps, req.actor, req.params.id),
    no = Number(req.params.no),
    length = req.get("Content-Length");
  check(req.is("application/octet-stream"), 415, "Binary part required");
  check(
    Number.isInteger(no) && no >= 1 && no <= u.part_count,
    422,
    "This upload has no such part",
  );
  check(u.state === "OPEN", 409, "This upload is finished");
  if (Number(length) > partLimit)
    throw Object.assign(Error("One part holds at most 8 MB"), {
      status: 413,
      limitSaid: true,
    });
  await parts(deps).write(u, no, req, readHeader);
  return { no, received: true };
}
// The joined file is on the disk: it is checked, moved into the file store and
// written down in one save.
function store(g, u, { file, sha256, head }) {
  check(
    sha256 === u.sha256,
    422,
    "The file that arrived is not the one you chose. Start the upload again",
  );
  const { schema, software } = readHeader(head);
  let back;
  try {
    atomic(g.deps.db, () => {
      const now = g.s.find(uploads, u.id);
      check(now.state === "OPEN", 409, "This upload is finished");
      const saved = files(g.deps).adopt(
        g.actor,
        {
          path: file,
          name: u.name,
          mime: modelMime,
          size: u.size_bytes,
          sha256,
          projectId: u.project_id,
        },
        "bim-upload-" + u.id,
      );
      back = saved.back;
      g.s.save(
        uploads,
        { state: "STORED", file_id: saved.file.id, schema_name: schema, software },
        now,
      );
    });
  } catch (e) {
    back?.();
    throw e;
  }
}
const joining = new Set();
export async function finish(deps, r) {
  const g = ownUpload(deps, r.actor, r.params.id),
    { u } = g,
    disk = parts(deps);
  if (u.state === "OPEN") {
    const missing = disk.missing(u);
    if (missing.length)
      throw Object.assign(
        Error("Parts are missing: " + missing.slice(0, 20).join(", ")),
        { status: 409, iamDetails: { missing } },
      );
    check(!joining.has(u.id), 409, "The parts are being joined");
    joining.add(u.id);
    try {
      const joined = await disk.join(u);
      try {
        store(g, u, joined);
      } catch (e) {
        // A wrong hash cannot be mended part by part.
        if (e.status === 422) atomic(deps.db, () => dropUpload(g, u));
        throw e;
      }
      disk.drop(u.id);
    } finally {
      joining.delete(u.id);
    }
  }
  return describe(deps, g.s.find(uploads, u.id));
}
// A file that is on the server already, like a sample model, goes the same way.
export function provideFile(deps, actor, { modelId, name, bytes }) {
  const disk = parts(deps),
    model = opened(deps, actor).find(models, modelId),
    folder = crypto.randomUUID(),
    placed = disk.place(folder, bytes),
    u = begin(deps, {
      actor,
      body: { modelId, name, size: bytes.length, hash: placed.sha256 },
    }),
    g = bimScope(deps, actor, model.project_id, modelManage);
  try {
    store(g, g.s.find(uploads, u.id), placed);
  } finally {
    disk.drop(folder);
  }
  return u.id;
}
export const routes = [
  ["post", "/bim/uploads", modelManage, begin, 201],
  ["get", "/bim/uploads/:id", modelManage, status],
  ["put", "/bim/uploads/:id/parts/:no", modelManage, putPart],
  ["post", "/bim/uploads/:id/finish", modelManage, finish],
];
