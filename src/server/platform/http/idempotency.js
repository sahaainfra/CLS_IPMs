import { createHash, randomUUID } from "node:crypto";
import { transaction } from "../db/index.js";
import { check, valid } from "../../modules/eng/validators.js";
function canonical(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}
// Synchronous endpoints keep their business write and replay receipt atomic.
export function replay({ db }, req, run, required = true) {
  // A session that ran out is told so, also to an entry that waited on a phone.
  check(req.actor?.userId, 401, "Sign in required");
  const key = req.get("Idempotency-Key");
  if (!required && !key) return run();
  check(valid(key), 422, "Idempotency-Key required");
  const { companyId, userId } = req.actor;
  const scope = [
    companyId,
    userId,
    req.method,
    (req.originalUrl || req.path).split("?")[0],
    key,
  ];
  const hash = createHash("sha256")
    .update(canonical([req.query, req.body]))
    .digest("hex");
  function execute() {
    const old = db
      .prepare(
        "SELECT * FROM core_idempotency_keys WHERE company_id=? AND actor=? AND method=? AND path=? AND request_key=?",
      )
      .get(...scope);
    if (old) {
      check(old.request_hash === hash, 409, "Key already used");
      return { status: old.status, body: JSON.parse(old.response_json) };
    }
    const result = run();
    check(
      !result?.then && Number.isInteger(result.status),
      422,
      "Synchronous response required",
    );
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO core_idempotency_keys(id,company_id,actor,method,path,request_key,request_hash,response_json,status,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      randomUUID(),
      ...scope,
      hash,
      JSON.stringify(result.body),
      result.status,
      now,
      userId,
      now,
      userId,
    );
    return result;
  }
  return db.isTransaction ? execute() : transaction(db, execute);
}
const middleware = (required) => (deps, handler) => (req, res, next) => {
  try {
    const result = replay(
      deps,
      req,
      () => {
        let answer;
        const json = res.json;
        res.json = function (body) {
          answer = { status: res.statusCode, body };
          return res;
        };
        try {
          const value = handler ? handler(req, res) : next();
          check(!value?.then, 422, "Use a synchronous handler");
          check(
            answer || value !== undefined,
            422,
            "Synchronous JSON response required",
          );
          return answer ?? { status: res.statusCode, body: value };
        } finally {
          res.json = json;
        }
      },
      required,
    );
    return res.status(result.status).json(result.body);
  } catch (error) {
    next(error);
  }
};
export const idempotent = middleware(false);
export const idempotentRequired = middleware(true);
