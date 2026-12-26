import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempDisposableSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pullWords } from "../scripts/words-pull.mjs";
import { wordPeople } from "./helpers/words.js";
import { db } from "./helpers/auth.js";
import { say } from "../src/shared/words/say.js";
import { withCompanyWords } from "../src/server/modules/core/wording/catalog.js";
test("live overrides an older release, then pull updates only the copied dictionary and marks rows", async () => {
  const { editor, approver } = await wordPeople();
  const { version } = await editor("/live");
  const text = "దాచండి";
  const row = await editor("/save/correct", { language: "te", text });
  await approver("/changes/" + row.id + "/approve", {});
  const delta = await editor("/live?since=" + version);
  assert.equal(delta.changes[0].text, text);
  const { rows } = await editor(
    "/export?format=print&q=" + encodeURIComponent(text),
  );
  assert.ok(rows.some((r) => r.id === "save" && r.te === text));
  assert.ok(rows.every((r) => r.te.includes(text)));
  const list = await editor("?language=te");
  assert.ok(list.total > list.rows.length);
  const printed = await editor("/export?format=print&language=te");
  assert.equal(printed.rows.length, list.total);
  const client = await import("../src/shared/words/live.js");
  const deps = { db, config: { mode: "test" } };
  assert.equal(
    withCompanyWords(deps, "CLS", () => say("te", "Save")),
    text,
  );
  const temp = mkdtempDisposableSync(join(tmpdir(), "word-test-"));
  try {
    const path = join(temp.path, "terms.json");
    mkdirSync(join(temp.path, "text"));
    writeFileSync(
      path,
      JSON.stringify([
        { id: "save", te: "Earlier release" },
        { id: "site_clerk" },
      ]),
    );
    assert.equal(pullWords(db, "CLS", temp.path), 2);
    assert.equal(pullWords(db, "CLS", temp.path), 0);
    assert.equal(JSON.parse(readFileSync(path))[0].te, text);
    assert.ok((await editor("/save")).history[0].pulled_at);
    assert.deepEqual(
      (await editor("/live?since=" + delta.version)).changes,
      [],
    );
    client.setWordProvider(
      () => new Map(delta.changes.map((r) => [r.id + "|" + r.language, r])),
    );
    assert.equal(say("te", "Save"), text);
  } finally {
    temp.remove();
  }
});
