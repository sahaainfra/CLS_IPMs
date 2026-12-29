import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtempDisposableSync, mkdirSync } from "node:fs";
import sharp from "sharp";
import { createApp } from "../src/server/app.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { audit, verifyAudit } from "../src/server/platform/audit/index.js";
import { files } from "../src/server/modules/core/files/service.js";
import { identity } from "../src/server/platform/authz/index.js";
import { seedDemo } from "../seeds/demo/index.js";
const db = openDatabase(":memory:");
mkdirSync("data", { recursive: true });
const temp = mkdtempDisposableSync("data/test-files-");
const config = {
  mode: "test",
  demo: true,
  password: randomUUID(),
  fileRoot: temp.path,
};
let server,
  base,
  photo,
  actor,
  now = Date.now();
const target = { entityType: "TEST_RECEIPT", entityId: "7" },
  projectId = "LVR-A";
const deps = {
  db,
  config,
  clock: () => now,
  fileResolvers: {
    TEST_RECEIPT: (actor, id) => ({
      canView: ["7", "8", "9"].includes(id),
      canAttach: actor.user === "ramesh.p",
      approved: id === "8",
      approvedKinds: ["AFTER"],
      projectId,
    }),
  },
};
const service = files(deps);
const input = {
  ...target,
  projectId,
  name: "proof.jpg",
  mime: "image/jpeg",
  lat: 18000000,
  lng: 79000000,
  accuracy_m: 12,
  purpose: "GRN",
  taken_at: "2025-04-14T10:00:00.000Z",
  device_id: "test",
  site_id: "east",
  activity_code: "A1",
  stamped: 1,
};
let manager, other;
async function client(user) {
  const login = await fetch(base + "/api/v1/iam/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID(),
    },
    body: JSON.stringify({ user, password: config.password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return async (
    path,
    status = 200,
    method = "GET",
    body,
    key = randomUUID(),
  ) => {
    const headers = { cookie, "Idempotency-Key": key };
    if (body !== undefined && !(body instanceof FormData)) {
      if (Buffer.isBuffer(body))
        headers["Content-Type"] = "application/octet-stream";
      else {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(body);
      }
    }
    const r = await fetch(
      base + (path.startsWith("/") ? path : "/api/v1/" + path),
      { method, headers, body },
    );
    if (r.status !== status)
      assert.fail(path + " " + r.status + " " + (await r.text()).slice(0, 300));
    return r.headers.get("content-type")?.includes("application/json")
      ? (await r.json()).data
      : Buffer.from(await r.arrayBuffer());
  };
}
function multipart(data = input) {
  const form = new FormData();
  form.append("facts", JSON.stringify(data));
  form.append("file", new Blob([photo], { type: "image/jpeg" }), "proof.jpg");
  return form;
}
before(async () => {
  migrateUp(db);
  seedDemo(db, config);
  actor = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='ramesh.p'").get(),
  );
  server = createApp(deps).listen(0, "127.0.0.1");
  // Synchronous audit verification can outlast Node's five-second idle timeout.
  // Keep the fixture socket open through that work before the next upload.
  server.keepAliveTimeout = 60000;
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  manager = await client("ramesh.p");
  other = await client("venkat.s");
  photo = await sharp({
    create: { width: 2300, height: 1150, channels: 3, background: "#729bba" },
  })
    .withExif({
      IFD2: {
        DateTimeOriginal: "2025:04:14 05:40:00",
        OffsetTimeOriginal: "+05:30",
      },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "17/1 30/1 0/1",
        GPSLongitudeRef: "E",
        GPSLongitude: "78/1 0/1 0/1",
      },
    })
    .jpeg()
    .toBuffer();
});
after(() => {
  server?.close();
  db.close();
  temp.remove();
});
test("EXIF discrepancies, original, stamped preview, duplicate retry, signed gallery and removal", async () => {
  const row = await manager("core/files", 200, "POST", multipart(), "same");
  const retry = await manager("core/files", 200, "POST", multipart(), "same");
  assert.equal(row.id, retry.id);
  assert.equal(db.prepare("SELECT count(*) n FROM core_files WHERE request_key='same'").get().n, 1);
  assert.equal(row.meta.purpose, "GRN");
  assert.equal(row.meta.lat, 18000000);
  assert.equal(row.meta.lng, 79000000);
  assert.equal(row.meta.exif_lat, 17500000);
  assert.equal(row.meta.exif_lng, 78000000);
  assert.equal(row.meta.exif_taken_at, "2025-04-14T00:10:00.000Z");
  assert.equal(row.meta.taken_at, input.taken_at);
  assert.notEqual(row.received_at, input.taken_at);
  assert.equal(row.meta.time_mismatch, 1);
  assert.equal(row.meta.gps_mismatch, 1);
  assert.deepEqual(await manager(row.downloadUrl), photo);
  assert.equal(
    (await sharp(await manager(row.previewUrl)).metadata()).width,
    1600,
  );
  const body = { fileId: row.id, kind: "RECEIPT", caption: "Gate 2" };
  const path = "ui/objects/TEST_RECEIPT/7/documents";
  const link = await manager(path, 200, "POST", body, "link");
  assert.equal(
    (
      await manager(
        "core/record-files",
        200,
        "POST",
        { ...target, ...body },
        "link",
      )
    ).id,
    link.id,
  );
  assert.equal(
    (await manager("core/record-files?entityType=TEST_RECEIPT&entityId=7"))[0]
      .caption,
    "Gate 2",
  );
  const gallery = await manager(
    "core/photos?projectId=LVR-A&purpose=GRN&entityType=TEST_RECEIPT&from=2025-04-14&to=2025-04-14",
  );
  assert.equal(gallery.length, 1);
  assert.equal(
    (await sharp(await manager(gallery[0].thumbnailUrl)).metadata()).width,
    400,
  );
  assert.equal((await manager("core/photos?purpose=INVOICE")).length, 0);
  await other("core/files/" + row.id, 403);
  await other("core/photos?projectId=LVR-A", 403);
  await other(path, 403);
  await other(row.downloadUrl, 403);
  await manager(
    row.downloadUrl.replace("variant=original", "variant=preview"),
    403,
  );
  const history = await manager(
    "core/audit/record?entityType=TEST_RECEIPT&entityId=7",
  );
  assert.equal(history[0].action, "attach");
  assert.equal(history[0].by, "Ramesh P");
  await manager(path + "/" + link.id, 422, "DELETE", { reason: "  " });
  await manager("core/record-files/" + link.id, 200, "DELETE", {
    reason: "Wrong ticket",
  });
  assert.deepEqual(await manager(path), []);
  assert.equal(
    (await manager("ui/objects/TEST_RECEIPT/7/timeline"))[0].after.reason,
    "Wrong ticket",
  );
  await manager(row.downloadUrl, 403);
});
test("EXIF fills absent facts, approved kinds are explicit and locked on removal", async () => {
  const data = {
    ...input,
    entityId: "8",
    lat: null,
    lng: null,
    taken_at: null,
  };
  const row = await manager("core/files", 200, "POST", multipart(data));
  assert.equal(row.meta.lat, 17500000);
  assert.equal(row.meta.taken_at, row.meta.exif_taken_at);
  assert.equal(row.meta.time_mismatch, 0);
  assert.equal(row.meta.gps_mismatch, 0);
  const link = { ...target, entityId: "8", fileId: row.id };
  await manager("core/record-files", 403, "POST", link);
  const result = await manager("core/record-files", 200, "POST", {
    ...link,
    kind: "AFTER",
  });
  await manager(
    "ui/objects/TEST_RECEIPT/8/documents/" + result.id,
    403,
    "DELETE",
    { reason: "Not needed" },
  );
  await manager("core/record-files/" + result.id, 403, "DELETE", {
    reason: "Not needed",
  });
  const visible=await other("core/photos?purpose=METER")
  const planning = await other("core/photos?purpose=PROGRESS");
  assert.ok(planning.length > 0 && planning.every(p => p.meta.project_id === "NH44-B" && p.meta.purpose === "PROGRESS"));
  assert.equal(visible.length,10)
  assert.ok(visible.every(p=>p.meta.project_id==="NH44-B"&&p.meta.purpose==="METER"))
});
test("chunk resume and replay preserve bytes, completion and identity", async () => {
  const body = { ...input, size: photo.length, entityId: "9" };
  const row = await manager("core/files/uploads", 200, "POST", body, "chunk");
  const path = "core/files/uploads/" + row.id;
  await manager(path + "/complete", 409, "POST", {});
  await other(path + "?offset=0", 404, "PUT", photo);
  await manager(path + "?offset=1", 409, "PUT", photo.subarray(0, 200));
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await manager(path + "?offset=0", 200, "PUT", photo.subarray(0, 200)))
        .offset,
      200,
    );
  await manager(path + "?offset=0", 409, "PUT", Buffer.alloc(200));
  assert.equal(
    (await manager("core/files/uploads", 200, "POST", body, "chunk")).offset,
    200,
  );
  await manager(path + "?offset=200", 200, "PUT", photo.subarray(200));
  const complete = await manager(path + "/complete", 200, "POST", {});
  assert.equal(
    (await manager(path + "/complete", 200, "POST", {})).id,
    complete.id,
  );
  assert.deepEqual(await manager(complete.downloadUrl), photo);
  now += 16 * 60000;
  await manager(complete.downloadUrl, 403);
  assert.equal((await manager("core/files/" + complete.id)).id, complete.id);
});
test("content, purpose, GPS, scan hook, file type and byte limits", async () => {
  for (const bad of [
    { purpose: "BAD" },
    { lat: 91e6 },
    { lng: 1.5 },
    { taken_at: "today" },
    { mime: "text/plain" },
    { name: "../photo.jpg" },
  ])
    await assert.rejects(
      service.upload(actor, { ...input, ...bad }, photo, randomUUID()),
      { status: 422 },
    );
  await assert.rejects(
    service.upload(actor, input, Buffer.from("malformed"), randomUUID()),
    { status: 422 },
  );
  await assert.rejects(
    files({ ...deps, scanFile: () => false }).upload(
      actor,
      input,
      photo,
      randomUUID(),
    ),
    { status: 422 },
  );
  for (const [mime, mb] of [
    ["application/pdf", 25],
    ["image/jpeg", 15],
  ])
    assert.throws(
      () =>
        service.begin(
          actor,
          { ...input, mime, size: mb * 1024 * 1024 + 1 },
          randomUUID(),
        ),
      { status: 413 },
    );
  const pdf = await service.upload(
    actor,
    { projectId, name: "ticket.pdf", mime: "application/pdf" },
    Buffer.from("%PDF-1.4\n%%EOF"),
    randomUUID(),
  );
  assert.equal(pdf.thumbnailUrl, null);
  assert.equal((await manager("core/photo-purposes")).length, 28);
  await manager("core/photos?from=2026-02-30", 422);
  await manager("core/files", 422, "POST", multipart(), "");
  await manager(
    "core/files",
    409,
    "POST",
    multipart({ ...input, purpose: "GATE" }),
    "same",
  );
});
test("revision owner can add a draft attachment and only approved kinds in force", async () => {
  const owner = await client("kavitha.n");
  const rows = await owner(
    "core/revisions?entityType=TEST_REVISION&entityKey=LVR-A",
  );
  const draft = await owner("core/demo-revisions/LVR-A", 200, "POST", {
    reasonType: "RATE_CHANGE",
    reason: "Reprice earthwork after survey",
  });
  for (const revision of [draft, rows.find((r) => r.inForce)]) {
    const record = { entityType: "core_revisions", entityId: revision.id };
    const file = await owner(
      "core/files",
      200,
      "POST",
      multipart({ ...input, ...record }),
    );
    const body = { ...record, fileId: file.id, kind: "REVISION" };
    if (revision.inForce) {
      await owner("core/record-files", 403, "POST", body);
      body.kind = "PROOF_AFTER_APPROVAL";
    }
    const { id } = await owner("core/record-files", 200, "POST", body);
    const list = await owner(
      "core/record-files?" + new URLSearchParams(record),
    );
    assert.equal(list[0].linkId, id);
    assert.equal(list[0].canRemove, !revision.inForce);
  }
});
test("record timeline masks private fields, enforces scope and detects tampering", async () => {
  const path = "core/audit/record?entityType=TEST_RECEIPT&entityId=9";
  audit(db)(actor, {
    entity: "TEST_RECEIPT",
    entityId: "9",
    action: "change",
    before: { aadhaar: "123456789012" },
    after: {
      supplier: [{ bank_account: "1234567890" }],
      summary_json: '{"accountNumber":"1234567890"}',
    },
  });
  const history = await manager(path);
  assert.ok(!JSON.stringify(history).includes("1234567890"));
  await other(path, 403);
  assert.deepEqual(await manager("ui/qr/resolve?code=TEST_RECEIPT:9"), {
    entityType: "TEST_RECEIPT",
    entityId: "9",
    name: "9",
    link: "/work/files?project=LVR-A",
  });
  await other("ui/qr/resolve?code=TEST_RECEIPT:9", 403);
  assert.equal(verifyAudit(db, "CLS"), true);
  db.exec("SAVEPOINT changed");
  // The database refuses it. Someone who takes the lock away is still found.
  assert.throws(
    () => db.exec("UPDATE core_audit SET after_json='{}'"),
    /never changed/,
  );
  db.exec("DROP TRIGGER core_audit_no_update");
  db.prepare("UPDATE core_audit SET after_json='{}' WHERE id=?").run(
    history[0].id,
  );
  assert.equal(verifyAudit(db, "CLS"), false);
  db.exec("ROLLBACK TO changed; RELEASE changed");
});
test("Project agreements use OTHER capture, scoped listing and immutable approved links",async()=>{
 const controls=await client("sravani.t");
 const record={entityType:"proj_projects",entityId:projectId};
 const result=await controls("core/files",200,"POST",multipart({...input,...record,purpose:"OTHER"}),"agreement");
 const body={...record,fileId:result.id,kind:"AGREEMENT",caption:"Signed agreement"};
 await controls("core/record-files",403,"POST",{...body,kind:"PROOF"});
 const link=await controls("core/record-files",200,"POST",body);
 const path="core/record-files?"+new URLSearchParams(record);
 assert.ok((await manager(path)).some(r=>r.kind==="AGREEMENT"));
 await other(path,403);
 await controls("core/record-files/"+link.id,403,"DELETE",{reason:"Remove attachment"});
});
test("Milestone proof can be added after achievement with scoped MILESTONE capture",async()=>{
 const controls=await client("sravani.t");
 const m=(await controls("proj/projects/LVR-A/milestones")).rows.find(r=>r.code==="M-14");
 const record={entityType:"proj_milestones",entityId:m.id};
 await controls("proj/milestones/"+m.id,200,"PATCH",{status:"ACHIEVED",actual:"2026-12-18",version:m.version,note:"Checked on site"});
 await controls("core/files",422,"POST",multipart({...input,...record,purpose:"OTHER"}));
 const result=await controls("core/files",200,"POST",multipart({...input,...record,purpose:"MILESTONE"}),"milestone");
 const link=await controls("core/record-files",200,"POST",{...record,fileId:result.id,kind:"MILESTONE"});
 const path="core/record-files?"+new URLSearchParams(record);
 assert.ok((await manager(path)).some(r=>r.kind==="MILESTONE"));
 await other(path,403);
 await controls("core/record-files/"+link.id,403,"DELETE",{reason:"Remove attachment"});
});
test("Approved budget proof is scoped and cannot be removed",async()=>{
 const controls=await client("sravani.t")
 const d=await controls("bud/budgets/BUD-0007")
 const record={entityType:"bud_documents",entityId:d.id}
 const file=await controls("core/files",200,"POST",multipart({...input,...record,purpose:"OTHER"}),"budget-proof")
 const body={...record,fileId:file.id,kind:"PROOF",caption:"Signed budget evidence"}
 await controls("core/record-files",403,"POST",{...body,kind:"RECEIPT"})
 const link=await controls("core/record-files",200,"POST",body)
 const path="core/record-files?"+new URLSearchParams(record)
 assert.ok((await manager(path)).some(r=>r.kind==="PROOF"))
 await other(path,403)
 await controls("core/record-files/"+link.id,403,"DELETE",{reason:"Keep evidence"})
})
test("Approved baseline proof is scoped and cannot be removed",async()=>{
 const controls=await client("sravani.t")
 const d=(await controls("plan/baselines?projectId=LVR-A")).rows.find(r=>r.is_current)
 const record={entityType:"plan_documents",entityId:d.id,activity_code:"LVR-A.03.004-TB-S11"}
 const file=await controls("core/files",200,"POST",multipart({...input,...record,purpose:"OTHER"}),"baseline-proof")
 const body={...record,fileId:file.id,kind:"PROOF",caption:"Signed baseline evidence"}
 await controls("core/record-files",403,"POST",{...body,kind:"RECEIPT"})
 const link=await controls("core/record-files",200,"POST",body)
 const path="core/record-files?"+new URLSearchParams(record)
 assert.ok((await manager(path)).some(r=>r.kind==="PROOF"))
 await other(path,403)
 await controls("core/record-files/"+link.id,403,"DELETE",{reason:"Keep evidence"})
})
test("Weekly task evidence accepts only PROGRESS for an approved open week",async()=>{
 const planner=await client("sravani.t")
 const plan=(await planner("plan/weekly?projectId=LVR-A")).rows[0]
 const record={entityType:"plan_commitments",entityId:plan.lines[0].id,activity_code:plan.lines[0].code}
 await planner("core/files",422,"POST",multipart({...input,...record,purpose:"OTHER"}))
 const file=await planner("core/files",200,"POST",multipart({...input,...record,purpose:"PROGRESS"}),"task-photo")
 await planner("core/record-files",200,"POST",{...record,fileId:file.id,kind:"PROGRESS"})
 const path="core/record-files?"+new URLSearchParams(record)
 assert.ok((await manager(path)).some(r=>r.kind==="PROGRESS"))
 await other(path,403)
})
test("Planning activities and constraints keep scoped photo evidence",async()=>{
  const planner=await client("sravani.t")
  for(const [entityType,route,purpose] of [["plan_activities","activities","PROGRESS"],["plan_constraints","constraints","QUALITY"]]){
    const row=(await planner("plan/"+route+"?projectId=LVR-A")).rows.find(r=>r.code&&!r.milestone)
    const record={entityType,entityId:row.id}
    const upload=await planner("core/files",200,"POST",multipart({...input,...record,activity_code:row.code,purpose}),entityType+"-proof")
    await planner("core/record-files",200,"POST",{...record,fileId:upload.id,kind:"PROOF",caption:row.code+" work evidence"})
    const path="core/record-files?"+new URLSearchParams(record)
    const file=(await planner(path)).find(f=>f.id===upload.id)
    assert.equal(file.meta.activity_code,row.code)
    assert.equal(file.meta.lat,18000000)
    await other(path,403)
  }
})

