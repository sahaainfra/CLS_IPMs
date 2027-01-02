import {chatAccess} from "../../msg/access.js";
import { captureRecord } from "./captures.js";
import {
  randomUUID,
  randomBytes,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { transaction } from "../../../platform/db/index.js";
import { audit, mask } from "../../../platform/audit/index.js";
import { digest } from "../../../platform/auth/crypto.js";
import { prepare, MiB, reconcile } from "../../../platform/files/media.js";
import { storage } from "../../../platform/files/storage.js";
import { check, valid } from "../../eng/validators.js";
import { permissions } from "./access.js";
import { descriptor, filters, linkInput, facts } from "./validators.js";

const fallbackKey = randomBytes(32);
// The files that a module receives and checks itself, and hands over on the disk.
const largeTypes = [
  "application/x-step",
  // The Excel file of a schedule of rates, read and checked by its module.
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
];
// A record without its amounts, for a person who may not see them.
const unpriced = (row) =>
  row &&
  Object.fromEntries(
    Object.entries(row).filter(([k]) => !/_paise$|^(amount|context)$/.test(k)),
  );
export function files(deps) {
  const { db, config, clock = Date.now, scanFile } = deps;
  const disk = storage(config.fileRoot),
    secret = config.key || fallbackKey;
  const { access, authorize } = permissions(deps);
  const now = () => new Date(clock()).toISOString();
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const write = (fn) => (db.isTransaction ? fn() : transaction(db, fn));
  const writeAudit = audit(db);
  const keyRequired = (key) =>
    check(valid(key), 422, "Idempotency-Key required");
  function insert(table, actor, fields) {
    const at = now();
    const row = {
      id: randomUUID(),
      company_id: actor.companyId,
      created_at: at,
      created_by: actor.userId,
      updated_at: at,
      updated_by: actor.userId,
      ...fields,
    };
    const names = Object.keys(row);
    run(
      "INSERT INTO " +
        table +
        " (" +
        names.join() +
        ") VALUES (" +
        names.map(() => "?").join() +
        ")",
      ...Object.values(row),
    );
    return row;
  }
  const purposes = () =>
    all(
      "SELECT code,label FROM core_photo_purposes WHERE deleted_at IS NULL ORDER BY label",
    );
  function validatePurpose(value) {
    check(
      one(
        "SELECT code FROM core_photo_purposes WHERE code=? AND deleted_at IS NULL",
        value,
      ),
      422,
      "Unknown photo purpose",
    );
  }
  function validateMeta(actor, meta) {
    authorize(actor, "core.file.attach");
    validatePurpose(meta.purpose);
    if (meta.entity_type) {
      const rule = access(
        actor,
        { entityType: meta.entity_type, entityId: meta.entity_id },
        "attach",
      );
      if (rule.purpose)
        check(meta.purpose === rule.purpose, 422, "Photo purpose mismatch");
      if (meta.project_id != null)
        check(
          meta.project_id === rule.projectId,
          403,
          "Record belongs to a different project",
        );
      meta.project_id = rule.projectId ?? null;
    } else check(meta.project_id, 422, "Project required");
    if(meta.activity_code && meta.entity_type?.startsWith("plan_"))check(one("SELECT id FROM plan_activities WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",actor.companyId,meta.project_id,meta.activity_code),422,"Check activity");
    authorize(actor, "core.file.attach", meta.project_id);
  }
  function signature(actor, id, variant, expires) {
    return createHmac("sha256", secret)
      .update(
        JSON.stringify([
          "file",
          actor.companyId,
          actor.userId,
          id,
          variant,
          expires,
        ]),
      )
      .digest("hex");
  }
  function url(actor, id, variant) {
    const expires = clock() + 15 * 60000;
    return (
      "/api/v1/core/files/" +
      id +
      "/download?" +
      new URLSearchParams({
        variant,
        expires: String(expires),
        sig: signature(actor, id, variant, expires),
      })
    );
  }
  const metadata = (id) =>
    one("SELECT * FROM core_file_meta WHERE file_id=?", id);
  function file(actor, id) {
    const f = one(
      "SELECT * FROM core_files WHERE company_id=? AND id=? AND deleted_at IS NULL",
      actor.companyId,
      id,
    );
    check(f, 404, "File not found");
    return f;
  }
  // `known` holds the links and facts of a file that were read with others.
  function canRead(actor, f, chatPreview=false, known=null) {
    try {
      authorize(actor, "core.file.view", f.project_id);
      const links = known?.links ?? all(
        "SELECT entity_type,entity_id,deleted_at FROM core_record_files WHERE company_id=? AND file_id=?",
        actor.companyId,
        f.id,
      );
      if (!links.length) {
        const meta = known?.meta ?? metadata(f.id);
        if (f.created_by !== actor.userId) {
          if(!chatPreview || meta.entity_type) return false;
          chatAccess(deps,actor,f.project_id);
          return !!one("SELECT id FROM msg_media WHERE file_id=? AND company_id=? AND project_id=? AND deleted_at IS NULL",f.id,actor.companyId,f.project_id);
        }
        if (meta.entity_type)
          access(actor, {
            entityType: meta.entity_type,
            entityId: meta.entity_id,
          });
        return true;
      }
      return links.some((l) => {
        if (l.deleted_at) return false;
        try {
          const rule = access(actor, { entityType: l.entity_type, entityId: l.entity_id });
          if ((rule.projectId ?? null) !== f.project_id) return false;
          if (known) known.visibleLink = l;
          // A record can say that its file is not for work any more.
          if (known && rule.band) known.band = rule.band;
          return true;
        } catch (e) {
          if ([403, 404].includes(e.status)) return false;
          throw e;
        }
      });
    } catch (e) {
      if ([403, 404].includes(e.status)) return false;
      throw e;
    }
  }
  function describe(actor, f, known = null) {
    const photo = f.mime.startsWith("image/");
    const meta = known?.meta ?? metadata(f.id);
    const name = known?.uploader ??
      one(
        "SELECT name FROM iam_users WHERE id=? AND company_id=?",
        f.created_by,
        actor.companyId,
      )?.name ?? f.created_by;
    return {
      id: f.id,
      name: meta.purpose==="ID_PROOF"?"Document":f.name,
      mime: f.mime,
      size: f.size_bytes,
      sha256: f.sha256,
      received_at: f.received_at,
      uploadedBy: name,
      meta,
      downloadUrl: url(actor, f.id, "original"),
      thumbnailUrl: photo ? url(actor, f.id, "thumb") : null,
      previewUrl: photo ? url(actor, f.id, "preview") : null,
    };
  }
  function get(actor, id, chatPreview=false) {
    authorize(actor);
    const f = file(actor, id);
    check(canRead(actor, f, chatPreview), 403, "File access denied");
    return describe(actor, f);
  }
  // The photos of one page of chat, read together. A photo that this person may
  // not open is left out.
  function chatPhotos(actor, ids) {
    authorize(actor);
    const list = JSON.stringify([...new Set(ids)]),
      photos = new Map(),
      within = " IN (SELECT value FROM json_each(?)) ";
    const metas = new Map(
      all("SELECT * FROM core_file_meta WHERE file_id" + within, list).map(
        (m) => [m.file_id, m],
      ),
    );
    const links = Map.groupBy(
      all(
        "SELECT file_id,entity_type,entity_id,deleted_at FROM core_record_files WHERE company_id=? AND file_id" +
          within +
          "ORDER BY created_at DESC",
        actor.companyId,
        list,
      ),
      (l) => l.file_id,
    );
    for (const f of all(
      "SELECT * FROM core_files WHERE company_id=? AND deleted_at IS NULL AND id" +
        within,
      actor.companyId,
      list,
    )) {
      const known = { links: links.get(f.id) ?? [], meta: metas.get(f.id) };
      if (!canRead(actor, f, true, known)) continue;
      photos.set(f.id, {
        meta: known.meta,
        previewUrl: f.mime.startsWith("image/")
          ? url(actor, f.id, "preview")
          : null,
        link: known.visibleLink,
      });
    }
    return photos;
  }
  function download(actor, id, { variant, sig, expires }) {
    authorize(actor);
    check(
      ["original", "preview", "thumb"].includes(variant) &&
        typeof sig === "string" &&
        /^[0-9a-f]{64}$/.test(sig) &&
        Number.isSafeInteger(+expires) &&
        +expires > clock() &&
        timingSafeEqual(
          Buffer.from(sig),
          Buffer.from(signature(actor, id, variant, +expires)),
        ),
      403,
      "Invalid or expired download",
    );
    const f = file(actor, id), known = {};
    check(canRead(actor, f, variant==="preview", known), 403, "File access denied");
    check(variant === "original" || f.mime.startsWith("image/"), 404);
    // A cheque shows the whole account number.
    if (["ctr_private_proof","mdm_partner_proof"].includes(metadata(id).entity_type))
      writeAudit(actor,{entity:"core_files",entityId:id,action:"read",after:{event:"Viewed registration document",variant}});
    // A model file can hold hundreds of megabytes: it goes out from the disk.
    if (largeTypes.includes(f.mime))
      return { path: disk.where(id, "original"), name: f.name, mime: f.mime };
    // The server cannot draw on a phone photo in its own format, so a band goes
    // on the picture that was made of it.
    const copy = known.band && f.mime === "image/heic" ? "preview" : variant;
    return {
      bytes: disk.read(id, copy),
      name: metadata(id).purpose === "ID_PROOF" ? "Document" : f.name,
      mime: copy === "original" ? f.mime : "image/jpeg",
      ...(known.band && { band: known.band }),
    };
  }
  function previous(actor, key, fingerprint) {
    const existing = one(
      "SELECT * FROM core_files WHERE company_id=? AND created_by=? AND request_key=?",
      actor.companyId,
      actor.userId,
      key,
    );
    if (!existing) return null;
    check(
      existing.fingerprint === fingerprint,
      409,
      "Upload key reused with different content",
    );
    return get(actor, existing.id);
  }
  async function store(actor, info, buffer, key, sessionId = null) {
    keyRequired(key);
    validateMeta(actor, info.meta);
    const sha256 = digest(buffer);
    const fingerprint = digest(JSON.stringify([info, sha256]));
    const existing = previous(actor, key, fingerprint);
    if (existing) return existing;
    const parts = await prepare(buffer, info.mime, info.meta, scanFile);
    return persist(actor,info,buffer,key,sessionId,sha256,fingerprint,parts);
  }
  function generatedMeter(actor,input,buffer,key){
    check(config.demo && ["test","development"].includes(config.mode)&&!scanFile&&buffer.toString("ascii",1,4)==="PNG",422,"Expected demo meter fixture")
    const info=descriptor({...input,purpose:"METER",mime:"image/png",size:buffer.length}),sha256=digest(buffer)
    return persist(actor,info,buffer,key,null,sha256,digest(JSON.stringify([info,sha256])),{facts:reconcile(info.meta,null),preview:buffer,thumb:buffer})
  }
  function generatedSitePhoto(actor,input,buffer,key){
    check(config.demo && ["test","development"].includes(config.mode)&&!scanFile&&buffer.toString("ascii",1,4)==="PNG",422,"Expected site fixture");
    keyRequired(key);
    const info=descriptor({...input,purpose:input.purpose||"OTHER",mime:"image/png",size:buffer.length}),sha256=digest(buffer);
    return persist(actor,info,buffer,key,null,sha256,digest(JSON.stringify([info,sha256])),{facts:reconcile(info.meta,null),preview:buffer,thumb:buffer})
  }
  function generatedPdf(actor,input,buffer,key){
    check(config.demo && ["test","development"].includes(config.mode)&&!scanFile&&buffer.toString("ascii",0,5)==="%PDF-"&&buffer.toString("ascii").trimEnd().endsWith("%%EOF"),422,"Expected a generated demo PDF");
    keyRequired(key);
    const info=descriptor({...input,mime:"application/pdf",size:buffer.length});
    const sha256=digest(buffer);
    return persist(actor,info,buffer,key,null,sha256,digest(JSON.stringify([info,sha256])),{facts:reconcile(info.meta,null)});
  }
  function persist(actor,info,buffer,key,sessionId,sha256,fingerprint,parts){
    // No database lock is held while decoding or scanning.
    let cleanup;
    try {
      return write(() => {
        validateMeta(actor, info.meta);
        const replay = previous(actor, key, fingerprint);
        if (replay) return replay;
        const id = randomUUID();
        cleanup = disk.save(id, {
          original: buffer,
          preview: parts.preview,
          thumb: parts.thumb,
        });
        const row = insert("core_files", actor, {
          id,
          name: info.meta.purpose === "ID_PROOF" ? "Document" : info.name,
          mime: info.mime,
          size_bytes: buffer.length,
          sha256,
          request_key: key,
          fingerprint,
          project_id: info.meta.project_id,
          received_at: now(),
          scan_status: scanFile ? "CLEAN" : "NOT_CONFIGURED",
        });
        const meta = insert("core_file_meta", actor, {
          ...parts.facts,
          file_id: id,
        });
        writeAudit(actor, {
          entity: "core_files",
          entityId: id,
          action: "upload",
          after: { name: row.name, size: row.size_bytes, sha256, meta },
        });
        if (sessionId) {
          run(
            "UPDATE core_file_uploads SET file_id=?,updated_at=?,version=version+1 WHERE id=?",
            id,
            now(),
            sessionId,
          );
          writeAudit(actor, {
            entity: "core_file_uploads",
            entityId: sessionId,
            action: "complete",
            after: { fileId: id },
          });
        }
        return describe(actor, row);
      });
    } catch (e) {
      cleanup?.();
      throw e;
    }
  }
  // A large file that its module has received, joined and checked on the disk.
  // Call it inside the save of the module, and call `back` when that save fails.
  // A file that was not scanned says so: the scanner here reads small files.
  function adopt(actor, { path, name, mime, size, sha256, projectId }, key) {
    keyRequired(key);
    check(largeTypes.includes(mime), 422, "Use the ordinary upload for this file");
    check(valid(name) && !/[\\/\x00-\x1f]/.test(name), 422, "Invalid file name");
    const meta = facts({ projectId });
    validateMeta(actor, meta);
    const fingerprint = digest(JSON.stringify([name, mime, size, sha256, meta])),
      done = previous(actor, key, fingerprint);
    if (done) return { file: done, back() {} };
    const id = randomUUID(),
      back = disk.adopt(id, path);
    try {
      const row = insert("core_files", actor, {
        id,
        name,
        mime,
        size_bytes: size,
        sha256,
        request_key: key,
        fingerprint,
        project_id: meta.project_id,
        received_at: now(),
        scan_status: scanFile ? "NOT_SCANNED" : "NOT_CONFIGURED",
      });
      insert("core_file_meta", actor, { ...reconcile(meta, null), file_id: id });
      writeAudit(actor, {
        entity: "core_files",
        entityId: id,
        action: "upload",
        after: { name, size, sha256 },
      });
      return { file: describe(actor, row), back };
    } catch (e) {
      back();
      throw e;
    }
  }
  async function upload(actor, input, buffer, key) {
    authorize(actor, "core.file.attach");
    check(Buffer.isBuffer(buffer), 422, "File required");
    return store(
      actor,
      descriptor({ ...input, size: buffer.length }),
      buffer,
      key,
    );
  }
  function session(actor, id) {
    authorize(actor, "core.file.attach");
    const r = one(
      "SELECT * FROM core_file_uploads WHERE company_id=? AND created_by=? AND id=? AND deleted_at IS NULL",
      actor.companyId,
      actor.userId,
      id,
    );
    check(r, 404, "Upload not found");
    return r;
  }
  const state = (r) => ({
    id: r.id,
    offset: r.byte_offset,
    fileId: r.file_id ?? null,
  });
  function begin(actor, input, key) {
    authorize(actor, "core.file.attach");
    keyRequired(key);
    const info = descriptor(input);
    validateMeta(actor, info.meta);
    const encoded = JSON.stringify(info);
    return write(() => {
      const before = one(
        "SELECT * FROM core_file_uploads WHERE company_id=? AND created_by=? AND request_key=?",
        actor.companyId,
        actor.userId,
        key,
      );
      if (before) {
        check(before.descriptor === encoded, 409, "Upload key already used");
        return state(before);
      }
      const row = insert("core_file_uploads", actor, {
        descriptor: encoded,
        request_key: key,
        byte_offset: 0,
      });
      writeAudit(actor, {
        entity: "core_file_uploads",
        entityId: row.id,
        action: "begin",
        after: info,
      });
      return state(row);
    });
  }
  function chunk(actor, id, offset, bytes) {
    check(
      Number.isSafeInteger(offset) &&
        offset >= 0 &&
        Buffer.isBuffer(bytes) &&
        bytes.length &&
        bytes.length <= MiB,
      422,
      "Invalid chunk",
    );
    return write(() => {
      const row = session(actor, id),
        info = JSON.parse(row.descriptor);
      validateMeta(actor, info.meta);
      check(
        offset + bytes.length <= info.size,
        422,
        "Chunk exceeds declared size",
      );
      if (offset < row.byte_offset) {
        const old = disk.read(
          row.file_id ?? id,
          row.file_id ? "original" : "part",
        );
        check(
          offset + bytes.length <= row.byte_offset &&
            old.subarray(offset, offset + bytes.length).equals(bytes),
          409,
          "Chunk differs from stored bytes",
        );
        return state(row);
      }
      check(
        offset === row.byte_offset && !row.file_id,
        409,
        "Unexpected chunk offset",
      );
      disk.append(id, offset, bytes);
      const next = offset + bytes.length;
      run(
        "UPDATE core_file_uploads SET byte_offset=?,updated_at=?,version=version+1 WHERE id=?",
        next,
        now(),
        id,
      );
      writeAudit(actor, {
        entity: "core_file_uploads",
        entityId: id,
        action: "chunk",
        before: { offset },
        after: { offset: next },
      });
      return { id, offset: next };
    });
  }
  async function complete(actor, id) {
    const row = session(actor, id);
    if (row.file_id) return get(actor, row.file_id);
    const info = JSON.parse(row.descriptor);
    check(row.byte_offset === info.size, 409, "Upload incomplete");
    const buffer = disk.read(id, "part");
    check(buffer.length === info.size, 409, "Upload size mismatch");
    const result = await store(actor, info, buffer, row.request_key, id);
    disk.remove(id, "part");
    return result;
  }
  function listFiles(actor, entityType, entityId) {
    const rule = access(actor, { entityType, entityId });
    const rows = all(
      "SELECT * FROM core_record_files WHERE company_id=? AND entity_type=? AND entity_id=? AND deleted_at IS NULL ORDER BY created_at DESC",
      actor.companyId,
      entityType,
      String(entityId),
    );
    return rows.map((l) => {
      const f = file(actor, l.file_id);
      check(f.project_id === (rule.projectId ?? null), 403, "Project mismatch");
      return {
        ...describe(actor, f),
        linkId: l.id,
        kind: l.kind,
        caption: entityType==="hr_employee"?"":l.caption,
        canRemove:
          rule.canAttach === true &&
          rule.canRemove !== false &&
          (!rule.approved || !!rule.approvedRemovalKinds?.includes(l.kind)),
      };
    });
  }
  function attach(actor, input, key) {
    keyRequired(key);
    const { entityType, entityId, fileId, kind, caption: suppliedCaption } = linkInput(input);
    const caption = entityType === "hr_employee" ? "" : suppliedCaption;
    const supplied = facts(input);
    const fingerprint = digest(
      JSON.stringify([entityType, entityId, fileId, kind, caption, supplied,...(input.validTo?[input.validTo]:[]),...(input.bankLast4?[input.bankLast4]:[])]),
    );
    return write(() => {
      const rule = access(actor, { entityType, entityId }, "attach", kind);
      const f = file(actor, fileId);
      check(
        f.created_by === actor.userId &&
          f.project_id === (rule.projectId ?? null),
        403,
        "File belongs to a different user or project",
      );
      const existing = one(
        "SELECT * FROM core_record_files WHERE company_id=? AND created_by=? AND request_key=?",
        actor.companyId,
        actor.userId,
        key,
      );
      if (existing) {
        check(
          existing.fingerprint === fingerprint && !existing.deleted_at,
          409,
          "Link key already used",
        );
        return { id: existing.id, fileId };
      }
      const meta = metadata(fileId);
      if (rule.purpose)
        check(
          f.mime.startsWith("image/") &&
            (input.purpose || meta.purpose) === rule.purpose,
          422,
          "Photo purpose mismatch",
        );
      check(
        !meta.entity_type ||
          (meta.entity_type === entityType && meta.entity_id === entityId),
        403,
        "File belongs to a different record",
      );
      check(
        !one(
          "SELECT id FROM core_record_files WHERE file_id=? AND deleted_at IS NULL",
          fileId,
        ),
        409,
        "File is already linked",
      );
      check(
        !supplied.project_id || supplied.project_id === f.project_id,
        403,
        "Project mismatch",
      );
      if (
        !meta.entity_type ||
        input.purpose ||
        supplied.taken_at ||
        supplied.lat != null ||
        supplied.accuracy_m != null ||
        supplied.site_id ||
        supplied.activity_code ||
        supplied.device_id
      ) {
        const updated = {
          ...meta,
          entity_type: entityType,
          entity_id: entityId,
        };
        for (const k of [
          "purpose",
          "site_id",
          "activity_code",
          "device_id",
          "taken_at",
          "lat",
          "lng",
          "accuracy_m",
        ]) {
          if (supplied[k] != null && (k !== "purpose" || input.purpose))
            updated[k] = supplied[k];
        }
        validatePurpose(updated.purpose);
        if (meta.stamped)
          check(
            updated.taken_at === meta.taken_at &&
              updated.lat === meta.lat &&
              updated.lng === meta.lng,
            422,
            "Stamped photo facts cannot be changed",
          );
        const flags = reconcile(updated, {
          DateTimeOriginal: meta.exif_taken_at?.slice(0, 19),
          OffsetTimeOriginal: "+00:00",
          latitude: meta.exif_lat == null ? null : meta.exif_lat / 1e6,
          longitude: meta.exif_lng == null ? null : meta.exif_lng / 1e6,
        });
        run(
          `UPDATE core_file_meta SET entity_type=?,entity_id=?,purpose=?,site_id=?,activity_code=?,device_id=?,taken_at=?,lat=?,lng=?,accuracy_m=?,time_mismatch=?,gps_mismatch=?,updated_by=?,updated_at=?,version=version+1 WHERE file_id=?`,
          entityType,
          entityId,
          updated.purpose,
          updated.site_id,
          updated.activity_code,
          updated.device_id,
          updated.taken_at,
          updated.lat,
          updated.lng,
          updated.accuracy_m,
          flags.time_mismatch,
          flags.gps_mismatch,
          actor.userId,
          now(),
          fileId,
        );
        writeAudit(actor, {
          entity: "core_files",
          entityId: fileId,
          action: "metadata",
          before: meta,
          after: metadata(fileId),
        });
      }

      const link = insert("core_record_files", actor, {
        entity_type: entityType,
        entity_id: entityId,
        file_id: fileId,
        kind,
        caption,
        request_key: key,
        fingerprint,
      });
      rule.onAttach?.(kind,link,input);
      writeAudit(actor, {
        entity: entityType,
        entityId,
        action: "attach",
        after: {
          linkId: link.id,
          fileId,
          name: entityType === "hr_employee" ? "Document" : f.name,
          kind,
          caption,
          purpose: metadata(fileId).purpose,
        },
      });
      return { id: link.id, fileId };
    });
  }
  function remove(actor, id, reason, expected) {
    authorize(actor, "core.file.attach");
    check(
      typeof reason === "string" &&
        reason.trim().length > 0 &&
        reason.length <= 1000,
      422,
      "Removal reason required",
    );
    return write(() => {
      const link = one(
        "SELECT * FROM core_record_files WHERE id=? AND company_id=? AND deleted_at IS NULL",
        id,
        actor.companyId,
      );
      check(
        link &&
          (!expected ||
            (expected.entityType === link.entity_type &&
              expected.entityId === link.entity_id)),
        404,
        "Link not found",
      );
      const entity = link.entity_type,
        entityId = link.entity_id;
      const rule = access(
        actor,
        { entityType: entity, entityId },
        "remove",
        link.kind,
      );
      check(
        (rule.projectId ?? null) === file(actor, link.file_id).project_id,
        403,
      );
      const at = now();
      run(
        "UPDATE core_record_files SET deleted_at=?,removal_reason=?,updated_at=?,updated_by=?,version=version+1 WHERE id=?",
        at,
        reason.trim(),
        at,
        actor.userId,
        id,
      );
      writeAudit(actor, {
        entity,
        entityId,
        action: "remove",
        before: { linkId: id, fileId: link.file_id, kind: link.kind },
        after: { reason: reason.trim() },
      });
      return { id, removed: true };
    });
  }
  function list(actor, query, photos = false) {
    authorize(actor);
    const { projectId, purpose, from, to, entityType, page, size } =
      filters(query);
    if (projectId) authorize(actor, "core.file.view", projectId);
    if (purpose) validatePurpose(purpose);
    const where = ["f.company_id=?", "f.deleted_at IS NULL"],
      args = [actor.companyId];
    if(photos&&(query.wbsCode||query.activityId||query.planning)){
      check([query.activityId,query.wbsCode,query.person].every(v=>v===undefined||valid(v)),422,"Check photo filter")
      where.push("m.entity_type IN ('plan_documents','plan_commitments','plan_activities','plan_constraints','proj_milestones')")
      if(query.person){where.push("f.created_by=?");args.push(query.person)}
      if(query.wbsCode||query.activityId){
        where.push("EXISTS (SELECT 1 FROM plan_activities a WHERE a.company_id=f.company_id AND a.project_id=f.project_id AND a.code=m.activity_code AND a.deleted_at IS NULL"+(query.activityId?" AND a.id=?":"")+(query.wbsCode?" AND a.wbs_code=?":"")+")")
        if(query.activityId)args.push(query.activityId)
        if(query.wbsCode)args.push(query.wbsCode)
      }
    }
    if (photos && query.linked !== undefined)
      check(
        ["true", "false"].includes(query.linked),
        422,
        "Invalid linked filter",
      );
    if (photos && query.linked === "false") {
      where.push(
        "f.mime LIKE 'image/%'",
        "f.created_by=?",
        "m.entity_id IS NULL",
        "NOT EXISTS (SELECT 1 FROM core_record_files l WHERE l.file_id=f.id AND l.deleted_at IS NULL)",
      );
      args.push(actor.userId);
    } else if (photos)
      where.push(
        "f.mime<>'application/pdf'",
        "EXISTS (SELECT 1 FROM core_record_files l WHERE l.file_id=f.id AND l.deleted_at IS NULL)",
      );
    for (const [column, value] of [
      ["f.project_id", projectId],
      ["m.purpose", purpose],
      ["m.entity_type", entityType],
    ])
      if (value) {
        where.push(column + "=?");
        args.push(value);
      }
    // Match the calendar day shown in the gallery, including offset timestamps.
    const localDay = "date(COALESCE(m.taken_at,f.received_at), '+330 minutes')";
    if (from) {
      where.push(localDay + ">=?");
      args.push(from);
    }
    if (to) {
      where.push(localDay + "<=?");
      args.push(to);
    }
    // Record resolvers decide visibility. Count only permitted rows, retaining
    // just the requested page and one batch of file facts at a time.
    const data = [], start = (page - 1) * size;
    let total = 0;
    for (let offset = 0; ; offset += 100) {
      const batch = all(
        `SELECT f.*,u.name AS uploader FROM core_files f JOIN core_file_meta m ON f.id=m.file_id
         LEFT JOIN iam_users u ON u.company_id=f.company_id AND u.id=f.created_by
         WHERE ${where.join(" AND ")}
         ORDER BY COALESCE(m.taken_at,f.received_at) DESC,f.id LIMIT 100 OFFSET ?`,
        ...args, offset,
      );
      if (!batch.length) break;
      const ids = JSON.stringify(batch.map(f => f.id));
      const meta = new Map(all(
        "SELECT * FROM core_file_meta WHERE file_id IN (SELECT value FROM json_each(?))", ids,
      ).map(m => [m.file_id, m]));
      const links = Map.groupBy(all(
        `SELECT file_id,entity_type,entity_id,deleted_at,caption FROM core_record_files
         WHERE company_id=? AND file_id IN (SELECT value FROM json_each(?))
         ORDER BY created_at DESC,id`, actor.companyId, ids,
      ), link => link.file_id);
      for (const f of batch) {
        const known = {
          meta: meta.get(f.id),
          links: links.get(f.id) ?? [],
          uploader: f.uploader ?? f.created_by,
        };
        if (!canRead(actor, f, false, known)) continue;
        total++;
        if (total <= start || data.length === size) continue;
        const row = describe(actor, f, known);
        if (photos && query.planning) {
          row.caption = known.visibleLink?.caption;
          row.person = f.created_by;
        }
        data.push(row);
      }
      if (batch.length < 100) break;
    }
    return { data, page: { page, size, total } };
  }
  function history(actor, input) {
    // A module may add what belongs to its record: the approval, its lines and
    // the prints of it.
    // A module may leave out what a reader of the history has no use for.
    const { related = [], hides, tells = (row) => row } = access(actor, input, "audit"),
      told = (json) => {
        const row = tells(JSON.parse(json));
        return mask(hides ? unpriced(row) : row);
      };
    const page = Number(input.page ?? 1),
      size = Number(input.size ?? 50);
    check(
      Number.isSafeInteger(page) &&
        page > 0 &&
        Number.isSafeInteger(size) &&
        size > 0 &&
        size <= 100,
      422,
      "Invalid page",
    );
    const rows = all(
      `SELECT a.*,c.action,u.name,u.designation FROM core_audit a JOIN core_audit_chain c ON a.id=c.audit_id LEFT JOIN iam_users u ON a.created_by=u.id AND a.company_id=u.company_id
       WHERE a.company_id=? AND ((a.entity=? AND a.record_id=?)${" OR (a.entity=? AND a.record_id=?)".repeat(related.length)}) ORDER BY c.seq DESC LIMIT ? OFFSET ?`,
      actor.companyId,
      input.entityType,
      String(input.entityId),
      ...related.flat(),
      size + 1,
      (page - 1) * size,
    );
    const data = rows.slice(0, size).map((r) => ({
      id: r.id,
      action: r.action,
      by: r.name ?? r.created_by,
      designation: r.designation ?? null,
      at: r.created_at,
      channel: r.channel,
      entityType: r.entity,
      before: told(r.before_json),
      after: told(r.after_json),
    }));
    return { data, page: { page, size, hasMore: rows.length > size } };
  }
  function resolve(actor, code) {
    check(valid(code), 422, "Record code required");
    if (!code.includes(":")) {
      const record = captureRecord(deps, actor, null, code);
      check(record, 403, "Record access denied");
      code = record.entityType + ":" + record.entityId;
    }
    const split = code.indexOf(":"),
      target = {
        entityType: code.slice(0, split),
        entityId: code.slice(split + 1),
      };
    const rule = access(actor, target);
    const link =
      rule.link ??
      (target.entityType === "core_revisions"
        ? "/work/revisions"
        : "/work/files") +
        "?" +
        new URLSearchParams({
          project: rule.projectId ?? "",
          ...(target.entityType === "core_revisions"
            ? { id: target.entityId }
            : {}),
        });
    return { ...target, name: rule.name ?? target.entityId, link };
  }
  return {
    photosToCheck(actor, projectId) {
      authorize(actor, "core.file.view", projectId);
      return all(
        `SELECT f.*,l.file_id AS linked FROM core_files f JOIN core_file_meta m ON m.file_id=f.id AND m.company_id=f.company_id LEFT JOIN core_record_files l ON l.file_id=f.id AND l.company_id=f.company_id AND l.deleted_at IS NULL
 WHERE f.company_id=? AND f.created_by=? AND f.project_id=? AND f.deleted_at IS NULL AND m.deleted_at IS NULL
 AND f.mime LIKE 'image/%' AND (l.file_id IS NULL OR m.time_mismatch=1 OR m.gps_mismatch=1)`,
        actor.companyId,
        actor.userId,
        projectId,
      ).filter((f) => canRead(actor, f));
    },
    generatedSitePhoto,generatedMeter,generatedPdf,upload,adopt,
    get,
    chatPhotos,
    download,
    begin,
    chunk,
    complete,
    listFiles,
    attach,
    remove,
    list,
    history,
    resolve,
    // For the server itself: where the bytes of a large file stand.
    diskPath: (id) => disk.where(id, "original"),
    purposes: (actor) => {
      authorize(actor);
      return purposes();
    },
  };
}
