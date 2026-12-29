import { createHash, randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
// Where a change comes from. A job of the server has no web page or phone.
const request = new AsyncLocalStorage();
export const channelOf = (agent) =>
  /Mobi|Android|iPhone|iPad/i.test(agent ?? "") ? "PHONE" : "WEB";
/** The program and the machine of a person in a few words, never the whole line. */
export function deviceOf(agent) {
  const text = agent ?? "",
    of = (names) => names.find(([key]) => text.includes(key))?.[1];
  const program = of([
      ["Edg", "Edge"],
      ["OPR", "Opera"],
      ["SamsungBrowser", "Samsung Internet"],
      ["Firefox", "Firefox"],
      ["FxiOS", "Firefox"],
      ["Chrome", "Chrome"],
      ["CriOS", "Chrome"],
      ["Safari", "Safari"],
    ]),
    machine = of([
      ["Android", "Android"],
      ["iPhone", "iPhone"],
      ["iPad", "iPad"],
      ["Windows", "Windows"],
      ["Mac OS", "Mac"],
      ["CrOS", "ChromeOS"],
      ["Linux", "Linux"],
    ]);
  return (
    [program, machine].filter(Boolean).join(", ") || text.slice(0, 60) || null
  );
}
export const auditChannel = (req, res, next) =>
  request.run(
    {
      channel: channelOf(req.get("User-Agent")),
      ip: req.ip ?? null,
      device: deviceOf(req.get("User-Agent")),
    },
    next,
  );
/** @type {Map<string,Set<(db:any,actor:{companyId:string,userId:string},id:string)=>void>>} */
const watchers = new Map();
/** Tells `fn` of every saved row of a table, in the transaction of the save. The
 * links between papers are written this way, so that no module can forget one. */
export function onSaved(entity, fn) {
  if (!watchers.has(entity)) watchers.set(entity, new Set());
  watchers.get(entity).add(fn);
  return () => watchers.get(entity).delete(fn);
}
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
    const from = request.getStore(),
      row = {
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
      // Address and device exist only for a call that came over the web.
      const place = from?.ip || from?.device ? [from.ip, from.device] : [];
      db.prepare(
        `INSERT INTO core_audit(id,company_id,entity,record_id,before_json,after_json,created_at,created_by,channel${place.length ? ",ip,device" : ""}) VALUES(?,?,?,?,?,?,?,?,?${place.length ? ",?,?" : ""})`,
      ).run(
        row.id,
        row.company_id,
        entity,
        row.record_id,
        row.before_json,
        row.after_json,
        row.created_at,
        row.created_by,
        from?.channel ?? null,
        ...place.map((x) => x ?? null),
      );
      append(db, row, action);
      db.exec("RELEASE audit_write");
    } catch (e) {
      db.exec("ROLLBACK TO audit_write; RELEASE audit_write");
      throw e;
    }
    for (const fn of watchers.get(entity) ?? []) fn(db, actor, row.record_id);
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
