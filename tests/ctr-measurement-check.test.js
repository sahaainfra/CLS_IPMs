import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { db, login, actor, deps } from "./helpers/catchup.js";
import { messages } from "./helpers/auth.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { sample } from "../src/server/modules/ctr/jmsReview.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
const url = "ctr/measurements/JMS-0003",
  id = "NH44-B",
  order = "?workOrderId=WOP-0002",
  ready = "ctr/ready-to-bill" + order,
  abs = "ctr/measurement-abstract" + order + "&upTo=2026-12-18";
test("random sample, minimum and mandatory high value", () => {
  const rows = Array.from({ length: 20 }, (_, id) => ({ id, amount_paise: 0 }));
  assert.equal(sample(rows, 1000, 20000000).length, 2);
  assert.equal(sample(rows, 0, 20000000).length, 1);
  rows[0].amount_paise = 20000000;
  assert.ok(sample(rows, 1000, 20000000).includes(0));
});
const photo = (n) =>
  files(withCtr(deps)).generatedSitePhoto(
    actor("venkat.s"),
    {
      projectId: id,
      name: "check-" + n + ".png",
      takenAt: new Date(Date.now() - 60000).toISOString(),
      lat: 15830000,
      lng: 78050000,
    },
    readFileSync("seeds/demo/service-after.png"),
    randomUUID(),
  ).id;
test("QS and blind PM, return, approval, abstract, daily differences and NCR gates", async () => {
  seedDashboard(deps);
  assert.equal(seedDashboard(deps), 0);
  const qs = await login("mounika.s"),
    pm = await login("venkat.s"),
    se = await login("gopal.k"),
    qc = await login("deepa.s");
  const data = await qs(abs);
  assert.deepEqual(
    data.rows.map((x) => [x.measured, x.billed, x.balance, x.done]),
    [
      [2002000, 2002000, 378000, 84.12],
      [118000, 118000, 42000, 73.75],
      [2404000, 2404000, 456000, 84.06],
    ],
  );
  assert.equal(data.rows[0].word, "Close to budget");
  assert.equal(data.rows[0].usage, 9517);
  assert.equal((await qs(ready)).rows.length, 0);
  await qs("ctr/budget-comparison?projectId=NH44-B");
  const pages = await qs(abs + "&format=pdf&view=pages");
  assert.equal(pages.faults, 0);
  await se(url + "/send-for-signature", "POST", {});
  const m = await se(url + "/sign", "POST", {
    code: messages.at(-1).code,
    lat: 15.83,
    lng: 78.05,
  });
  const protocol = "workflow/protocol?docType=CTR_JMS&docId=" + m.id;
  const before = m.lines.map((l) => ({
    id: l.id,
    quantityMilli: l.quantity_milli,
  }));
  before[0].returned = true;
  before[0].reason = "Repeat this pile";
  const returned = await qs(url + "/check", "POST", {
    action: "return",
    lines: before,
  });
  assert.equal(returned.state, "NOT_AGREED");
  const fixed = await se(url, "PATCH", {
    version: returned.version,
    revision: m.order_revision,
    book: m.book_no,
    from: m.measured_from,
    to: m.measured_to,
    location: m.location,
    drawing: m.drawing,
    drawingRevision: m.drawing_revision,
    lines: m.lines.map((l) => ({
      itemId: l.work_order_item_id,
      activityId: l.activity_id,
      rows: l.working.rows,
    })),
  });
  await se(url + "/send-for-signature", "POST", {});
  await se(url + "/sign", "POST", {
    code: messages.at(-1).code,
    lat: 15.83,
    lng: 78.05,
  });
  const lines = fixed.lines.map((l) => ({
    id: l.id,
    quantityMilli: l.quantity_milli,
  }));
  await se(url + "/check", "POST", { lines }, 403);
  lines[0].quantityMilli = 95000;
  await qs(url + "/check", "POST", { lines }, 422);
  lines[0].reason = "Exclude 1 m overlap";
  const checked = await qs(url + "/check", "POST", { lines });
  assert.equal(checked.state, "CHECKED");
  assert.equal(messages.at(-1).lines[0].diff, -1000);
  const blind = await pm(url);
  assert.equal(blind.blind, true);
  assert.equal(blind.lines.length, 2);
  assert.equal(blind.lines[0].quantity_milli, undefined);
  const act = async (status) =>
    pm(
      "workflow/tasks/" + (await pm(protocol)).taskId + "/act",
      "POST",
      { action: "approve", comment: "Site verified" },
      status,
    );
  await act(422);
  const run = async (qty) =>
    pm(url + "/test-check", "POST", {
      lines: lines.map((l, n) => ({
        ...l,
        quantityMilli: n ? 31000 : qty,
        fileId: photo(n),
      })),
    });
  assert.equal((await run(98000)).state, "TO_CHECK");
  assert.equal((await qs(protocol)).waitingWith.role, "QS");
  await qs(url + "/check", "POST", { lines });
  await run(95000);
  await act(200);
  assert.equal((await qs(url)).state, "APPROVED");
  await se(url, "PATCH", {}, 409);
  assert.equal((await qs(ready)).rows.length, 2);
  const items = (await se("qa/ncrs?projectId=" + id)).items;
  const item = items.find((x) => x.id === m.lines[0].work_order_item_id);
  const issue = {
    reference: "NCR-068",
    projectId: id,
    itemId: item.id,
    location: m.location,
    severity: "Major",
    defect: "Inspection failed",
  };
  const raise = async (b) => se("qa/ncrs", "POST", b, 201);
  const change = (n, status, extra = {}, expect = 200) =>
    qc(
      "qa/ncrs/" + n.id,
      "POST",
      { projectId: id, status, reason: "Checked evidence", ...extra },
      expect,
    );
  const n = await raise(issue);
  assert.equal((await qs(ready)).rows.length, 1);
  assert.throws(
    () =>
      db
        .prepare(
          "UPDATE ctr_bill_lines SET measurement_id=?,quantity_milli=10 WHERE work_order_item_id=?",
        )
        .run(m.id, item.id),
    /not ready to bill/,
  );
  assert.equal(
    (await qs("ctr/ncr-holds" + order)).rows[0].holds[0].severity,
    "Major",
  );
  await change(n, "RECTIFIED");
  assert.equal((await qs(ready)).rows.length, 1);
  await change(n, "CLOSED", {}, 422);
  await change(n, "CLOSED", { reinspectionPassed: true });
  assert.equal((await qs(ready)).rows.length, 2);
  const n2 = await raise({
    ...issue,
    itemId: null,
    activityId: m.lines[0].activity_id,
    partnerId: item.partner_id,
    reference: "NCR-069",
  });
  await change(n2, "CONCESSION_REVIEW");
  assert.ok((await qs(ready)).rows.length < 2);
  await change(n2, "CONCESSION_APPROVED", { ratePaise: 100 });
  assert.equal((await qs(ready)).rows[0].rate, 100);
});
