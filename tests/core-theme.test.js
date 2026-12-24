import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server } from "./helpers/auth.js";
import { letterhead } from "../src/server/modules/core/reports.js";
import { readTheme } from "../src/server/modules/core/theme.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";

const jars = {};
async function login(user) {
  const jar = (jars[user] = new Map());
  await client(jar)("login", { user, password });
  return async (method, body, status = 200, key = crypto.randomUUID()) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/core/theme",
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
    const json = await res.json();
    assert.equal(res.status, status, user + " " + json.error?.message);
    return json.data;
  };
}
const audits = () =>
  db
    .prepare(
      "SELECT * FROM core_audit WHERE company_id='CLS' AND entity='core_company_profile'",
    )
    .all();

test("IT admins set one theme for their company and everyone reads it", async () => {
  const admin = await login("admin.cls");
  // Director, project manager and an ordinary user.
  const others = await Promise.all(
    ["mahesh.r", "ramesh.p", "kiran.j"].map(login),
  );
  db.prepare("DELETE FROM core_company_profile WHERE company_id='CLS'").run();
  const papers = letterhead(db, "CLS"),
    written = audits().length;
  assert.deepEqual(await admin("GET"), { theme: "blue", version: 0 });
  for (const other of others) {
    assert.equal((await other("GET")).theme, "blue");
    await other("PATCH", { theme: "teal", version: 0 }, 403);
  }
  await admin("PATCH", { theme: "green", version: 0 }, 422);
  await admin("PATCH", { theme: "teal" }, 422);
  assert.equal(audits().length, written);

  const key = crypto.randomUUID();
  const saved = await admin("PATCH", { theme: "teal", version: 0 }, 200, key);
  assert.deepEqual(saved, { theme: "teal", version: 1 });
  // A repeated request changes nothing.
  assert.deepEqual(
    await admin("PATCH", { theme: "teal", version: 0 }, 200, key),
    saved,
  );
  await admin("PATCH", { theme: "violet", version: 0 }, 409);
  assert.deepEqual(letterhead(db, "CLS"), papers);

  for (const [i, user] of ["mahesh.r", "ramesh.p", "kiran.j"].entries()) {
    assert.equal((await others[i]("GET")).theme, "teal");
    assert.equal((await client(jars[user])("me")).theme, "teal");
  }
  await admin("PATCH", { theme: "violet", version: 1 });
  const entries = audits().slice(written);
  assert.equal(entries.length, 2);
  const last = JSON.stringify(entries.at(-1));
  assert.match(last, /teal/);
  assert.match(last, /violet/);
  assert.ok(verifyAudit(db, "CLS"));
});

test("the other administrator roles may also change it", async () => {
  for (const user of ["it.admin", "sridhar.v"]) {
    const admin = await login(user);
    const { version } = await admin("GET");
    await admin("PATCH", { theme: "teal", version });
  }
});

test("another company keeps its own theme and a disabled flag shows blue", async () => {
  const deps = { db, config: { mode: "test" } };
  const now = "2026-12-24";
  db.prepare(
    "INSERT INTO core_companies(id,company_id,name,address,gstin,created_at,created_by,updated_at,updated_by) VALUES('OTHER','OTHER','Other','','',?,'test',?,'test')",
  ).run(now, now);
  assert.equal(readTheme(deps, "CLS").theme, "teal");
  assert.equal(readTheme(deps, "OTHER").theme, "blue");
  db.prepare(
    "INSERT INTO core_company_profile(id,company_id,logo,pan,cin,theme,created_at,created_by,updated_at,updated_by) VALUES('other','OTHER','O','','','violet',?,'test',?,'test')",
  ).run(now, now);
  assert.equal(readTheme(deps, "OTHER").theme, "violet");
  assert.equal(readTheme(deps, "CLS").theme, "teal");
  const admin = await login("admin.cls");
  const { version } = await admin("GET");
  const flag = db.prepare(
    "UPDATE core_feature_flags SET enabled=? WHERE flag='ff.core.theme' AND scope='company' AND company_id='CLS'",
  );
  assert.equal(flag.run(0).changes, 1);
  try {
    assert.equal((await admin("GET")).theme, "blue");
    assert.equal((await client(jars["admin.cls"])("me")).theme, "blue");
    await admin("PATCH", { theme: "violet", version }, 404);
  } finally {
    flag.run(1);
  }
  assert.equal((await admin("GET")).theme, "teal");
});
