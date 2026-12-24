import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
test("the checklist says in words what is ready to post", async () => {
  const get = await login("lakshmi.v"),
    lines = (await get("fin/home?projectId=all")).checklist;
  assert.deepEqual(
    lines.map((l) => [l.label, l.project ?? "", l.word, l.count]),
    [
      ["Chart of accounts", "", "Approved", null],
      ["Dimension rules", "", "Approved", null],
      ["Cost heads and codes", "", "Approved", null],
      ["Item category mapping", "", "Approved", null],
      [
        "Budget lines on cost codes",
        "Lakeview Residency",
        "Waits for Rev 1",
        null,
      ],
      ["Budget lines on cost codes", "NH-44 Bridge Package", "Waiting", null],
      ["GST registrations", "", "Approved", 2],
      ["TDS sections", "", "Confirm with the tax adviser", null],
      ["Company bank accounts", "", "Approved", 2],
      ["Currencies", "", "Approved", 3],
      ["Payment terms", "", "Approved", 5],
      ["Financial year", "", "FY 2026-27 open", null],
      ["Posting rules", "", "Step 23", null],
    ],
  );
  const one = (await get("fin/home?projectId=LVR-A")).checklist;
  assert.equal(one.filter((l) => l.key.startsWith("budget-")).length, 1);
  // Project controls see no bank line without the right.
  const pc = (await (await login("sravani.t"))("fin/home?projectId=all"))
    .checklist;
  assert.ok(!pc.some((l) => l.key === "bank"));
});
