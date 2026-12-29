import test from "node:test";
import assert from "node:assert/strict";
import { db, actor, deps, login } from "./helpers/catchup.js";
import { registerAgenticSource } from "../src/server/modules/ui/agentic.js";
test("scope, external rows, audited move, draft, help, proof, close and replay", async () => {
  const who = await login("mahesh.r"),
    site = await login("kiran.j");
  await site("ui/agentic?scope=team", "GET", undefined, 403);
  await site("ui/agentic?projectId=NH44-B", "GET", undefined, 403);
  await site("ui/agentic?scope=bad", "GET", undefined, 422);
  const path = "ui/agentic",
    projectId = "LVR-A";
  const off = registerAgenticSource("visits", () => ({
    rows: [
      { id: "visit", title: "Visit", link: "/site", ownerId: "CLS:mahesh.r" },
    ],
  }));
  const data = await who(path + "?projectId=LVR-A");
  off();
  assert.ok(data.rows.some((r) => r.id === "visits:visit"));
  const row = data.rows.find((r) => r.native);
  assert.equal(
    data.summary.tiles.today.length,
    data.rows.filter((r) => r.due === data.today).length,
  );
  const draft = await who(
    path + "/suggestions/" + data.suggestions[0].id + "/draft",
    "POST",
    { projectId },
  );
  assert.ok((await who(path)).rows.find((r) => r.id === draft.id).draft);
  const act = path + "/" + row.id;
  const move = { projectId, stage: "Doing", remark: "Starting" };
  await who(act + "/move", "POST", move, 200, "move");
  await who(act + "/move", "POST", move, 200, "move");
  await who(
    act + "/move",
    "POST",
    { ...move, remark: "different" },
    409,
    "move",
  );
  await who(act + "/act", "POST", {
    projectId,
    action: "help",
    remark: "Need drawings",
  });
  assert.ok((await who(path)).rows.find((r) => r.id === row.id).helpAt);
  const update = { projectId, action: "update", actual: 1, remark: "Done" };
  await who(act + "/act", "POST", update, 422);
  await who(act + "/act", "POST", { ...update, proof: "Note signed" });
  const body = {
    projectId,
    day: data.today,
    items: [{ id: row.id, actual: 1, proof: "Note signed" }],
  };
  for (let i = 0; i < 2; i++)
    await who(path + "/day-close", "POST", body, 200, "close");
  assert.equal(
    db.prepare("SELECT count(*) n FROM ui_agentic_closes").get().n,
    1,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_audit WHERE entity='ui_agentic_history'",
      )
      .get().n,
    3,
  );
});
import { workflow } from "../src/server/platform/workflow/service.js";
import { withAgentic } from "../src/server/modules/ui/agentic.js";
test("designation recurrence and Director approval of options", async () => {
  const pm = await login("ramesh.p"),
    projectId = "LVR-A",
    path = "ui/agentic";
  const { today } = await pm(path);
  await pm(path + "/templates", "POST", {
    projectId,
    designation: "Project Manager",
    frequency: "daily",
    starts: today,
    title: "Daily walk",
  });
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await pm(path)).rows.filter((r) => r.title === "Daily walk").length,
      1,
    );
  let p = await pm(path + "/options", "POST", {
    projectId,
    code: "board",
    enabled: false,
  });
  const flow = workflow(withAgentic(deps));
  for (const user of ["suresh.k", "ravi.s"]) {
    assert.equal((await pm(path)).options.board, true);
    p = flow.transition(
      actor(user),
      p.taskId,
      "act",
      { action: "approve", comment: "Check" },
      crypto.randomUUID(),
    );
  }
  assert.equal((await pm(path)).options.board, false);
});
