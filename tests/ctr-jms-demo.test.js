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
  assert.equal((await lake(root + "1")).amount_paise, 32485000);
  assert.equal((await api(root + "2")).amount_paise, 118020000);
  assert.equal(m.amount_paise, 68880000);
  assert.equal(m.lines[1].warning, 93.13);
  assert.equal(m.files.filter((f) => f.photo).length, 4);
  assert.equal(
    m.files.some((f) => f.away),
    false,
  );
  await lake(url, "GET", undefined, 403);
  const send = () => api(url + "/send-for-signature", "POST", {});
  const pages = await api(url + "/print?view=pages");
  assert.equal(pages.faults, 0);
  assert.ok(pages.pages[0].w > pages.pages[0].h);
  assert.equal((await api(url + "/print")).subarray(0, 4).toString(), "%PDF");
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