test("gallery date filters include exactly the India calendar day", async (t) => {
  const ids = [];
  for (const taken_at of [
    "2025-04-13T18:29:59.999Z",
    "2025-04-13T18:30:00.000Z",
    "2025-04-14T18:29:59.999Z",
    "2025-04-14T18:30:00.000Z",
  ]) {
    const row = await manager("core/files", 200, "POST", multipart({ ...input, taken_at }));
    await manager("core/record-files", 200, "POST", { ...target, fileId: row.id, kind: "BEFORE" });
    ids.push(row.id);
  }
  const gallery = await manager(
    "core/photos?projectId=LVR-A&purpose=GRN&from=2025-04-14&to=2025-04-14",
  );
  const selected = gallery.map((row) => row.id).filter((id) => ids.includes(id));
  assert.deepEqual(selected, [ids[2], ids[1]]);
  const prepare = t.mock.method(db, "prepare");
  const second = await manager(
    "core/photos?projectId=LVR-A&purpose=GRN&from=2025-04-14&to=2025-04-14&page=2&size=1",
  );
  assert.deepEqual(second.map(f => f.id), [gallery[1].id]);
  const queries = prepare.mock.calls.map(({ arguments: [sql] }) => sql);
  const galleryQuery = queries.find(sql => sql.includes("FROM core_files f JOIN core_file_meta"));
  assert.match(galleryQuery, /LIMIT /i);
  assert.ok(!queries.some(sql => /FROM core_file_meta WHERE file_id=\?/.test(sql)));
});
