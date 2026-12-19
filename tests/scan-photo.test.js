import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import sharp from "sharp";
import { db, client, password, server } from "./helpers/auth.js";
import { identity } from "../src/server/platform/authz/index.js";
import { files } from "../src/server/modules/core/files/service.js";
import { captures } from "../src/shared/captures.js";

test("camera records require the correct destination, purpose and project", async (t) => {
  const temp = mkdtempDisposableSync(tmpdir() + "/cls-camera-");
  t.after(() => temp.remove());
  const api = files({
    db,
    config: { fileRoot: temp.path, mode: "test", demo: true },
  });
  const image = await sharp({
    create: { width: 16, height: 16, channels: 3, background: "white" },
  })
    .jpeg()
    .toBuffer();
  const users = [
    "raju.k",
    "meena.v",
    "suresh.k",
    "kiran.j",
    "kiran.j",
    "kiran.j",
    "kiran.j",
  ];
  for (const [i, { entityType, purpose }] of captures.entries()) {
    const actor = identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(users[i]),
    );
    const base = {
      projectId: "LVR-A",
      purpose,
      name: "capture.jpg",
      mime: "image/jpeg",
      taken_at: new Date().toISOString(),
      lat: 17430000,
      lng: 78390000,
      stamped: 1,
    };
    const target = { entityType, entityId: purpose + "-101" };
    const file = await api.upload(actor, base, image, crypto.randomUUID());
    const query = { projectId: "LVR-A", linked: "false" };
    assert.ok(api.list(actor, query, true).data.some((f) => f.id === file.id));
    const link = { ...target, fileId: file.id, kind: "PROOF", purpose };
    assert.throws(
      () =>
        api.attach(actor, { ...link, purpose: "OTHER" }, crypto.randomUUID()),
      { status: 422 },
    );
    assert.throws(
      () =>
        api.attach(
          actor,
          { ...link, entityId: purpose + "-102" },
          crypto.randomUUID(),
        ),
      { status: 403 },
    );
    api.attach(actor, link, crypto.randomUUID());
    assert.equal(api.list(actor, query, true).page.total, 0);
    const meta = api.listFiles(actor, entityType, target.entityId)[0].meta;
    assert.equal(meta.purpose, purpose);
    assert.equal(meta.lat, base.lat);
    assert.equal(meta.taken_at, base.taken_at);
  }
});
test("QR lookup resolves the record for stores and denies an engineer", async () => {
  for (const [user, status] of [
    ["raju.k", 200],
    ["kiran.j", 403],
  ]) {
    const jar = new Map();
    await client(jar)("login", { user, password });
    const r = await fetch(
      "http://127.0.0.1:" +
        server.address().port +
        "/api/v1/ui/qr/resolve?code=GRN-101",
      { headers: { cookie: [...jar.values()].join("; ") } },
    );
    assert.equal(r.status, status);
    if (status === 200)
      assert.deepEqual((await r.json()).data, {
        entityId: "GRN-101",
        entityType: "inventory_grn",
        name: "Cement delivery",
        link: "/inventory/grn?id=GRN-101&project=LVR-A",
      });
  }
});
