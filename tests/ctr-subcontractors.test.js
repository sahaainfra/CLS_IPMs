import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
const url = "ctr/subcontractors",
  projectId = "LVR-A";
test("scoped draft, replay, duplicate detection, missing papers and selection", async () => {
  const maker = await login("sunil.t"),
    pm = await login("ramesh.p");
  const body = {
    name: "Waterproofing Works",
    projectId,
    constitution: "COMPANY",
    trades: ["Waterproofing"],
  };
  await pm(url, "POST", body, 403);
  const key = crypto.randomUUID(),
    d = await maker(url, "POST", body, 201, key);
  assert.deepEqual(await maker(url, "POST", body, 201, key), d);
  const path = url + "/" + d.id;
  const draft = await maker(path);
  assert.equal(draft.state, "DRAFT");
  assert.equal(draft.fields.name, body.name);
  assert.equal(draft.documents.find((r) => r.type === "deed").required, true);
  await maker(path + "/submit", "POST", {}, 422);
  await pm(path, "PATCH", body, 403);
  for (const kind of ["order", "comparison", "amendment", "payment"])
    await pm(
      path + "/eligibility?projectId=LVR-A&kind=" + kind,
      "GET",
      undefined,
      422,
    );
  const dupe = { projectId, pan: "demof0007a" };
  assert.match((await maker(url + "/check", "POST", dupe)).warning, /Bhavani/);
  await maker(url, "POST", dupe, 422);
  await maker(
    url,
    "POST",
    { projectId, gstStatus: "REGISTERED", gst: [{ gstin: "36DEMOA0007A1Z1" }] },
    422,
  );
  await maker(path, "PATCH", {
    version: 1,
    pan: "ABCDE1111Z",
    accountNumber: "123456780",
  });
  await maker(path, "PATCH", { version: 1 }, 409);
  await maker(url, "POST", { projectId, accountNumber: "123456780" }, 422);
  assert.doesNotMatch(JSON.stringify(await pm(path)), /ABCDE1111Z|123456780/);
  assert.equal((await maker(path)).fields.pan, "ABCDE1111Z");
  assert.ok(
    db
      .prepare(
        "SELECT 1 FROM core_audit WHERE record_id=? AND after_json LIKE '%Viewed registration%'",
      )
      .get(d.id),
  );
});
