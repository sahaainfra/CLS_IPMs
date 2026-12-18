import { test } from "node:test";
import assert from "node:assert/strict";
import { client, password, db, messages } from "./helpers/auth.js";
test("generic recovery, single-use code, password composition, revocation, bounded history and audit", async () => {
  const one = client(),
    two = client(),
    api = client(),
    user = "ramesh.p";
  for (const call of [one, two])
    await call("login", { user, password, remember: true });
  assert.deepEqual(
    await api("forgot", { user: "absent" }),
    await api("forgot", { user }),
  );
  const code = messages.at(-1).code;
  assert.ok(messages.at(-1).resetLink.endsWith(code));
  for (const candidate of ["short1", "12345678", "abcdefgh", password])
    await api("reset", { code, password: candidate }, 422);
  const values = ["ChangeIt01", "ChangeIt02", "ChangeIt03", "ChangeIt04"];
  await api("reset", { code, password: values[0] });
  await api("reset", { code, password: values[1] }, 403);
  for (const call of [one, two]) await call("me", {}, 401);
  for (let i = 0; i < 3; i++) {
    const current = values[i];
    await api("login", { user, password: current });
    for (const previous of values.slice(0, i + 1))
      assert.ok(
        (await api("password", { current, password: previous }, 422)).details
          .reused,
      );
    await api("password", { current, password: values[i + 1] });
  }
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM iam_password_history").get().n,
    2,
  );
  const audit = db
    .prepare("SELECT after_json FROM core_audit WHERE entity='iam_security'")
    .all()
    .map((r) => JSON.parse(r.after_json));
  for (const event of ["forgot", "reset", "sessions-ended"])
    assert.ok(audit.some((a) => a.event === event));
  assert.ok(audit.some((a) => a.event === "sessions-ended" && a.count === 2));
  assert.ok(!JSON.stringify(audit).includes(code));
});
