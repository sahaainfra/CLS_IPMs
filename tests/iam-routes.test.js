import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server } from "./helpers/auth.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";

async function login(user) {
  const jar = new Map();
  await client(jar)("login", { user, password });
  return async (path, status = 200, body, key = crypto.randomUUID()) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/iam/" + path,
      {
        method: body ? "POST" : "GET",
        headers: {
          cookie: [...jar.values()].join("; "),
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    assert.equal(res.status, status, path);
    return (await res.json()).data;
  };
}
test("welcome, profile, security and sessions are personal and check project and permission", async () => {
  const get = await login("kiran.j");
  const views = ["welcome", "profile", "security", "sessions"];
  for (const view of views)
    await get("account?view=" + view + "&projectId=NH44-B", 403);
  assert.deepEqual(
    (await get("account")).projects.map((p) => p.code),
    ["LVR-A"],
  );
  const profile = await get("account?view=profile");
  assert.equal(profile.name, "Kiran J");
  assert.ok(profile.email && profile.phone);
  const security = await get("account?view=security");
  assert.deepEqual(Object.keys(security).sort(), [
    "authenticator",
    "minLength",
    "pin",
  ]);
  const { sessions } = await get("account?view=sessions");
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].current, 1);
  assert.ok(sessions[0].expires && !sessions[0].id);
  await get("account?view=bad", 422);
  await get("account?projectId=!", 422);
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE iam_assignments SET deleted_at='2026-12-19' WHERE user_id='CLS:kiran.j'",
    );
    for (const view of views) await get("account?view=" + view, 403);
    await get("profile", 403, profile);
  } finally {
    db.exec("ROLLBACK");
  }
});
test("profile saves once with audit and version checks without changing recovery channels", async () => {
  const get = await login("admin.cls");
  const initial = await get("account?view=profile");
  const form = {
    ...initial,
    name: "My display",
    email: "contact@example.org",
    phone: "+91 9000000000",
  };
  await get("profile", 422, { ...form, userId: "other" });
  await get("profile", 422, { ...form, email: "bad" });
  await get("profile", 422, form, "");
  const key = crypto.randomUUID();
  const saved = await get("profile", 200, form, key);
  assert.deepEqual(saved, { ...form, version: 1 });
  await get("profile", 409, form, key);
  await get("profile", 409, form);
  assert.deepEqual(await get("account?view=profile"), saved);
  assert.equal((await get("account")).name, form.name);
  assert.equal(
    db.prepare("SELECT email FROM iam_users WHERE login='admin.cls'").get()
      .email,
    initial.email,
  );
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM core_audit WHERE entity='iam_profiles'")
      .get().n,
    1,
  );
  assert.ok(verifyAudit(db, "CLS"));
});
test("Users and Roles enforce scoped reads, flag and permissions", async () => {
  const admin = await login("admin.cls"),
    other = await login("kiran.j");
  for (const path of ["home?view=users", "roles?"]) {
    await other(path, 403);
    await admin(path + "&projectId=bad!", 422);
    await admin(path + "&projectId=OTHER", 403);
    for (const project of ["LVR-A", "NH44-B"]) {
      const data = await admin(path + "&projectId=" + project);
      const rows = data.accounts ?? data.rows;
      assert.ok(
        rows.length &&
          rows.every((r) => r.title && r.code && r.project === project),
      );
      if (data.rows) assert.ok(rows.every((r) => r.members > 0));
      else
        assert.ok(
          rows.every((r) => r.lastSignIn && [0, 1].includes(r.twoStep)),
        );
    }
  }
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE scope='company' AND flag='ff.iam.p0203'",
    );
    for (const path of ["account", "roles", "home?view=users"])
      await admin(path, 404);
  } finally {
    db.exec("ROLLBACK");
  }
});

test("administration pages use live company and project data and enforce every route", async () => {
  const read = await login("admin.cls"),
    deny = await login("kiran.j");
  const views = [
    "assignments",
    "effective-access",
    "policy",
    "organisation",
    "projects",
    "org-chart",
    "cost-centres",
    "login-history",
  ];
  for (const view of views) {
    await deny(view, 403);
    await read(view + "?projectId=unknown", 403);
    await read(view + "?projectId=!", 422);
    const both = await read(view);
    assert.deepEqual(
      both.projects.map((p) => p.code),
      ["LVR-A", "NH44-B"],
    );
    for (const project of both.projects) {
      const { rows, policy, designations } = await read(
        view + "?projectId=" + project.code,
      );
      if (view === "policy") {
        assert.ok(
          policy.minLength >= 8 && policy.mandatoryRoles.includes("DIR"),
        );
        continue;
      }
      assert.ok(
        rows.length && rows.every((r) => r.project === project.code && r.id),
      );
      if (view === "assignments")
        assert.ok(rows.every((r) => r.name && r.roles.length));
      if (view === "effective-access") {
        assert.ok(
          rows
            .find((r) => r.name === "Admin CLS")
            .permissions.includes("iam.security.view"),
        );
        assert.ok(
          !rows
            .find((r) => r.name === "Ravi S")
            .permissions.includes("iam.security.view"),
        );
      }
      if (view === "organisation")
        assert.ok(
          designations.some((d) => d.code === "SE" && d.grade === "G4"),
        );
      if (["projects", "organisation"].includes(view))
        assert.ok(
          rows[0].sites.length &&
            rows[0].stores.length &&
            rows[0].valuePaise > 0,
        );
      if (view === "org-chart")
        assert.ok(rows[0].lead && rows[1].reportsTo === rows[0].name);
      if (view === "cost-centres")
        assert.deepEqual(
          rows.map((r) => r.kind),
          ["cost", "profit"],
        );
      if (view === "login-history") {
        assert.ok(
          rows.some((r) => r.event === "session") &&
            rows.some((r) => r.event === "observed"),
        );
        assert.ok(rows.every((r) => !r.payload && r.at && r.name));
      }
    }
  }
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.iam.p0203' AND scope='company'",
    );
    for (const view of views) await read(view, 404);
  } finally {
    db.exec("ROLLBACK");
  }
});
