import test from "node:test";
import assert from "node:assert/strict";
import { db, actor, deps, login } from "./helpers/catchup.js";
import { replay } from "../src/server/platform/http/idempotency.js";
test("request key checks actor, method, path and canonical body", () => {
  const req = {
    actor: actor("suresh.k"),
    method: "POST",
    path: "/test",
    get: () => null,
    body: { a: 1, b: 2 },
  };
  let n = 0;
  const save = () => ({ status: 201, body: { n: ++n } });
  assert.throws(() => replay(deps, req, save), { status: 422 });
  req.get = () => "key";
  const result = replay(deps, req, save);
  req.body = { b: 2, a: 1 };
  assert.deepEqual(replay(deps, req, save), result);
  req.body = { a: 2 };
  assert.throws(() => replay(deps, req, save), { status: 409 });
  assert.equal(n, 1);
});
import {
  idempotentRequired,
  idempotent,
} from "../src/server/platform/http/idempotency.js";
test("middleware replays JSON and status and accepts optional keys", () => {
  let n = 0,
    key;
  const req = {
    actor: actor("suresh.k"),
    method: "POST",
    path: "/create",
    get: () => key,
    body: {},
  };
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      return [this.statusCode, body];
    },
  };
  const save = (_, r) => r.status(201).json({ n: ++n });
  const call = (factory) =>
    factory(deps, save)(req, res, (e) => {
      throw e;
    });
  assert.throws(() => call(idempotentRequired), { status: 422 });
  assert.deepEqual(call(idempotent), [201, { n: 1 }]);
  key = "create";
  assert.deepEqual(call(idempotentRequired), [201, { n: 2 }]);
  assert.deepEqual(call(idempotentRequired), [201, { n: 2 }]);
});
