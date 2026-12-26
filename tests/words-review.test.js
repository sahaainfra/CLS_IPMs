import test from "node:test";
import assert from "node:assert/strict";
import { wordPeople } from "./helpers/words.js";
test("review evidence is retained but stops counting when wording changes", async () => {
  const { admin, editor, approver } = await wordPeople();
  const { values } = await editor("/site_clerk");
  const review = { language: "te", textSeen: values.te.text, answer: "Right" };
  await admin("/site_clerk/review", review);
  assert.ok((await admin("/site_clerk")).values.te.checked);
  const { id } = await editor("/site_clerk/correct", {
    language: "te",
    text: "గుమస్తా",
  });
  await approver("/changes/" + id + "/approve", {});
  const after = await admin("/site_clerk");
  assert.equal(after.values.te.checked, false);
  assert.equal(after.reviews[0].text_seen, review.textSeen);
  await admin("/site_clerk/review", review, 409);
});
