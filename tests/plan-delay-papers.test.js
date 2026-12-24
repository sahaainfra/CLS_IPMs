import test from "node:test";
import assert from "node:assert/strict";
import { display } from "../src/client/platform/print/reportDocument.js";
import { login } from "./helpers/catchup.js";

const projectId = "NH44-B",
  q = "?projectId=" + projectId,
  root = "plan/reports/";
const details = {
  projectId,
  title: "Late girder drawings",
  from: "2026-12-21",
  to: "2026-12-24",
  cause: "Drawing",
  responsibility: "Client",
  impactDays: 2,
};
test("Delay papers use each saved analysis and keep other states apart", async () => {
  const api = await login("prasad.n"),
    read = (key, more = "") => api(root + key + q + more);
  const original = await read("claim");
  assert.equal(original.rows.length, 15);
  assert.equal(original.stamp, "");
  assert.equal(original.totals.impactDays, 45);
  // The seeded delay has no analysis. Dates are never worked back from the
  // finish of today.
  for (const r of [...original.rows, ...(await read("tia")).rows]) {
    assert.equal(r.before, null);
    assert.equal(r.after, null);
    assert.equal(r.analysis, "Not analysed");
  }

  const { id } = await api("plan/delays", "POST", details);
  const register = await read("delays");
  assert.ok(register.columns.some((c) => c.key === "status"));
  assert.deepEqual(register.rows.map((r) => r.status).sort(), [
    "Approved",
    "Draft",
  ]);

  const paper = await read("claim");
  assert.equal(paper.rows.length, 15);
  assert.equal(paper.leftOut, 1);
  assert.equal(paper.note, "1 delay not approved is left out");
  assert.equal(paper.stamp, "");
  const all = await read("claim", "&includeOpen=1");
  assert.equal(all.leftOut, 0);
  assert.equal(all.rows.length, 16);
  assert.equal(all.totals.impactDays, 47);
  assert.equal(all.stamp, "WAITING");
  const draft = all.rows.find((r) => r.title === details.title);
  assert.equal(draft.status, "Draft");
  assert.equal(draft.caption, "No photo or file");
  await api(root + "claim" + q + "&includeOpen=yes", "GET", undefined, 422);

  const summary = await read("delay-summary");
  assert.deepEqual(
    summary.rows.map((r) => r.cause),
    ["Weather"],
  );
  assert.equal(summary.leftOut, 1);
  const open = await read("delay-summary", "&includeOpen=1");
  assert.equal(open.rows.find((r) => r.cause === "Drawing").status, "Draft");
  assert.equal(open.stamp, "WAITING");
  const screen = (await api("plan/delay-summary" + q)).groups[0];
  assert.equal(screen.leftOut, 1);
  assert.equal(screen.approved.days, 52);

  // Save the analysis with its own delay.
  const page = (await api("plan/tia" + q)).groups[0];
  const body = {
    projectId,
    id,
    version: 1,
    activityId: page.activities.at(-1).id,
    fragnet: [{ title: "Wait for drawings", days: 3 }],
  };
  const preview = await api("plan/tia/preview", "POST", body);
  await api("plan/tia/save", "POST", { ...body, version: 9 }, 409);
  await (
    await login("gopal.k")
  )("plan/tia/save", "POST", body, 403);
  await api("plan/tia/save", "POST", body);
  const analysed = async () =>
    (await read("tia")).rows.find((r) => r.title === details.title);
  let row = await analysed();
  assert.equal(row.before, preview.before);
  assert.equal(row.after, preview.after);
  assert.equal(row.analysis, "Analysed: " + preview.impact + " days");

  // A new title keeps the result. New dates make it out of date.
  await api("plan/delays", "POST", {
    ...details,
    id,
    version: 2,
    title: "Girder drawings late",
  });
  details.title = "Girder drawings late";
  assert.equal((await analysed()).after, preview.after);
  await api("plan/delays", "POST", {
    ...details,
    id,
    version: 3,
    impactDays: 3,
  });
  row = await analysed();
  assert.equal(row.after, null);
  assert.equal(row.analysis, "Not analysed");

  // A delay waiting for approval stays as it was sent.
  await api("plan/delays/submit", "POST", { projectId, id, version: 4 });
  const sent = (await api("plan/delays" + q)).rows.find((d) => d.id === id);
  await api("plan/tia/save", "POST", { ...body, version: sent.version }, 409);
  assert.equal(
    (await read("claim", "&includeOpen=1&delayId=" + id)).stamp,
    "WAITING",
  );
  assert.equal(
    (await read("claim", "&includeOpen=1")).rows.at(-1).status,
    "Waiting for approval",
  );

  // An approved delay takes one analysis and keeps it.
  const approved = (await api("plan/delays" + q)).rows.find(
    (d) => d.state === "APPROVED",
  );
  const late = { ...body, id: approved.id, version: approved.version };
  await api("plan/tia/save", "POST", late);
  await api(
    "plan/tia/save",
    "POST",
    { ...late, version: approved.version + 1 },
    409,
  );
  assert.equal((await read("claim")).rows[0].before, preview.before);
});

test("A blank date prints as a blank", () => {
  assert.equal(display("", "date"), "");
  assert.equal(display(null, "date"), "");
  assert.equal(display("2026-12-24", "date"), "24-Dec-2026");
});
