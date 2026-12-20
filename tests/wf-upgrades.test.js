import { turnaround } from "../src/server/modules/updates/dashboard.js";
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login } from "./helpers/catchup.js";
import {
  store,
  today,
  atomic,
  offset,
} from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const projectId = "LVR-A",
  key = () => crypto.randomUUID();
import { box, token } from "../src/server/platform/auth/crypto.js";
import { TOTP } from "otpauth";
test("checklist, paused query, lines, conditions, diff, phone verification and rule version", () => {
  let now = Date.now(),
    qty = 5;
  const d = {
    ...deps,
    clock: () => now,
    authKey: token(),
    workflowResolvers: {
      TEST_DOC: {
        chain: "STANDARD_PROJECT",
        canView: () => true,
        details: () => ({
          lines: [
            { id: 1, qty },
            { id: 2, qty },
          ],
        }),
        lineRules: ["qty"],
        fastLane: { check: () => true, version: "v2" },
      },
    },
  };
  const f = workflow(d),
    pm = actor("ramesh.p"),
    maker = actor("kavitha.n"),
    s = store(d, pm);
  const submit = () =>
    f.submit(
      maker,
      {
        projectId,
        docType: "TEST_DOC",
        docId: key(),
        docNo: "Review",
        amount: 100,
      },
      key(),
    );
  const id = atomic(db, () =>
    s.save("wf_submit_checklists", {
      doc_type: "TEST_DOC",
      kind: "field",
      field: "missing",
      item: "Quotes",
      from_paise: 1,
      mandatory: 1,
    }),
  );
  assert.throws(submit, /Quotes/);
  db.prepare("DELETE FROM wf_submit_checklists WHERE id=?").run(id);
  let p = submit();
  assert.equal(p.waitingWith.role, "PM");
  db.prepare("UPDATE wf_tasks SET due_by=? WHERE id=?").run(
    new Date(now + 10000).toISOString(),
    p.taskId,
  );
  p = f.interact(pm, p.taskId, "query", { question: "Check quantity?" }, key());
  assert.equal(p.waitingWith.dueBy, null);
  now += 125000;
  p = f.interact(
    maker,
    p.review.queries[0].id,
    "answer",
    { answer: "Checked" },
    key(),
  );
  assert.equal(Date.parse(p.waitingWith.dueBy), now + 10000);
  assert.equal(
    turnaround(d, pm, [projectId], "test").find((x) => x.number === "Review")
      .minutes,
    0,
  );
  f.transition(
    pm,
    p.taskId,
    "act",
    { action: "return", comment: "Amend quantity" },
    key(),
  );
  qty = 4;
  p = f.transition(maker, p.instanceId, "resubmit", {}, key());
  assert.ok(p.review.diff.some((r) => r.path === "lines.0.qty"));
  const act = (n) =>
    f.transition(
      pm,
      p.taskId,
      "act",
      {
        action: "approve",
        lines: [
          { id: 1, decision: "hold", reason: "test" },
          { id: 2, decision: "reduce", reason: "rate", fields: { qty: n } },
        ],
        conditions: [{ owner: maker.userId, text: "Get proof", due: today(d) }],
      },
      key(),
      "session",
    );
  assert.throws(() => act(9), /reductions/);
  const otp = new TOTP();
  db.prepare("UPDATE iam_users SET totp=? WHERE id=?").run(
    box(d.authKey).seal(otp.secret.base32),
    pm.userId,
  );
  atomic(db, () => {
    for (const u of [pm, maker])
      s.save("wf_authority_limits", {
        user_id: u.userId,
        role: "PM",
        step_up_paise: 50,
        fast_lane_paise: 500,
        max_paise: 600,
      });
  });
  assert.throws(() => act(2), /authenticator/);
  assert.ok(
    f.interact(
      pm,
      p.taskId,
      "factor",
      { code: otp.generate({ timestamp: now }) },
      key(),
      "session",
    ).passed,
  );
  p = act(2);
  assert.equal(p.review.lines.length, 1);
  assert.equal(p.review.lines[0].qty, 2);
  assert.ok(s.one("SELECT * FROM ui_work_items WHERE title='Get proof'"));
  atomic(db, () =>
    s.save("ui_options", { code: "wf.opt.fast_lane.TEST_DOC", enabled: 1 }),
  );
  assert.equal(submit().steps[0].remark, "Rule v2");
});
