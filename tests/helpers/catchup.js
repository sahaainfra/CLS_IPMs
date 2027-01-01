import assert from "node:assert/strict";
import { identity } from "../../src/server/platform/authz/index.js";
import { db, client, password, server, messages, startAt } from "./auth.js";
export { db, startAt };
export const deps = { db, config: { mode: "test", demo: true } };
export const actor = (login) =>
  identity(db, db.prepare("SELECT * FROM iam_users WHERE login=?").get(login));
// `jar` holds the cookies of a person who is signed in already.
export async function login(user, jar = undefined) {
  const signedIn = !!jar;
  jar ??= new Map();
  const auth = client(jar);
  const grant = signedIn ? {} : await auth("login", { user, password });
  if (grant.challenge)
    await auth("otp/verify", {
      challenge: grant.challenge,
      code: messages.at(-1).code,
    });
  return async (
    path,
    method = "GET",
    body,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      {
        method,
        headers: {
          cookie: [...jar.values()].join("; "),
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(body),
      },
    );
    if (
      [
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ].some((type) => res.headers.get("content-type")?.includes(type))
    ) {
      assert.equal(res.status, status);
      return Buffer.from(await res.arrayBuffer());
    }
    const json = await res.json();
    assert.equal(
      res.status,
      status,
      method + " " + path + " " + JSON.stringify(json.error),
    );
    return json.data;
  };
}
