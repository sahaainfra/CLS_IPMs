import { randomUUID } from "node:crypto";
import { transaction } from "../../platform/db/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check, valid } from "../eng/validators.js";
import { files } from "../core/files/service.js";
import { permissions } from "../core/files/access.js";
import { chatAccess } from "./access.js";
import { can } from "../../platform/authz/index.js";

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
  const targets =
    (actor, projectId, known = new Map()) =>
    (code) => {
      if (!known.has(code)) known.set(code, record(actor, projectId, code));
      return known.get(code);
    };
  function describe(
    actor,
    row,
    photos = file.chatPhotos(actor, row.file_id ? [row.file_id] : []),
    target = targets(actor, row.project_id),
  ) {
    const { project_id: projectId, code, file_id: fileId } = row;
    const base = {
      id: row.id,
      mine: row.created_by === actor.userId,
      sender: row.sender,
      createdAt: row.created_at,
    };
    if (code) return { ...base, code, linkedRecord: target(code) };
    const photo = photos.get(fileId);
    check(photo, 403, "File access denied");
    const { meta, previewUrl, link } = photo;
    check(
      previewUrl && meta.taken_at && meta.project_id === projectId,
      422,
      "Project photo required",
    );
    const linkedRecord = link
      ? target(link.entity_type + ":" + link.entity_id)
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
  // With `after`, the id of the last message on the screen, only newer ones.
  function list(actor, projectId, after) {
    guard(actor, projectId);
    const members = db
      .prepare(
        "SELECT u.id AS userId,u.company_id AS companyId,u.name,json_group_array(json_object('code',a.role_code,'projectId',a.project_id)) AS roles FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id AND a.company_id=u.company_id WHERE u.company_id=? AND u.deleted_at IS NULL AND a.deleted_at IS NULL AND (a.project_id=? OR a.project_id IS NULL) AND (a.expires_on IS NULL OR a.expires_on>=date('now','+330 minutes')) GROUP BY u.id ORDER BY u.name",
      )
      .all(actor.companyId, projectId)
      .map((u) => ({ ...u, roles: JSON.parse(u.roles) }))
      .filter(
        (member) =>
          can(member, "ui.home.view", { projectId }) &&
          can(member, "core.file.view", { projectId }),
      )
      .map((u) => u.name);
    check(after === undefined || valid(after), 422, "Invalid message");
    const last =
      after &&
      db
        .prepare(
          "SELECT created_at,id FROM msg_media WHERE company_id=? AND project_id=? AND id=?",
        )
        .get(actor.companyId, projectId, after);
    const rows = db
      .prepare(
        "SELECT m.*,u.name AS sender FROM msg_media m JOIN iam_users u ON u.id=m.created_by AND u.company_id=m.company_id WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL AND (m.created_at,m.id)>(?,?) ORDER BY m.created_at DESC,m.id DESC LIMIT 100",
      )
      .all(actor.companyId, projectId, last?.created_at ?? "", last?.id ?? "")
      .reverse();
    // A full page may have left older new messages out. Then it replaces the list.
    const newer = !!last && rows.length < 100;
    const photos = file.chatPhotos(
        actor,
        rows.map((r) => r.file_id).filter(Boolean),
      ),
      target = targets(actor, projectId);
    const messages = rows.map((row) => {
      try {
        return describe(actor, row, photos, target);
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
    return {
      members,
      messages,
      newer,
      ...(covering.length ? { covering } : {}),
    };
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
