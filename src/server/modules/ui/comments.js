// The record thread: what people write on a record itself, with the people they
// call and the photos and files that belong to it. One service for every module.
//
// A module says once how a record of its table opens:
//
//   registerCommentRecord("engg_rfis", (deps, actor, id) => ({
//     projectId, module, permission, title, link, closed, links }))
//
// `links` is for a module whose people name its records in a message: it gets the
// texts and answers { "DMS-0062": link } for the records that the reader may open.
// It throws 403 or 404 for a person who may not open the record. `closed` stops
// new words on a record that is over. Nothing is ever changed or deleted here.
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store, today } from "../updates/store.js";
const table = "ui_record_comments",
  right = "ui.home.view",
  fileKind = "COMMENT",
  records = new Map(),
  // The comments of this moment: a file comes with its comment, never later.
  writing = new Set();
// For `links`: find answers the link of one number, or nothing.
export const linksNamed = (find) => (texts) =>
  Object.fromEntries(
    [...new Set(texts.flatMap((x) => x.match(/\b[A-Z]{2,3}-\d{3,}\b/g) ?? []))]
      .slice(-100)
      .map((reference) => [reference, find(reference)])
      .filter(([, link]) => link),
  );
export function registerCommentRecord(type, open) {
  if (records.has(type) || typeof open !== "function")
    throw Error("The record thread of " + type + " is there already or has no function");
  records.set(type, open);
}
function openRecord(deps, actor, type, id) {
  check(actor?.userId, 401, "Sign in required");
  check(can(actor, right), 403, "Access denied");
  check(records.has(type) && valid(id), 404, "Record not found");
  return records.get(type)(deps, actor, String(id));
}
const mayOpen = (deps, person, type, id) => {
  try {
    return !!openRecord(deps, person, type, id);
  } catch (e) {
    if (e.status) return false;
    throw e;
  }
};
const callOf = (type, id, person) => ["comment", type, id, person].join(":");
// The files of many comments, read together.
function filesOf(deps, actor, s, ids) {
  const media = files(deps);
  return Map.groupBy(
    s
      .all(
        `SELECT entity_id,file_id FROM core_record_files WHERE company_id=? AND entity_type='${table}' AND entity_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY created_at,id`,
        s.c,
        JSON.stringify(ids),
      )
      .map((x) => {
        const f = media.get(actor, x.file_id);
        return {
          on: x.entity_id,
          id: f.id,
          name: f.name,
          url: f.downloadUrl,
          voice: f.mime === "audio/wav",
          picture: f.mime?.startsWith("image/") ? (f.previewUrl ?? f.downloadUrl) : null,
        };
      }),
    (x) => x.on,
  );
}
function thread(deps, actor, type, id) {
  const record = openRecord(deps, actor, type, id),
    s = store(deps, actor),
    rows = s.all(
      `SELECT c.*,u.name,(SELECT a.channel FROM core_audit a WHERE a.company_id=c.company_id AND a.entity='${table}' AND a.record_id=c.id ORDER BY a.created_at LIMIT 1) AS channel
       FROM ${table} c JOIN iam_users u ON u.id=c.created_by WHERE c.company_id=? AND c.entity_type=? AND c.entity_id=? AND c.deleted_at IS NULL ORDER BY c.created_at,c.id`,
      s.c,
      type,
      id,
    ),
    shown = can(actor, "core.file.view", { projectId: record.projectId })
      ? filesOf(deps, actor, s, rows.map((x) => x.id))
      : new Map(),
    roles = new Map(),
    role = (person) => {
      if (!roles.has(person)) roles.set(person, s.person(person)?.designation ?? null);
      return roles.get(person);
    },
    call = s.find("ui_work_items", callOf(type, id, actor.userId));
  return {
    mayWrite: !record.closed,
    called: !!call && !call.completed_at,
    links: record.links?.(rows.map((x) => x.body)) ?? {},
    rows: rows.map((x) => ({
      id: x.id,
      body: x.body,
      by: x.name,
      role: role(x.created_by),
      at: x.created_at,
      channel: x.channel,
      // Written without signal: the moment of the writing, next to that of the sending.
      madeAt: x.entered_offline ? x.made_at : null,
      mentions: JSON.parse(x.mentions_json),
      files: shown.get(x.id) ?? [],
    })),
  };
}
const listComments = (deps, { actor, query: q = {} }) =>
  thread(deps, actor, q.entityType, q.entityId);
