import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { messages, advance } from "./helpers/auth.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
test("historical totals, representative code, refusal, expiry and signing", async () => {
  const g = { db, config: { mode: "test", demo: true } };
  seedDashboard(g);
  assert.equal(seedDashboard(g), 0);
  const api = await login("gopal.k"),
    lake = await login("kiran.j"),
    root = "ctr/measurements/JMS-000",
    url = root + "3";
  const m = await api(url);
  const slab = await lake(root + "1");
  assert.equal(slab.amount_paise, 32485000);
  assert.equal(slab.source, "PLAN");
  assert.equal(slab.lines[0].progress, "Differs");
  db.prepare(
    `INSERT INTO ctr_options(id,company_id,project_id,created_at,created_by,updated_at,updated_by,key,value,reason)
 SELECT 'source',company_id,project_id,created_at,created_by,updated_at,updated_by,'ctr.jms.progress_source','"JMS"','Check source' FROM ctr_measurements WHERE id=?`,
  ).run(slab.id);
  const manual = await lake(root + "1");
  assert.equal(manual.source, "JMS");
  assert.equal(manual.lines[0].progress, null);
  assert.equal(manual.amount_paise, slab.amount_paise);
  assert.equal((await api(root + "2")).amount_paise, 118020000);
  assert.equal(m.amount_paise, 68880000);
  assert.equal(m.lines[1].warning, 93.13);
  assert.equal(m.files.filter((f) => f.photo).length, 4);
  assert.equal(
    m.files.some((f) => f.away),
    false,
  );
  const photo = m.files[0];
  const move = db.prepare("UPDATE core_file_meta SET lat=? WHERE file_id=?");
  move.run(1000000, photo.id);
  assert.ok((await api(url)).files.find((f) => f.id === photo.id).away);
  move.run(photo.lat, photo.id);
  await lake(url, "GET", undefined, 403);
  const send = () => api(url + "/send-for-signature", "POST", {});
  const pages = await api(url + "/print?view=pages");
  assert.equal(pages.faults, 0);
  assert.ok(pages.pages[0].w > pages.pages[0].h);
  assert.equal((await api(url + "/print")).subarray(0, 4).toString(), "%PDF");
  await send();
  const returned = await api(url + "/sign", "POST", {
    notAgreed: true,
    remark: "Check P8",
  });
  assert.equal(returned.state, "NOT_AGREED");
  assert.equal(returned.remark, "Check P8");
  const corrected = await api(url, "PATCH", {
    version: returned.version,
    revision: returned.order_revision,
    book: returned.book_no,
    from: returned.measured_from,
    to: returned.measured_to,
    location: returned.location,
    drawing: returned.drawing,
    drawingRevision: returned.drawing_revision,
    lines: returned.lines.map((l) => ({
      itemId: l.work_order_item_id,
      activityId: l.activity_id,
      rows: l.working.rows,
    })),
  });
  assert.equal(corrected.state, "DRAFT");
  assert.equal(corrected.book_page, 15);
  const sent = await send();
  assert.equal(sent.masked_mobile, "******4431");
  assert.ok(!sent.sign_check);
  const sign = (code, status = 200) =>
    api(url + "/sign", "POST", { code, lat: 15.83, lng: 78.05 }, status);
  await sign("000000", 422);
  advance(301000);
  await sign(messages.at(-1).code, 422);
  await send();
  await api(url + "/sign", "POST", { notAgreed: true }, 422);
  const code = messages.at(-1).code;
  assert.equal((await sign(code)).signed_by, "Ramakrishna P");
  await sign(code, 409);
});
