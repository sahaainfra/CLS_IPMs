import { randomUUID } from "node:crypto";
import { transaction } from "../../platform/db/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check } from "../eng/validators.js";
import { files } from "../core/files/service.js";
import { permissions } from "../core/files/access.js";
import { chatAccess } from "./access.js";
import { identity, can } from "../../platform/authz/index.js";

export function mediaService(deps) {
  const { db, clock = Date.now } = deps,
    file = files(deps),
    { authorize, access } = permissions(deps);
  function guard(actor, projectId) {
    chatAccess(deps, actor, projectId);
    authorize(actor, "core.file.view", projectId);
  }
  function record(actor, projectId, code) {
    const target = file.resolve(actor, code);
    check(access(actor, target).projectId === projectId, 403, "Wrong project");
    return {
      type: target.entityType,
      id: target.entityId,
      name: target.name,
      path: target.link,
    };
  }
  function describe(actor, row) {
    const { project_id: projectId, code, file_id: fileId } = row;
    const base = {
      id: row.id,
      mine: row.created_by === actor.userId,
      sender: row.sender,
      createdAt: row.created_at,
    };
    if (code)
      return { ...base, code, linkedRecord: record(actor, projectId, code) };
    const { meta, previewUrl } = file.get(actor, fileId, true);
    check(
      previewUrl && meta.taken_at && meta.project_id === projectId,
      422,
      "Project photo required",
    );
    const link = db
      .prepare(
        "SELECT entity_type,entity_id FROM core_record_files WHERE company_id=? AND file_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
      )
      .get(actor.companyId, fileId);
    const linkedRecord = link
      ? record(actor, projectId, link.entity_type + ":" + link.entity_id)
      : null;
    return {
      ...base,
      fileId,
      photo: previewUrl,
      facts: {
        projectId,
        taken_at: meta.taken_at,
        lat: meta.lat,
        lng: meta.lng,
      },
      linkedRecord,
    };
  }
  function list(actor, projectId) {
    guard(actor, projectId);
    const members = db
      .prepare(
        "SELECT DISTINCT u.id,u.company_id,u.name FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id AND a.company_id=u.company_id WHERE u.company_id=? AND u.deleted_at IS NULL AND a.deleted_at IS NULL AND (a.project_id=? OR a.project_id IS NULL) ORDER BY u.name",
      )
      .all(actor.companyId, projectId)
      .filter((user) => {
        const member = identity(db, user);
        return (
          can(member, "ui.home.view", { projectId }) &&
          can(member, "core.file.view", { projectId })
        );
      })
      .map((u) => u.name);
    const messages = db
      .prepare(
        "SELECT m.*,u.name AS sender FROM msg_media m JOIN iam_users u ON u.id=m.created_by AND u.company_id=m.company_id WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL ORDER BY m.created_at DESC,m.id DESC LIMIT 100",
      )
      .all(actor.companyId, projectId)
      .reverse()
      .map((row) => {
        try {
          return describe(actor, row);
        } catch (e) {
          if ([403, 404, 422].includes(e.status))
            return { id: row.id, noAccess: true };
          throw e;
        }
      });
    // Each project has one shared chat. Keep the existing access check for
    // every member and derive temporary cover from the same dated HR record.
    const day = new Date(clock()).toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    });
    const covering = db
      .prepare(
        "SELECT u.name AS name, s.name AS substitute,h.end_on FROM hr_covers h JOIN iam_users u ON u.company_id=h.company_id AND u.id=h.person JOIN iam_users s ON s.company_id=h.company_id AND s.id=h.substitute WHERE h.company_id=? AND h.project_id=? AND h.state='Approved' AND ? BETWEEN h.start_on AND h.end_on AND h.deleted_at IS NULL",
      )
      .all(actor.companyId, projectId, day)
      .filter(
        (r) => members.includes(r.name) && members.includes(r.substitute),
      );
    return { members, messages, ...(covering.length ? { covering } : {}) };
  }
  function send(actor, projectId, body, key, owner) {
    guard(actor, projectId);
    authorize(actor, "core.file.attach", projectId);
    const { companyId, userId } = actor;
    check(
      !owner ||
        owner === encodeURIComponent(JSON.stringify([companyId, userId])),
      403,
      "Session changed",
    );
    check(
      typeof key === "string" && /^[\w.:-]{1,128}$/.test(key),
      422,
      "Invalid retry key",
    );
    check(
      body &&
        Object.keys(body).length === 1 &&
        ["fileId", "code"].includes(Object.keys(body)[0]),
      422,
      "Send one photo or code",
    );
    const { fileId = null, code = null } = body;
    const value = fileId ?? code;
    check(
      typeof value === "string" && value.trim() && value.length <= 256,
      422,
      "Invalid photo or code",
    );
    return transaction(db, () => {
      const old = db
        .prepare(
          "SELECT * FROM msg_media WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(companyId, userId, key);
      if (old) {
        check(
          !old.deleted_at &&
            old.project_id === projectId &&
            old.file_id === fileId &&
            old.code === code,
          409,
          "Retry key already used",
        );
        return describe(actor, { ...old, sender: actor.name });
      }
      if (fileId)
        check(
          db
            .prepare(
              "SELECT id FROM core_files WHERE id=? AND company_id=? AND created_by=? AND project_id=? AND deleted_at IS NULL",
            )
            .get(fileId, companyId, userId, projectId),
          403,
          "Use your own project photo",
        );
      const id = randomUUID(),
        now = new Date(clock()).toISOString();
      const data = describe(actor, {
        id,
        created_by: userId,
        sender: actor.name,
        created_at: now,
        project_id: projectId,
        file_id: fileId,
        code,
      });
      db.prepare(
        "INSERT INTO msg_media(id,company_id,project_id,request_key,file_id,code,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        companyId,
        projectId,
        key,
        fileId,
        code,
        now,
        userId,
        now,
        userId,
      );
      writeAudit(
        db,
        companyId,
        "msg_media",
        id,
        null,
        { projectId, fileId, code },
        userId,
      );
      return data;
    });
  }
  return { list, send };
}
