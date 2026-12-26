import { client, password, messages, server } from "./auth.js";
import assert from "node:assert/strict";
export async function loginWords(user) {
  const jar = new Map(),
    call = client(jar);
  const data = await call("login", { user, password });
  if (data.challenge)
    await call("otp/verify", {
      challenge: data.challenge,
      code: messages.at(-1).code,
    });
  return async (path, body, status = 200, key = crypto.randomUUID()) => {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/core/words" + path,
      {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          cookie: [...jar.values()].join("; "),
          "Idempotency-Key": key,
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    if (path === "/export" && response.ok)
      return Buffer.from(await response.arrayBuffer());
    const json = await response.json();
    assert.equal(response.status, status, path + " " + json.error?.message);
    return json.error ?? json.data;
  };
}
export async function wordPeople() {
  const admin = await loginWords("sridhar.v");
  for (const [authority, login] of [
    ["edit", "admin.cls"],
    ["approve", "it.admin"],
  ])
    await admin("/settings", { language: "te", authority, login });
  return {
    admin,
    editor: await loginWords("admin.cls"),
    approver: await loginWords("it.admin"),
  };
}
