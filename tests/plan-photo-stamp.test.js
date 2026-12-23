import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
import { proofText } from "../src/shared/planPhoto.js";
test("Activity caption, GPS, people and scoped photo register", async () => {
  const facts = { taken_at: "2026-12-22T05:12:00Z" };
  const stamp = proofText(
    "LVR-A.03.004-TB-S11",
    "Slab 11 casting · Tower B",
    "Kiran J",
    facts,
  );
  assert.equal(
    stamp.caption,
    "LVR-A.03.004-TB-S11 · Slab 11 casting · Tower B · 22 Dec 2026 10:42",
  );
  assert.equal(stamp.pin, null);
  assert.match(stamp.stamp, /Kiran J/);
  assert.equal(
    proofText("", "", "", { ...facts, lat: 17000000, lng: 78000000 }).pin,
    "17, 78",
  );
  const api = await login("kiran.j");
  const shots = await api(
    "core/photos?projectId=LVR-A&wbsCode=LVR-A.03.004&purpose=PROGRESS",
  );
  assert.equal(shots.length, 6);
  assert.ok(shots.every((f) => f.meta.activity_code.endsWith("S10")));
  await api("core/photos?projectId=NH44-B&planning=1", "GET", undefined, 403);
});
