import { randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { writeAudit } from "../audit/index.js";
import { check, valid } from "../../modules/eng/validators.js";
import catalogue from "./reasons.json" with { type: "json" };

export function seedReasons(db, company, at = new Date().toISOString()) {
  for (const [code, label] of Object.entries(catalogue)) {
    const id = company + ":" + code;
    if (
      db
        .prepare(
          `INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
 VALUES(?,?,?,?,?,?,'seed','seed') ON CONFLICT(company_id,code) DO NOTHING`,
        )
        .run(id, company, code, label, at, at).changes
    )
      writeAudit(db, company, "core_revision_reasons", id, null, {
        code,
        label,
      });
  }
}

export function changes(left, right) {
  const lines = [];
  for (const lineKey of new Set([...left.keys(), ...right.keys()])) {
    const old = left.get(lineKey),
      next = right.get(lineKey);
    if (isDeepStrictEqual(old, next)) continue;
    const oldAmount = old?.amount ?? null,
      newAmount = next?.amount ?? null;
    const difference = (newAmount ?? 0) - (oldAmount ?? 0);
    check(Number.isSafeInteger(difference));
    lines.push({
      lineKey,
      changeKind: !old ? "ADDED" : !next ? "REMOVED" : "CHANGED",
      old: old ?? null,
      new: next ?? null,
      oldAmount,
      newAmount,
      difference,
    });
  }
  return lines;
}
// The module remains authoritative. Store only a digest of the submitted
// projection on the workflow, so a same-total edit cannot bypass review.
export function fingerprint(data) {
  const lines = Object.fromEntries(data.lines);
  const json = JSON.stringify({ ...data, lines }, (key, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, value[k]]),
    );
  });
  return createHash("sha256").update(json).digest("hex");
}
export function snapshot(owner, actor, recordId, projectId) {
  const data = owner.snapshot(actor, recordId);
  check(
    data?.projectId === undefined || data.projectId === projectId,
    403,
    "Project mismatch",
  );
  check(
    data && Number.isSafeInteger(data.amount) && data.amount >= 0,
    422,
    "Amount must be in integer paise",
  );
  const {
    lines = [],
    summary = {},
    effectiveFrom = null,
    impactDays = 0,
  } = data;
  check(
    Array.isArray(lines) &&
      summary &&
      typeof summary === "object" &&
      !Array.isArray(summary) &&
      Number.isSafeInteger(impactDays),
  );
  if (effectiveFrom !== null)
    check(
      typeof effectiveFrom === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) &&
        Number.isFinite(Date.parse(effectiveFrom)) &&
        new Date(effectiveFrom).toISOString().slice(0, 10) === effectiveFrom,
    );
  const map = new Map();
  for (const line of lines) {
    check(
      valid(line?.lineKey) &&
        !map.has(line.lineKey) &&
        (line.amount == null || Number.isSafeInteger(line.amount)),
      422,
      "Invalid or duplicate revision line",
    );
    map.set(line.lineKey, line);
  }
  return {
    lines: map,
    effectiveFrom,
    summary: { ...summary, amount: data.amount, impactDays },
  };
}
export function register(db, actor, at) {
  const company = actor.companyId,
    user = actor.userId;
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const row = (id) =>
    one(
      "SELECT * FROM core_revisions WHERE company_id=? AND id=? AND deleted_at IS NULL",
      company,
      id,
    );
  const list = (type, key) =>
    all(
      "SELECT * FROM core_revisions WHERE company_id=? AND entity_type=? AND entity_key=? AND deleted_at IS NULL ORDER BY rev_no DESC",
      company,
      type,
      key,
    );
  function save(before, fields) {
    // Field names are fixed by the register. All values use bound parameters.
    const values = { ...fields, updated_at: at, updated_by: user };
    let result;
    if (before) {
      result = one(
        "UPDATE core_revisions SET version=version+1," +
          Object.keys(values)
            .map((k) => k + "=?")
            .join() +
          " WHERE company_id=? AND id=? AND version=? RETURNING *",
        ...Object.values(values),
        company,
        before.id,
        before.version,
      );
      check(result, 409, "Revision changed. Refresh and retry.");
    } else {
      Object.assign(values, {
        company_id: company,
        created_at: at,
        created_by: fields.created_by ?? user,
      });
      result = one(
        "INSERT INTO core_revisions (" +
          Object.keys(values).join() +
          ") VALUES (" +
          Object.keys(values)
            .map(() => "?")
            .join() +
          ") RETURNING *",
        ...Object.values(values),
      );
    }
    writeAudit(
      db,
      company,
      "core_revisions",
      String(result.id),
      before,
      result,
      user,
    );
    return result;
  }
  function materialize(id) {
    const result = new Map();
    if (!id) return result;
    const rows = all(
      `WITH RECURSIVE lineage AS (
 SELECT id,parent_revision_id,rev_no FROM core_revisions WHERE company_id=? AND id=?
 UNION ALL SELECT r.id,r.parent_revision_id,r.rev_no FROM core_revisions r JOIN lineage p ON p.parent_revision_id=r.id WHERE r.company_id=? AND r.rev_no<p.rev_no)
 SELECT l.line_key,l.new_json FROM lineage p JOIN core_revision_lines l ON l.revision_id=p.id
 WHERE l.company_id=? AND l.deleted_at IS NULL ORDER BY p.rev_no,l.line_key`,
      company,
      id,
      company,
      company,
    );
    for (const line of rows) {
      if (line.new_json === null) result.delete(line.line_key);
      else result.set(line.line_key, JSON.parse(line.new_json));
    }
    return result;
  }
  function capture(before, fields, data) {
    const delta = changes(
      materialize(fields.parent_revision_id ?? before?.parent_revision_id),
      data.lines,
    );
    const summary = { ...data.summary, changedLines: delta.length };
    const r = save(before, {
      ...fields,
      effective_from: data.effectiveFrom,
      summary_json: JSON.stringify(summary),
    });
    const previousLines = before
      ? all(
          "SELECT line_key,change_kind,old_json,new_json,old_amount,new_amount FROM core_revision_lines WHERE revision_id=? AND deleted_at IS NULL",
          before.id,
        )
      : null;
    if (before)
      db.prepare(
        "UPDATE core_revision_lines SET deleted_at=?,updated_at=?,updated_by=?,version=version+1 WHERE revision_id=? AND deleted_at IS NULL",
      ).run(at, at, user, r.id);
    for (const line of delta) {
      db.prepare(
        `INSERT INTO core_revision_lines(id,company_id,created_at,updated_at,created_by,updated_by,revision_id,line_key,change_kind,old_json,new_json,old_amount,new_amount) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        randomUUID(),
        company,
        at,
        at,
        user,
        user,
        r.id,
        line.lineKey,
        line.changeKind,
        line.old ? JSON.stringify(line.old) : null,
        line.new ? JSON.stringify(line.new) : null,
        line.oldAmount,
        line.newAmount,
      );
    }
    writeAudit(
      db,
      company,
      "core_revision_lines",
      String(r.id),
      previousLines,
      delta,
      user,
    );
    return r;
  }
  return { one, all, row, list, save, capture, materialize };
}
