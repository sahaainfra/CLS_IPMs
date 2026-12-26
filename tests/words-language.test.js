import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server, messages } from "./helpers/auth.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";

async function account(user, language) {
  const jar = new Map();
  if (user) {
    const call = client(jar);
    const result = await call("login", { user, password, language });
    if (result.challenge)
      await call("otp/verify", {
        challenge: result.challenge,
        code: messages.at(-1).code,
        language,
      });
  }
  return async (path, body, status = 200) => {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      {
        method: body ? "PUT" : "GET",
        body: JSON.stringify(body),
        headers: {
          "Content-Type": "application/json",
          cookie: [...jar.values()].join("; "),
          "Idempotency-Key": crypto.randomUUID(),
        },
      },
    );
    const json = await response.json();
    assert.equal(response.status, status, path + " " + json.error?.message);
    return json.data;
  };
}
const put = "iam/me/language",
  summary = "core/words/summary";
test("the first successful choice survives login, changes only for its owner and leaves an audit entry", async () => {
  const guest = await account();
  await guest(put, { language: "hi" }, 401);
  await guest(summary, undefined, 401);
  const user = "ramesh.p";
  const first = await account(user, "te");
  const before = await first("iam/me");
  assert.equal(before.language, "te");
  assert.ok(before.language_chosen_at);
  const again = await account(user, "hi");
  assert.equal((await again("auth/me")).language, "te");
  await first(put, { language: "hi", userId: "another" }, 403);
  await first(put + "?id=another", { language: "hi" }, 403);
  await first(put, { language: "xx" }, 422);
  assert.equal((await first(put, { language: "hi" })).language, "hi");
  assert.equal((await again("iam/me")).language, "hi");
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_audit WHERE entity='iam_users' AND record_id=? AND created_by=? AND json_extract(after_json,'$.event.action')='language'",
      )
      .get(before.userId, before.userId).n,
    2,
  );
  verifyAudit(db, "CLS");
});
test("only privileged users see review counts", async () => {
  for (const u of ["kiran.j", "ramesh.p", "mahesh.r"])
    await (
      await account(u)
    )(summary, undefined, 403);
  for (const u of ["admin.cls", "ravi.s", "it.admin"]) {
    const report = await (await account(u))(summary);
    assert.ok(report.texts > 0 && report.terms >= 989 && report.unreviewed > 0);
  }
});
test("disabling the feature masks the preference without overwriting it", async () => {
  const call = await account("ramesh.p");
  const set = db.prepare(
    "UPDATE core_feature_flags SET enabled=? WHERE flag='ff.core.words1' AND scope='company' AND target='CLS'",
  );
  set.run(0);
  try {
    assert.equal((await call("iam/me")).language, "en");
    await call(put, { language: "te" }, 404);
  } finally {
    set.run(1);
  }
  assert.equal((await call("iam/me")).language, "hi");
});
