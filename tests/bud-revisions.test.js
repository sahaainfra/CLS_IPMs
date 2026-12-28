import { login, db } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  revLabel,
  revisionAction,
  reasonFrom,
} from "../src/client/modules/bud/revisions.js";
test("Register follows the approved version and bulk reprice touches four lines", async () => {
  assert.equal(revLabel(1), "Rev 0");
  assert.equal(revLabel(3), "Rev 2");
  assert.equal(reasonFrom("Rate change: Steel"), "Rate change");
  const maker = await login("kavitha.n"),
    projectId = "LVR-A",
    path = "bud/budgets/BUD-0011";
  assert.equal(
    revisionAction(await maker("bud/budgets/BUD-0007")),
    "Continue Rev 1",
  );
  assert.equal(
    revisionAction(await maker("bud/budgets/BUD-0009")),
    "Continue Rev 1",
  );
  for (const name of ["mahesh.r", "ravi.s"]) {
    const user = await login(name);
    const { protocol } = await user(path);
    await user("workflow/tasks/" + protocol.taskId + "/act", "POST", {
      action: "approve",
      comment: "Checked costs",
    });
  }
  assert.equal((await maker("bud/budgets/BUD-0007")).state, "SUPERSEDED");
  const request = {
    projectId,
    reason: "Rate change: supplier update",
    reasonType: "RATE_CHANGE",
  };
  const draft = await maker(path + "/amend", "POST", request);
  await maker(path + "/amend", "POST", request, 409);
  const result = await maker(
    "bud/revisions/" + draft.id + "/rate-change",
    "POST",
    {
      ...request,
      resource: "TMT Fe550D · Reinforcement",
      ratePaise: 7000000,
      from: "2027-01-01",
    },
  );
  assert.equal(result.changed, 4);
  assert.equal(result.total, 132599800000 + 4285 * 25000);
  assert.equal((await maker(path + "/revisions")).rows.length, 3);
  assert.deepEqual(
    db
      .prepare(
        "SELECT status FROM core_revisions WHERE entity_type='bud.budget' AND project_id=? ORDER BY rev_no",
      )
      .all(projectId)
      .map((x) => x.status),
    ["SUPERSEDED", "APPROVED_IN_FORCE", "DRAFT"],
  );
});

test("Budget actions retain revision and pending change references in every language", async () => {
  const { say } = await import("../src/shared/words/say.js");
  for (const lang of ["en", "te", "hi"]) {
    const word = (key, values) => say(lang, key, values);
    const open = { state: "SUBMITTED", revision: 7 };
    const resume = revisionAction({ versions: [open] }, word);
    const finish = revisionAction({ versions: [], waitingChange: "BC-003" }, word);
    assert.match(resume, /Rev 7/);
    assert.match(finish, /BC-003/);
    if (lang !== "en") {
      assert.doesNotMatch(resume, /Continue/);
      assert.doesNotMatch(finish, /Finish/);
    }
  }
});
