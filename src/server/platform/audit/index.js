import { createHash, randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
// Where a change comes from. A job of the server has no web page or phone.
const request = new AsyncLocalStorage();
export const channelOf = (agent) =>
  /Mobi|Android|iPhone|iPad/i.test(agent ?? "") ? "PHONE" : "WEB";
export const auditChannel = (req, res, next) =>
  request.run(channelOf(req.get("User-Agent")), next);
function entryHash(row, seq, action, previous) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        row.company_id,
        seq,
        previous,
        row.id,
        row.entity,
        row.record_id,
        action,
        row.created_at,
        row.created_by,
        row.before_json,
        row.after_json,
      ]),
    )
    .digest("hex");
}
function append(db, row, action) {
  const tail = db
    .prepare(
      "SELECT seq,entry_hash FROM core_audit_chain WHERE company_id=? ORDER BY seq DESC LIMIT 1",
    )
    .get(row.company_id);
  const previous = tail?.entry_hash ?? "",
    seq = (tail?.seq ?? 0) + 1;
  db.prepare(
    `INSERT INTO core_audit_chain(id,company_id,created_at,created_by,updated_at,updated_by,audit_id,seq,action,previous_hash,entry_hash)
 VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    row.id,
    row.company_id,
    row.created_at,
    row.created_by,
    row.created_at,
    row.created_by,
    row.id,
    seq,
    action,
    previous,
    entryHash(row, seq, action, previous),
  );
}
export function chainExistingAudit(db) {
  for (const row of db
    .prepare("SELECT * FROM core_audit ORDER BY company_id,created_at,id")
    .all())
    append(db, row, "legacy");
}
export function verifyAudit(db, company) {
  let previous = "",
    seq = 0;
  const rows = db
    .prepare(
      "SELECT a.*,c.seq,c.previous_hash,c.action,c.entry_hash FROM core_audit a LEFT JOIN core_audit_chain c ON c.audit_id=a.id AND c.company_id=a.company_id WHERE a.company_id=? ORDER BY c.seq",
    )
    .all(company);
  for (const row of rows) {
    if (
      row.seq !== ++seq ||
      row.previous_hash !== previous ||
      entryHash(row, seq, row.action, previous) !== row.entry_hash
    )
      return false;
    previous = row.entry_hash;
  }
  return true;
}
export function audit(db) {
  return function writeAudit(
    actor,
    { entity, entityId, action, before = null, after = null },
  ) {
    const row = {
      id: randomUUID(),
      company_id: actor.companyId,
      entity,
      record_id: String(entityId),
      before_json: JSON.stringify(before),
      after_json: JSON.stringify(after),
      created_at: new Date().toISOString(),
      created_by: String(actor.userId),
    };
    db.exec("SAVEPOINT audit_write");
    try {
      db.prepare(
        "INSERT INTO core_audit(id,company_id,entity,record_id,before_json,after_json,created_at,created_by,channel) VALUES(?,?,?,?,?,?,?,?,?)",
      ).run(
        row.id,
        row.company_id,
        entity,
        row.record_id,
        row.before_json,
        row.after_json,
        row.created_at,
        row.created_by,
        request.getStore() ?? null,
      );
      append(db, row, action);
      db.exec("RELEASE audit_write");
    } catch (e) {
      db.exec("ROLLBACK TO audit_write; RELEASE audit_write");
      throw e;
    }
  };
}
// Preserve the existing positional API for IAM, revisions and workflow.
export function writeAudit(
  db,
  companyId,
  entity,
  entityId,
  before,
  after,
  userId = "seed",
) {
  const action =
    after?.event?.action ??
    (typeof after?.event === "string"
      ? after.event
      : before == null
        ? "create"
        : "update");
  audit(db)({ companyId, userId }, { entity, entityId, action, before, after });
}

export function mask(value, key = "") {
  const field = key.toLowerCase().replace(/[^a-z]/g, "");
  if (
    /aadhaa?r|adhar|bankaccount|accountnumber|accountno|acctno|bankacno|password|secret|totp|token|pinhash/.test(
      field,
    )
  )
    return "••••";
  if (Array.isArray(value)) return value.map((item) => mask(item));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, mask(v, k)]),
    );
  if (typeof value === "string") {
    if (/^\s*[\[{]/.test(value)) {
      try {
        return JSON.stringify(mask(JSON.parse(value)));
      } catch {
        /* Free text. */
      }
    }
    return value
      .replace(/\b(?:\d[ -]?){11}\d\b/g, "••••")
      .replace(
        /((?:bank\s*)?(?:account|acct|a\/c)(?:\s*(?:number|no))?\s*[:#-]?\s*)\d[\d -]{4,}/gi,
        "$1••••",
      );
  }
  return value;
}
