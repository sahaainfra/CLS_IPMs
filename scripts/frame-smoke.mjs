import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { photoFacts } from "../seeds/demo/smoke.js";

// Exercise the public client URLs on the disposable seeded server only.
// Keep credentials, response bodies and signed links out of the report.
export async function frameSmoke(base, config, mailbox) {
  const results = new Map();
  for (const user of ["kiran.j", "ravi.s"]) {
    const director = user === "ravi.s",
      jar = new Map();
    async function call(
      path,
      body,
      method = body === undefined ? "GET" : "POST",
      expected = 200,
      label = path,
    ) {
      const headers = { cookie: [...jar.values()].join("; ") };
      if (method !== "GET") headers["Idempotency-Key"] = randomUUID();
      if (body instanceof Uint8Array)
        headers["Content-Type"] = "application/octet-stream";
      else if (body !== undefined && !(body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(body);
      }
      const r = await fetch(base + path, { headers, method, body });
      const key = method + " /" + label;
      if (!results.has(key)) results.set(key, []);
      results.get(key)[+director] = r.status;
      assert.equal(r.status, expected, user + " " + key + " HTTP " + r.status);
      for (const value of r.headers.getSetCookie()) {
        const pair = value.split(";")[0];
        jar.set(pair.split("=")[0], pair);
      }
      if (!r.headers.get("content-type")?.includes("json")) {
        assert.ok((await r.arrayBuffer()).byteLength);
        return;
      }
      return (await r.json()).data;
    }
    const get = (path, expected = 200, label = path) =>
      call(path, undefined, "GET", expected, label);
    const login = await call("auth/login", { user, password: config.password });
    if (director) {
      assert.equal(login.next, "otp");
      await call("auth/otp/verify", {
        challenge: login.challenge,
        code: mailbox.get(login.masked.slice(-4)),
      });
    }
    assert.equal((await get("auth/me")).user, user);
    const nav = await get("ui/navigation");
    assert.ok(nav.paths.includes("/home"));
    const needs = await get("ui/home/needs-you");
    assert.equal(needs.items.length, needs.totals.needsYou);
    assert.deepEqual(
      needs.projects.map((p) => p.code),
      director ? ["LVR-A", "NH44-B"] : ["LVR-A"],
    );
    console.log(
      user,
      "navigation",
      nav.groups.length,
      "groups, needs you",
      needs.items.length,
      "targets",
      nav.captureRecords.map((r) => r.entityId).join(","),
    );
    for (const path of [
      "ui/context-options",
      "ui/navigation/registry",
      "ui/home",
      "ui/launchpad",
      "ui/bell",
      "ui/preferences",
      "ui/device-settings",
      "ui/search?q=site",
      "ui/search/commands?q=home",
      "ui/favourites",
      "proj/projects",
      "core/photo-purposes",
      "core/photos?projectId=LVR-A",
      "core/files?projectId=LVR-A",
      "workflow/protocol/mine",
      "workflow/tasks",
    ])
      await get(path);
    await get("ui/home?projectId=NH44-B", director ? 200 : 403);
    await get("core/numbering/preview?series=item%3ACEM", 403);
    await call("ui/context", { projectId: "LVR-A" }, "PUT");
    await call("ui/preferences", { textSize: "xl" }, "PATCH");
    await call("ui/favourites", { paths: ["/proj/projects"] }, "PUT");
    for (const method of ["POST", "DELETE"])
      await call("ui/favourites", { path: "/proj/projects" }, method);
    const target = { entityType: "core_projects", entityId: "LVR-A" };
    const bytes = await sitePhoto(),
      facts = {
        ...photoFacts,
        purpose: "OTHER",
        taken_at: new Date().toISOString(),
        stamped: 1,
      };
    const session = await call("core/files/uploads", {
      ...facts,
      name: "site.jpg",
      mime: "image/jpeg",
      size: bytes.length,
    });
    const upload = "core/files/uploads/" + session.id;
    await call(
      upload + "?offset=0",
      bytes,
      "PUT",
      200,
      "core/files/uploads/:id",
    );
    const photo = await call(
      upload + "/complete",
      {},
      "POST",
      200,
      "core/files/uploads/:id/complete",
    );
    assert.equal(photo.meta.lat, facts.lat);
    await get("core/files/" + photo.id, 200, "core/files/:id");
    await get(
      photo.previewUrl.slice("/api/v1/".length),
      200,
      "core/files/:id/download",
    );
    const link = await call("core/record-files", {
      ...target,
      fileId: photo.id,
      kind: "PROOF",
    });
    const query = new URLSearchParams(target);
    assert.ok(
      (await get("core/record-files?" + query)).some(
        (f) => f.linkId === link.id,
      ),
    );
    await get("core/audit/record?" + query);
    const chat = "msg/media?projectId=LVR-A";
    await call(chat, { fileId: photo.id });
    const qr = await get("ui/qr/resolve?code=core_projects:LVR-A");
    await call(
      chat,
      { code: qr.entityType + ":" + qr.entityId },
      "POST",
      200,
      chat + " (scan)",
    );
    const thread = await get(chat);
    assert.ok(
      thread.messages.some(
        (m) => m.fileId === photo.id && m.linkedRecord.id === "LVR-A",
      ),
    );
    await call(
      "core/record-files/" + link.id,
      { reason: "Smoke cleanup" },
      "DELETE",
      200,
      "core/record-files/:linkId",
    );
    await get("ui/qr/resolve?code=PROGRESS-101", director ? 403 : 200);
    if (!director) {
      const progress = {
        entityType: "site_progress",
        entityId: "PROGRESS-101",
      };
      const form = new FormData();
      form.append("facts", JSON.stringify({ ...facts, purpose: "PROGRESS" }));
      form.append(
        "file",
        new Blob([bytes], { type: "image/jpeg" }),
        "progress.jpg",
      );
      const own = await call("core/files", form);
      await call("core/record-files", {
        ...progress,
        fileId: own.id,
        kind: "PROOF",
        purpose: "PROGRESS",
      });
      assert.ok(
        (await get("core/record-files?" + new URLSearchParams(progress))).some(
          (f) => f.id === own.id,
        ),
      );
    } else {
      const form = new FormData();
      form.append("facts", JSON.stringify(facts));
      form.append(
        "file",
        new Blob([bytes], { type: "image/jpeg" }),
        "site.jpg",
      );
      await call("core/files", form);
      await get(
        "core/record-files?entityType=site_progress&entityId=PROGRESS-101",
        403,
      );
    }
    const revisions = await get(
      "core/revisions?entityType=TEST_REVISION&entityKey=LVR-A",
    );
    await get("core/revision-reasons?entityType=TEST_REVISION");
    await get("core/revisions/" + revisions[0].id, 200, "core/revisions/:id");
    await get(
      "core/revisions/compare?a=" + revisions[1].id + "&b=" + revisions[0].id,
      200,
      "core/revisions/compare",
    );
    await call(
      "core/demo-revisions/LVR-A",
      { reason: "Review", reasonType: "RATE_CHANGE" },
      "POST",
      403,
    );
    const protocol = await get(
      "workflow/protocol?docType=TEST_DOC&docId=LVR-A-001",
    );
    await get(
      "workflow/instances/" + protocol.instanceId,
      200,
      "workflow/instances/:id",
    );
    await get("workflow/protocol/signoff?docType=TEST_DOC&docId=LVR-A-001");
    for (const action of ["resubmit", "withdraw"])
      await call(
        "workflow/instances/" + protocol.instanceId + "/" + action,
        {},
        "POST",
        403,
        "workflow/instances/:id/" + action,
      );
    await call(
      "workflow/tasks/" + protocol.taskId + "/act",
      { action: "approve" },
      "POST",
      403,
      "workflow/tasks/:id/act",
    );
    for (const action of ["submit", "cancel"])
      await call(
        "core/demo-revisions/LVR-A/" + revisions[0].id + "/" + action,
        {},
        "POST",
        403,
        "core/demo-revisions/:projectId/:id/" + action,
      );
    if (director) {
      await call("auth/otp/send", { user, channel: "sms" }, "POST", 429);
    } else {
      const grant = await call("auth/otp/send", { user, channel: "sms" });
      await call("auth/otp/verify", {
        challenge: grant.challenge,
        code: mailbox.get("latest"),
      });
    }
    const { secret } = await call("auth/totp/setup", {});
    await call("auth/totp/confirm", {
      code: new TOTP({ secret: Secret.fromBase32(secret) }).generate(),
    });
    const { codes } = await call("auth/backup-codes", {});
    await call("auth/pin/set", { pin: "7613" });
    await call("auth/logout", {});
    await get("ui/navigation", 401, "ui/navigation (after logout)");
    const pin = await call("auth/pin/verify", { pin: "7613" });
    const verified = await call("auth/otp/verify", {
      challenge: pin.challenge,
      code: codes[0],
    });
    assert.equal(verified.user, user);
    await call("auth/password", {
      current: config.password,
      password: "Test1" + randomUUID(),
    });
    await call("auth/forgot", { user });
    await call("auth/reset", {
      code: mailbox.get("latest"),
      password: "NewPass1" + randomUUID(),
    });
    console.log(user, "photo linked, signed out and denied after logout");
  }
  for (const [path, status] of results)
    console.log("HTTP", path, "|", status[0] ?? "—", "|", status[1] ?? "—");
}
