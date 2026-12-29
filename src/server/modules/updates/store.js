import { randomUUID } from "node:crypto";
import { identity, can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { recordChange } from "../hr/repository.js";
import { putItem } from "../ui/items.js";
import { signatureOption } from "../../../shared/signatures.js";
import { check } from "../eng/validators.js";
export const instant = (d) => new Date((d.clock ?? Date.now)()).toISOString();
export const today = (d) =>
  new Date(instant(d)).toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
export const offset = (day, n) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export const atomic = (db, fn) =>
  db.isTransaction ? fn() : transaction(db, fn);
export function store(deps, a) {
  const { db } = deps,
    c = a.companyId,
    me = a.userId;
  const one = (s, ...v) => db.prepare(s).get(...v),
    all = (s, ...v) => db.prepare(s).all(...v);
  const find = (table, id) =>
    one(
      "SELECT * FROM " +
        table +
        " WHERE company_id=? AND id=? AND deleted_at IS NULL",
      c,
      id,
    );
  function save(table, fields, old = null, id = randomUUID(), audit = true) {
    const at = instant(deps),
      row = { ...fields, updated_at: at, updated_by: me };
    if (old) {
      id = old.id;
      check(
        db
          .prepare(
            "UPDATE " +
              table +
              " SET " +
              Object.keys(row)
                .map((k) => k + "=?")
                .join() +
              ",version=version+1 WHERE company_id=? AND id=? AND version=?",
          )
          .run(...Object.values(row), c, id, old.version).changes,
        409,
        "Record changed",
      );
    } else {
      Object.assign(row, { id, company_id: c, created_at: at, created_by: me });
      db.prepare(
        "INSERT INTO " +
          table +
          "(" +
          Object.keys(row).join() +
          ") VALUES(" +
          Object.keys(row)
            .map(() => "?")
            .join() +
          ")",
      ).run(...Object.values(row));
    }
    if (audit) recordChange(db, a, table, id, old);
    return id;
  }
  const person = (id) => {
    if (!id) return;
    const u = find("iam_users", id);
    return u && identity(db, u);
  };
  const role = (code, p, exclude = "") =>
    one(
      "SELECT u.id,u.name FROM iam_users u JOIN iam_assignments r ON r.company_id=u.company_id AND r.user_id=u.id WHERE u.company_id=? AND u.deleted_at IS NULL AND r.deleted_at IS NULL AND r.role_code=? AND (r.project_id IS NULL OR r.project_id=?) AND u.id<>? ORDER BY u.id LIMIT 1",
      c,
      code,
      p,
      exclude,
    );
  function manager(id, p) {
    const assigned = one(
      "SELECT manager FROM ui_reporting_lines WHERE company_id=? AND project_id=? AND person=? AND deleted_at IS NULL",
      c,
      p,
      id,
    )?.manager;
    if (assigned) return person(assigned)?.userId;
    const codes =
      person(id)
        ?.roles.filter((r) => !r.projectId || r.projectId === p)
        .map((r) => r.code) || [];
    const parent = [
      ["DIR", null],
      ["PD", "DIR"],
      ["HRMGR", "DIR"],
      ["PM", "PD"],
      ["PAY", "HRMGR"],
      ["ACCMGR", "CFO"],
      ["CFO", "DIR"],
      ["ACC", "ACCMGR"],
    ].find(([k]) => codes.includes(k));
    return parent && !parent[1] ? null : role(parent?.[1] || "PM", p, id)?.id;
  }
  const option = (code) => code==="iam.opt.requisition_only" ||
    Boolean(
      one(
        "SELECT enabled FROM ui_options WHERE company_id=? AND code=? AND deleted_at IS NULL",
        c,
        code,
      )?.enabled ?? (code!=="ops.opt.daily" && code!==signatureOption && !code.startsWith("wf.opt.fast_lane")),
    );
  function assign(
    id,
    owner,
    project,
    module,
    title,
    detail,
    due,
    link,
    permission = "ui.home.view",
  ) {
    const user = person(owner);
    check(
      user && can(user, permission, { projectId: project }),
      422,
      "Choose an eligible project member",
    );
    const existing = find("ui_work_items", id);
    if (existing) {
      if (
        !existing.completed_at &&
        (existing.user_id !== owner || existing.due !== due)
      )
        save("ui_work_items", { user_id: owner, due, detail, title }, existing);
      return;
    }
    putItem(db, user, {
      id,
      project,
      module,
      kind: "task",
      title,
      detail,
      due,
      link,
      permission,
    });
  }
  function finish(id) {
    const row = find("ui_work_items", id);
    if (row && !row.completed_at)
      save("ui_work_items", { completed_at: instant(deps) }, row);
  }
  return {
    one,
    all,
    find,
    save,
    person,
    role,
    manager,
    option,
    assign,
    finish,
    c,
    me,
    deps,
  };
}
