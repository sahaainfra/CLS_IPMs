import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { stockHolds } from "../scripts/stores-walk.mjs";
import { flags, isEnabled } from "../src/server/modules/core/flags.js";
import { db } from "./helpers/catchup.js";
const server = new URL("../src/server/", import.meta.url).pathname;
test("every balance of the stores is the sum of its moves, and none is below zero", () => {
  assert.ok(stockHolds(db) > 8);
});
test("the posting service is the only writer of the stock", () => {
  const writers = readdirSync(server, { recursive: true })
    .filter((f) => f.endsWith(".js"))
    .filter((f) =>
      /save\(\s*"inv_stock(_moves)?"|(INSERT INTO|UPDATE|DELETE FROM)\s+inv_stock(_moves)?\b/i.test(
        readFileSync(join(server, f), "utf8"),
      ),
    );
  assert.deepEqual(writers, ["modules/inv/posting.js"]);
});
test("the ten parts of Stores are on for the demo company", () => {
  const parts = flags.filter((f) => f.startsWith("ff.inv."));
  assert.deepEqual(
    parts,
    Array.from({ length: 10 }, (_, i) => "ff.inv.p" + (1601 + i)),
  );
  for (const flag of parts)
    for (const mode of ["development", "test"]) {
      assert.ok(isEnabled(db, flag, mode), flag);
      assert.ok(isEnabled(db, flag, mode, "CLS"), flag);
    }
});
