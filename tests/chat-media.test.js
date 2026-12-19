import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { db, client, password, server } from "./helpers/auth.js";
import { identity } from "../src/server/platform/authz/index.js";
import { files } from "../src/server/modules/core/files/service.js";
import { mediaService } from "../src/server/modules/msg/media.js";
import { sitePhoto } from "../seeds/demo/site-photo.js";
test("project photos retry once and linked records are checked on every read", async (t) => {
  const temp = mkdtempDisposableSync(tmpdir() + "/cls-chat-");
  t.after(() => temp.remove());
  const deps = {
    db,
    config: { fileRoot: temp.path, mode: "test", demo: true },
  };
  const media = mediaService(deps),
    file = files(deps);
  const [a, b] = ["raju.k", "kiran.j"].map((login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    ),
  );
  const projectId = "LVR-A",
    facts = {
      projectId,
      taken_at: new Date().toISOString(),
      lat: 17430000,
      lng: 78390000,
    };
  const photo = await file.upload(
    a,
    {
      ...facts,
      purpose: "GRN",
      name: "chat.jpg",
      mime: "image/jpeg",
      stamped: 1,
    },
    await sitePhoto(),
    crypto.randomUUID(),
  );
  const key = crypto.randomUUID(),
    body = { fileId: photo.id };
  const send = () => media.send(a, projectId, body, key);
  assert.deepEqual(send().facts, facts);
  assert.equal(send().id, send().id);
  assert.throws(() => media.send(a, projectId, { code: "GRN-101" }, key), {
    status: 409,
  });
  assert.throws(() => media.send(b, projectId, body, key), { status: 403 });
  assert.throws(() => media.send(a, "NH44-B", body, crypto.randomUUID()), {
    status: 403,
  });
  const thread = () => media.list(b, projectId).messages;
  assert.equal(thread().length, 1);
  const preview = Object.fromEntries(
    new URL(thread()[0].photo, "https://cls.example").searchParams,
  );
  assert.ok(file.download(b, photo.id, preview).bytes);
  assert.throws(() => file.get(b, photo.id), { status: 403 });
  file.attach(
    a,
    {
      ...body,
      entityType: "inventory_grn",
      entityId: "GRN-101",
      purpose: "GRN",
      kind: "PROOF",
    },
    crypto.randomUUID(),
  );
  const record = {
    type: "inventory_grn",
    id: "GRN-101",
    name: "Cement delivery",
    path: "/inventory/grn?id=GRN-101&project=LVR-A",
  };
  assert.deepEqual(send().linkedRecord, record);
  assert.throws(() => file.download(b, photo.id, preview), { status: 403 });
  assert.deepEqual(
    media.send(a, projectId, { code: "GRN-101" }, crypto.randomUUID())
      .linkedRecord,
    record,
  );
  for (const item of thread())
    assert.deepEqual(item, { id: item.id, noAccess: true });
});
test("chat API enforces project, QR, validation and upload owner", async () => {
  for (const user of ["kiran.j", "raju.k"]) {
    const jar = new Map();
    await client(jar)("login", { user, password });
    const call = async (body, status, owner = "") => {
      const r = await fetch(
        "http://127.0.0.1:" +
          server.address().port +
          "/api/v1/msg/media?projectId=LVR-A",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
            "X-Upload-Owner": owner,
            cookie: [...jar.values()].join("; "),
          },
          body: JSON.stringify(body),
        },
      );
      assert.equal(r.status, status);
    };
    await call({}, 422);
    await call({ code: "GRN-101" }, 403, "other");
    await call({ code: "GRN-102" }, 403);
    await call({ code: "GRN-101" }, user === "kiran.j" ? 403 : 200);
  }
});
