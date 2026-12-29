import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, messages, server } from "./helpers/auth.js";
import { randomUUID } from "node:crypto";
async function login(user) {
  const jar = new Map(),
    auth = client(jar);
  const grant = await auth("login", { user, password });
  if (grant.challenge)
    await auth("otp/verify", {
      challenge: grant.challenge,
      code: messages.at(-1).code,
    });
  return async (path, status = 200, body, method = body ? "PUT" : "GET") => {
    const result = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/ui/" + path,
      {
        method,
        headers: {
          cookie: [...jar.values()].join("; "),
          "content-type": "application/json",
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify(body),
      },
    );
    assert.equal(result.status, status, path);
    return (await result.json()).data;
  };
}
test("registry, counts, flags, project isolation, context and search for Kiran and Ravi", async () => {
  const k = await login("kiran.j"),
    r = await login("ravi.s");
  for (const request of [k, r]) {
    const { groups } = await request("navigation");
    assert.ok(groups.length > 3);
    for (const group of groups) assert.equal(group.count, group.pages.length);
    const { entries } = await request("navigation/registry");
    assert.ok(entries.every((e) => e.icon && e.permission && e.flag));
    await request("search?q=site");
    await request("search/commands?q=home");
    await request("search?q=" + "x".repeat(121), 422);
    const bell = await request("bell");
    assert.ok(bell.count >= bell.items.length);
    assert.equal(bell.unread, 0);
  }
  assert.equal((await k("context-options")).projects.length, 1);
  assert.equal((await r("context-options")).projects.length, 2);
  await k("context", 403, { projectId: "NH44-B" });
  await k("bell?projectId=NH44-B", 403);
  await r("context", 422, {});
  for (let i = 0; i < 2; i++) await r("context", 200, { projectId: "NH44-B" });
  assert.equal((await r("context-options")).projectId, "NH44-B");
  assert.equal(
    db
      .prepare("SELECT COUNT(*) n FROM core_audit WHERE entity='ui_context'")
      .get().n,
    1,
  );
  const company = async (fn) =>
    (await fn("search/commands?q=Company")).items.some(
      (p) => p.path === "/core/home",
    );
  assert.equal(await company(k), false);
  assert.equal(await company(r), true);
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.core.p0103' AND company_id='CLS'",
  );
  assert.equal(await company(r), false);
  assert.ok(
    !(await r("navigation")).groups
      .flatMap((g) => g.pages)
      .some((p) => p.flag === "ff.core.p0103"),
  );
});
test("bell counts only unread receipts for this user in an authorized project", async () => {
  const k = await login("kiran.j");
  for (const [id, project, user, read] of [
    ["a", "LVR-A", "kiran.j", null],
    ["b", "NH44-B", "kiran.j", null],
    ["c", "LVR-A", "ravi.s", null],
    ["d", "LVR-A", "kiran.j", "now"],
  ]) {
    db.prepare(
      "INSERT INTO msg_receipts(id,company_id,user_id,project_id,read_at,created_at,updated_at,created_by,updated_by) VALUES (?,'CLS',?,?,?,'now','now','test','test')",
    ).run(id, "CLS:" + user, project, read);
  }
  assert.equal((await k("bell")).unread, 1);
});
test("site engineer and accounts phone slots, favourites, device settings and access", async () => {
  const engineer = await login("kiran.j"),
    accounts = await login("naveen.k");
  for (const who of [engineer, accounts]) {
    const { bottomBar, compactBar } = await who("navigation"),
      // My work of the people of the site is their work desk (ERP-092).
      work = who === engineer ? "/site/desk" : "/work";
    assert.deepEqual(
      bottomBar.map((s) => s.path),
      ["/home", work, "/field/scan", "/collab/messages", "menu"],
    );
    assert.deepEqual(
      compactBar.map((s) => s.path),
      ["/home", work, "/collab/messages", "/my-day", "menu"],
    );
    assert.equal((await who("device-settings")).textSize, "normal");
  }
  const initial = await accounts("favourites");
  await engineer("favourites", 403, { path: "/admin/users" }, "POST");
  await engineer("favourites", 422, { paths: ["/work", "/work"] });
  await engineer("favourites", 200, { paths: ["/work"] });
  for (let i = 0; i < 2; i++)
    await engineer("favourites", 200, { path: "/home" }, "POST");
  assert.deepEqual((await engineer("favourites")).paths, ["/home", "/work"]);
  await engineer("favourites", 200, { path: "/work" }, "DELETE");
  assert.deepEqual((await engineer("favourites")).paths, ["/home"]);
  assert.deepEqual(await accounts("favourites"), initial);
  assert.equal(
    db
      .prepare("SELECT COUNT(*) n FROM core_audit WHERE entity='ui_favourites'")
      .get().n,
    3,
  );
  await engineer("preferences", 200, { textSize: "xl" }, "PATCH");
  assert.equal((await engineer("device-settings")).textSize, "xl");
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.core.files' AND company_id='CLS'",
  );
  assert.equal(
    (await engineer("navigation")).bottomBar[2].path,
    "/collab/messages",
  );
});
