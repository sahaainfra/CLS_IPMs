import test from "node:test";
import assert from "node:assert/strict";
import { wordPeople, loginWords } from "./helpers/words.js";
test("Words sheet and marking text preview the same corrections and reviews, import once and never publish", async () => {
  const { editor } = await wordPeople(),
    guest = await loginWords("naresh.p");
  await guest("", undefined, 403);
  await guest("/export", undefined, 403);
  const list = await editor("?q=Site+clerk");
  assert.equal(list.total, 1);
  const row = list.rows[0];
  const rows = [
    [
      "No.",
      "id",
      "Telugu OK?",
      "Correct Telugu",
      "Hindi OK?",
      "Correct Hindi",
      "Checked by",
      "Telugu",
    ],
    [466, "site_clerk", "", "గుమస్తా", "", "", "Rao", row.te],
    [1, "save", "Yes", "", "", "", "Rao"],
  ];
  const file = await editor("/import/preview", { rows });
  const text =
    "ERP words 23 Dec | Rao\nsite_clerk | te | గుమస్తా | " +
    row.te +
    "\nte ok: 1";
  const paste = await editor("/import/preview", { text });
  assert.deepEqual(paste, file);
  const refused = await editor("/import/preview", {
    rows: [
      rows[0],
      [1, "save", "=2+2", "", "", "", "Rao"],
      ["", "unknown", "yes", "", "", "", "Rao"],
      [466, "site_clerk", "", "గుమస్తా", "", "", "Rao", "old"],
    ],
  });
  assert.deepEqual(
    refused.rows.map((r) => r.error),
    ["Formula in cell", "Unknown or protected word", "Wording has changed"],
  );
  await editor("/import", { text, preview: "wrong" }, 409);
  assert.equal(
    (await editor("/import", { text, preview: paste.preview })).added,
    2,
  );
  assert.equal(
    (await editor("/import", { rows, preview: file.preview })).added,
    0,
  );
  assert.equal((await editor("/site_clerk")).values.te.text, row.te);
  assert.ok((await editor("/save")).values.te.checked);
  assert.equal((await editor("?state=Waiting&q=site_clerk")).total, 1);
  const book = await editor("/export");
  assert.equal(book.subarray(0, 2).toString(), "PK");
  assert.ok(book.includes(Buffer.from('sheet name="Words"')));
});
