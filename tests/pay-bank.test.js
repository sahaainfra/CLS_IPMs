import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { login, db, actor, startAt } from "./helpers/catchup.js";
import { withHr } from "../src/server/modules/hr/index.js";
import { files } from "../src/server/modules/core/files/service.js";
startAt("2027-01-02T06:00:00Z");
test("open lines, server warning groups, proof and independent verification update the same count", async (t) => {
  const pay = await login("swathi.g"),
    hr = await login("suresh.k"),
    denied = await login("kiran.j");
  const url = "pay/no-bank",
    warning = "pay/runs/DEMO-LVR-A-bank-E1002/warnings";
  for (const path of [url, warning]) await denied(path, "GET", undefined, 403);
  const list = await pay(url);
  assert.equal(list.total, 9);
  assert.deepEqual(list.byProject, { "LVR-A": 3, "NH44-B": 6 });
  const line = list.rows.find((x) => x.code === "E1002");
  assert.ok(line.canOpen && line.canPhoto && line.name && line.netPaise);
  const w = await pay(warning);
  assert.equal(w.total, 3);
  assert.equal(
    w.groups.reduce((n, g) => n + g.count, 0),
    w.total,
  );
  assert.equal((await pay(warning + "?group=NO_BANK")).rows.length, 1);
  await pay(warning + "?group=fake", "GET", undefined, 422);
  const dir = mkdtempDisposableSync(join(tmpdir(), "cls-bank-"));
  t.after(() => dir.remove());
  const service = files(
    withHr({ db, config: { mode: "test", demo: true, fileRoot: dir.path } }),
  );
  const maker = actor("swathi.g"),
    target = { entityType: "hr_employee", entityId: line.recordId };
  const bytes = await sharp({
    create: { width: 100, height: 80, channels: 3, background: "#8ab6ee" },
  })
    .png()
    .toBuffer();
  const file = await service.upload(
    maker,
    {
      projectId: line.project,
      purpose: "ID_PROOF",
      name: "sample.png",
      mime: "image/png",
      ...target,
    },
    bytes,
    crypto.randomUUID(),
  );
  const proof = {
    ...target,
    fileId: file.id,
    kind: "BANK_PROOF",
    bankLast4: "1234",
  };
  assert.throws(
    () =>
      service.attach(maker, { ...proof, kind: "Photo" }, crypto.randomUUID()),
    /denied/,
  );
  const link = service.attach(maker, proof, crypto.randomUUID());
  assert.equal(
    (await pay(url)).rows.find((x) => x.code === line.code).status,
    "Not verified",
  );
  const verify =
      "hr/employees/" + line.code + "/documents/" + link.id + "/verify",
    body = { state: "VERIFIED", projectId: line.project };
  await pay(verify, "POST", body, 403);
  await hr(verify, "POST", body);
  assert.equal((await pay(url)).total, 8);
  assert.equal(
    (await pay("pay/home")).tiles.find((x) => x.key === "missingAccounts")
      .value,
    8,
  );
  assert.equal((await pay(warning + "?group=NO_BANK")).rows.length, 0);
});

test("payment requests cannot switch methods, bypass holds or post unverified transfers", async () => {
  const pay = await login("swathi.g"),
    hr = await login("suresh.k"),
    director = await login("ravi.s");
  const approve = (who, task) =>
    who("workflow/tasks/" + task.taskId + "/act", "POST", {
      action: "approve",
    });
  for (const code of ["E1002", "E1007"]) {
    const run = "pay/pages/runs/DEMO-LVR-A-bank-" + code;
    const row = await pay(run);
    const sub = await pay(run + "/submit", "POST", { version: row.version });
    const final = await approve(hr, sub);
    assert.equal((await approve(director, final)).status, "APPROVED");
    const postings = "pay/pages/posting";
    assert.equal(
      (await pay(postings)).sources.some((x) => x.doc_no === row.doc_no),
      false,
    );
    for (const method of ["Bank transfer", "Cash against receipt"]) {
      await pay(
        postings,
        "POST",
        {
          title: "Payment",
          effectiveOn: "2026-12-31",
          projectId: "LVR-A",
          details: { source: row.doc_no, method, paymentReference: "demo" },
        },
        422,
      );
    }
  }
});
