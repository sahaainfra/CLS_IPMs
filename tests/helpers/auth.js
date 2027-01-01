import { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../../src/server/app.js";
import { openDatabase } from "../../src/server/platform/db/index.js";
import { token } from "../../src/server/platform/auth/crypto.js";
import { loadDemo } from "./seeded.js";
const db = openDatabase(":memory:"),
  password = token(),
  messages = [],
  config = {
    mode: "test",
    password,
    demo: true,
    origin: "https://cls.example",
  };
let now = Date.now(),
  server;
before(async () => {
  loadDemo(db, config);
  server = createApp({
    db,
    config,
    clock: () => now,
    deliver: (m) => messages.push(m),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => {
  server.close();
  db.close();
});
function client(jar = new Map()) {
  return async (path, body = {}, status = 200, key = token()) => {
    const get = path.startsWith("me");
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/auth/" + path,
      {
        method: get ? "GET" : "POST",
        headers: {
          "Idempotency-Key": key,
          "Content-Type": "application/json",
          cookie: [...jar.values()].join("; "),
        },
        body: get ? undefined : JSON.stringify(body),
      },
    );
    const json = await res.json();
    assert.equal(res.status, status, path + " " + json.error?.code);
    for (const cookie of res.headers.getSetCookie()) {
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /SameSite=Lax/);
      jar.set(cookie.split("=")[0], cookie.split(";")[0]);
    }
    return json.error ?? json.data;
  };
}
// A test file that takes stored files of the demo away gives `config` its own
// fileRoot and fills it with demoFiles().
export { db, client, config, password, messages, server };
export function advance(ms) {
  now += ms;
}
export function clock() {
  return now;
}
/** Sets the clock of the server, for a test whose papers have fixed days: with the real clock their month closes one day, and their dates pass. Call it before the first sign-in. */
export function startAt(instant) {
  now = Date.parse(instant);
}