// The people of the project who can open the record, for the @ of a comment.
function peopleOf(deps, { actor, query: q = {} }) {
  const { projectId } = openRecord(deps, actor, q.entityType, q.entityId),
    s = store(deps, actor);
  return s
    .all(
      "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.id<>? AND u.deleted_at IS NULL ORDER BY u.name",
      projectId,
      s.c,
      actor.userId,
    )
    .map(({ id }) => s.person(id))
    .filter((p) => p && mayOpen(deps, p, q.entityType, q.entityId))
    .map((p) => ({ id: p.userId, name: p.name, designation: p.designation }));
}
function addComment(deps, { actor, body: b }, key) {
  const { entityType: type, entityId: id, body, mentions = [], fileIds = [] } = b ?? {},
    record = openRecord(deps, actor, type, id),
    text = typeof body === "string" ? body.trim() : "",
    list = (v) => Array.isArray(v) && v.length <= 20 && v.every(valid);
  check(!record.closed, 409, "This record is closed");
  check(text.length > 0 && text.length <= 2000, 422, "Write the comment");
  check(list(mentions), 422, "Choose the persons");
  check(list(fileIds), 422, "Choose the file again");
  const s = store(deps, actor);
  return atomic(deps.db, () => {
    // Who may not open the record is not called to it.
    const people = [...new Set(mentions)].map((who) => {
      const person = s.person(who);
      check(
        person && mayOpen(deps, person, type, id),
        422,
        "Choose a person who can open this record",
      );
      return person;
    });
    const made = s.save(table, {
      project_id: record.projectId,
      entity_type: type,
      entity_id: id,
      body: text,
      mentions_json: JSON.stringify(
        people.map((p) => ({ id: p.userId, name: p.name })),
      ),
    });
    writing.add(made);
    try {
      for (const fileId of new Set(fileIds)) {
        check(s.find("core_files", fileId), 422, "Choose the file again");
        files(deps).attach(
          actor,
          { entityType: table, entityId: made, fileId, kind: fileKind, caption: record.title },
          key + "-" + fileId,
        );
      }
    } finally {
      writing.delete(made);
    }
    // Who answers has read the call.
    s.finish(callOf(type, id, actor.userId));
    for (const p of people) {
      if (p.userId === actor.userId) continue;
      const task = callOf(type, id, p.userId),
        old = s.find("ui_work_items", task);
      if (old)
        s.save(
          "ui_work_items",
          {
            completed_at: null,
            due: today(deps),
            title: `${record.title}: ${actor.name} wrote to you`,
            detail: text.slice(0, 200),
          },
          old,
        );
      else
        s.assign(
          task,
          p.userId,
          record.projectId,
          record.module,
          `${record.title}: ${actor.name} wrote to you`,
          text.slice(0, 200),
          today(deps),
          record.link,
          record.permission,
        );
    }
    return thread(deps, actor, type, id);
  });
}
// A person who was called says that it is read, without an answer.
function readCall(deps, { actor, body: b }) {
  openRecord(deps, actor, b?.entityType, b?.entityId);
  atomic(deps.db, () =>
    store(deps, actor).finish(callOf(b.entityType, b.entityId, actor.userId)),
  );
  return thread(deps, actor, b.entityType, b.entityId);
}
// Who may open the record may open the files of its comments.
export function withComments(deps) {
  const out = {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      [table](actor, id) {
        const row = store(out, actor).find(table, id);
        check(row, 404, "Record not found");
        const record = openRecord(out, actor, row.entity_type, row.entity_id);
        return {
          projectId: record.projectId,
          canView: true,
          canAttach: writing.has(id),
          canRemove: false,
          attachmentKinds: [fileKind],
        };
      },
    },
  };
  return out;
}
export const commentRoutes = [
  ["get", "/ui/comments", right, listComments],
  ["get", "/ui/comments/people", right, peopleOf],
  ["post", "/ui/comments", right, addComment, 201],
  ["post", "/ui/comments/read", right, readCall],
];
