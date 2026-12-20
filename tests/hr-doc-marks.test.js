import test from "node:test";
import assert from "node:assert/strict";
import { marks } from "../src/client/modules/hr/people.js";
test("proofs distinguish missing, pending and verified", () => {
  assert.deepEqual(
    marks({ docs: { "ID proof": "Pending", Photo: "Verified" } }).map(
      (m) => m.state,
    ),
    ["Pending", "Missing", "Verified", "Missing"],
  );
});
test("server document states display in checklist order", () => {
  assert.deepEqual(
    marks({
      docs: {
        "ID proof": "PRESENT",
        Photo: "VERIFIED",
        "Address proof": "REJECTED",
      },
    }).map((m) => m.state),
    ["Pending", "Missing", "Verified", "Missing"],
  );
});
