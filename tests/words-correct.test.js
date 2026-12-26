import test from "node:test";
import assert from "node:assert/strict";
import { wordPeople, loginWords } from "./helpers/words.js";
import { db } from "./helpers/auth.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { withCompanyWords } from "../src/server/modules/core/wording/catalog.js";
import { say } from "../src/shared/words/say.js";
test("company corrections require personal grants and an independent decision", async () => {
  const { admin, editor, approver } = await wordPeople();
  const user = await loginWords("naresh.p");
  const body = { language: "te", text: "దాచండి" };
  const path = "/save/correct";
  await user("/save", undefined, 403);
  await user(path, body, 403);
  await admin(path, body, 403);
  await editor(path, { language: "hi", text: "रखें" }, 403);
  await editor(path, { ...body, language: "en" }, 422);
  for (const text of [
    "<i>దాచండి</i>",
    "आदेश",
    "ఆమోదం",
    "చేయి",
    "దాచండి ౩",
    "చూడండి https://example.test",
  ])
    await editor(path, { ...body, text }, 422);
  await editor("/ai/correct", body, 422);
  await editor("/unknown/correct", body, 422);
  await editor("/count_days_late/correct", body, 422);
  const s = await user("/suggest", { wordId: "save", ...body });
  await user("/suggest", { wordId: "save", ...body }, 409);
  const old = await user("/live");
  const change = await editor(path, { ...body, suggestionId: s.id });
  assert.equal(change.state, "Waiting");
  assert.deepEqual(await user("/live"), old);
  await editor(path, body, 409);
  const p = "/changes/" + change.id;
  await editor(p + "/approve", {}, 403);
  assert.equal((await approver(p + "/approve", {})).state, "Live");
  const live = await user("/live?since=" + old.version);
  assert.equal(live.changes.length, 1);
  assert.deepEqual((await user("/live?since=" + live.version)).changes, []);
  const deps = { db, config: { mode: "test" } };
  assert.equal(
    withCompanyWords(deps, "CLS", () => say("te", "Save")),
    body.text,
  );
  assert.notEqual(
    withCompanyWords(deps, "another", () => say("te", "Save")),
    body.text,
  );
  assert.equal((await approver(p + "/undo", {})).state, "Undone");
  assert.equal(
    withCompanyWords(deps, "CLS", () => say("te", "Save")),
    change.old_text,
  );
  const other = await editor(path, body);
  assert.equal(
    (
      await approver("/changes/" + other.id + "/not-taken", {
        reason: "Keep original",
      })
    ).state,
    "Not taken",
  );
  verifyAudit(db, "CLS");
});
